#!/usr/bin/env node
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// src/constants.ts
var DISCORD_API, DISCORD_AUTHORIZE_URL, DISCORD_TOKEN_URL, HEADLESS_SESSIONS_URL, HEADLESS_SESSIONS_DELETE_URL, META_APPLICATION_ID, META_REDIRECT_URL, DEFAULT_SCOPES, DEFAULT_INTERVAL_MS, MIN_INTERVAL_MS, MAX_BACKOFF_MS, REFRESH_SKEW_MS, DEFAULT_TIMEOUT_MS, DEFAULT_ACTIVITY, VR_BOT_IDENTIFY;
var init_constants = __esm({
  "src/constants.ts"() {
    "use strict";
    DISCORD_API = "https://discord.com/api/v10";
    DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
    DISCORD_TOKEN_URL = `${DISCORD_API}/oauth2/token`;
    HEADLESS_SESSIONS_URL = `${DISCORD_API}/users/@me/headless-sessions`;
    HEADLESS_SESSIONS_DELETE_URL = `${HEADLESS_SESSIONS_URL}/delete`;
    META_APPLICATION_ID = "1417273808645259344";
    META_REDIRECT_URL = "https://oculus.com/oauth_account_linking/login_redirect";
    DEFAULT_SCOPES = ["identify", "activities.read", "activities.write"];
    DEFAULT_INTERVAL_MS = 6e4;
    MIN_INTERVAL_MS = 1e4;
    MAX_BACKOFF_MS = 5 * 6e4;
    REFRESH_SKEW_MS = 5 * 6e4;
    DEFAULT_TIMEOUT_MS = 15e3;
    DEFAULT_ACTIVITY = Object.freeze({
      name: "~~",
      type: 6,
      applicationId: META_APPLICATION_ID,
      platform: "meta_quest"
    });
    VR_BOT_IDENTIFY = Object.freeze({
      os: "android",
      browser: "Discord VR",
      device: "Discord VR"
    });
  }
});

// src/errors.ts
var VrStatusError;
var init_errors = __esm({
  "src/errors.ts"() {
    "use strict";
    VrStatusError = class extends Error {
      status;
      code;
      body;
      url;
      constructor(message, options = {}) {
        super(message, options.cause === void 0 ? void 0 : { cause: options.cause });
        this.name = "VrStatusError";
        this.status = options.status;
        this.code = options.code ?? null;
        this.body = options.body;
        this.url = options.url;
      }
    };
  }
});

// src/http.ts
async function parseErrorResponse(response) {
  let text = "";
  try {
    text = await response.text();
  } catch {
    text = "";
  }
  let body = text || null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
    }
  }
  const record = body && typeof body === "object" ? body : null;
  const message = record && typeof record.error_description === "string" && record.error_description || record && typeof record.message === "string" && record.message || typeof body === "string" && body.slice(0, 500) || `${response.status} ${response.statusText}`;
  return new VrStatusError(`Discord API error: ${message}`, {
    status: response.status,
    code: record ? record.code ?? record.error : null,
    body,
    url: response.url
  });
}
function timeoutSignal(ms) {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return void 0;
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return controller.signal;
}
function isTimeout(err) {
  const name = err?.name;
  return name === "TimeoutError" || name === "AbortError";
}
function raceTimeout(promise, ms, onTimeout) {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return promise;
  return new Promise((resolve2, reject) => {
    const timer = setTimeout(() => reject(onTimeout()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve2(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}
function requestTimeoutError(url, ms) {
  return new VrStatusError(`Request to ${url} timed out after ${ms}ms.`, { url, code: "TIMEOUT" });
}
function networkError(url, err, timeoutMs) {
  return new VrStatusError(
    isTimeout(err) ? `Request to ${url} timed out after ${timeoutMs}ms.` : `Could not reach ${url}: ${err.message}`,
    { url, cause: err }
  );
}
async function postForm(fetchImpl, url, fields, headers = {}, timeoutMs = 0) {
  let response;
  try {
    response = await raceTimeout(
      fetchImpl(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          ...headers
        },
        body: new URLSearchParams(fields).toString(),
        signal: timeoutSignal(timeoutMs)
      }),
      timeoutMs,
      () => requestTimeoutError(url, timeoutMs)
    );
  } catch (err) {
    if (err?.code === "TIMEOUT") throw err;
    throw networkError(url, err, timeoutMs);
  }
  if (!response.ok) throw await parseErrorResponse(response);
  return await response.json();
}
function tokensFromResponse(json, previous = {}) {
  const expiresIn = Number(json.expires_in);
  const expiresAt = Number.isFinite(expiresIn) && expiresIn > 0 ? new Date(Date.now() + expiresIn * 1e3).toISOString() : null;
  return {
    accessToken: json.access_token ?? null,
    refreshToken: json.refresh_token ?? previous.refreshToken ?? null,
    expiresAt,
    scope: json.scope ?? previous.scope ?? null,
    sessionToken: previous.sessionToken ?? null
  };
}
async function exchangeCode({
  code,
  codeVerifier,
  fetchImpl = globalThis.fetch,
  clientId = META_APPLICATION_ID,
  redirectUri = META_REDIRECT_URL,
  timeoutMs = 0
}) {
  if (!code) throw new VrStatusError("The redirect URL did not contain a `code` parameter.");
  if (!codeVerifier) throw new VrStatusError("A PKCE code verifier is required.");
  const json = await postForm(fetchImpl, DISCORD_TOKEN_URL, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier
  }, {}, timeoutMs);
  return tokensFromResponse(json);
}
function isRevokedGrant(err) {
  const error = err;
  if (!error) return false;
  return error.code === "invalid_grant" || error.code === "invalid_token" || error.status === 401 && error.code === null;
}
async function refreshTokens({
  refreshToken,
  fetchImpl = globalThis.fetch,
  clientId = META_APPLICATION_ID,
  previous = {},
  timeoutMs = 0
}) {
  if (!refreshToken) throw new VrStatusError("No refresh token available.", { code: "invalid_grant" });
  const json = await postForm(fetchImpl, DISCORD_TOKEN_URL, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId
  }, {}, timeoutMs);
  return tokensFromResponse(json, { ...previous, refreshToken });
}
var init_http = __esm({
  "src/http.ts"() {
    "use strict";
    init_constants();
    init_errors();
  }
});

// src/lock.ts
import { mkdir, open, readFile, rm } from "fs/promises";
import { hostname } from "os";
import { dirname } from "path";
var InstanceLock;
var init_lock = __esm({
  "src/lock.ts"() {
    "use strict";
    init_errors();
    InstanceLock = class _InstanceLock {
      filePath;
      /** Lock files this process currently holds. A same-pid file outside it is stale. */
      static held = /* @__PURE__ */ new Set();
      held = false;
      constructor(filePath) {
        this.filePath = filePath;
      }
      static id() {
        return `${hostname()}:${process.pid}`;
      }
      record() {
        const record = { pid: process.pid, host: hostname(), startedAt: Date.now() };
        return `${JSON.stringify(record)}
`;
      }
      async readRecord() {
        try {
          const parsed = JSON.parse(await readFile(this.filePath, "utf8"));
          return typeof parsed?.pid === "number" ? parsed : null;
        } catch {
          return null;
        }
      }
      /** A holder counts as live only when it is this host and its pid still exists. */
      async holderIsAlive() {
        const holder = await this.readRecord();
        if (!holder) return false;
        if (holder.host !== hostname()) return false;
        if (holder.pid === process.pid) return _InstanceLock.held.has(this.filePath);
        try {
          process.kill(holder.pid, 0);
          return true;
        } catch (err) {
          return err.code === "EPERM";
        }
      }
      async acquire() {
        if (this.held) return;
        await mkdir(dirname(this.filePath), { recursive: true });
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const handle = await open(this.filePath, "wx", 384);
            try {
              await handle.writeFile(this.record());
            } finally {
              await handle.close();
            }
            this.held = true;
            _InstanceLock.held.add(this.filePath);
            return;
          } catch (err) {
            if (err.code !== "EEXIST") throw err;
            if (await this.holderIsAlive()) break;
            await rm(this.filePath, { force: true });
          }
        }
        const holder = await this.readRecord();
        throw new VrStatusError(
          `Another instance already uses this token file${holder ? ` (pid ${holder.pid} on ${holder.host})` : ""}. Stop it first, or pass \`lock: false\` when only one process can run.`,
          { code: "LOCKED" }
        );
      }
      async release() {
        if (!this.held) return;
        this.held = false;
        _InstanceLock.held.delete(this.filePath);
        const holder = await this.readRecord();
        if (holder && `${holder.host}:${holder.pid}` !== _InstanceLock.id()) return;
        await rm(this.filePath, { force: true }).catch(() => void 0);
      }
    };
  }
});

// src/pkce.ts
import { createHash, randomBytes } from "crypto";
function createPkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}
function buildAuthorizeUrl({
  state,
  challenge,
  scopes = DEFAULT_SCOPES,
  clientId = META_APPLICATION_ID,
  redirectUri = META_REDIRECT_URL,
  prompt
}) {
  if (!state) throw new VrStatusError("A `state` value is required.");
  if (!challenge) throw new VrStatusError("A PKCE `challenge` is required.");
  const url = new URL(DISCORD_AUTHORIZE_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (prompt) url.searchParams.set("prompt", prompt);
  return url.toString();
}
function parseRedirectUrl(input) {
  const value = String(input ?? "").trim();
  if (!value) throw new VrStatusError("Nothing was pasted.");
  try {
    const url = new URL(value);
    return { code: url.searchParams.get("code"), state: url.searchParams.get("state") };
  } catch {
    return { code: value, state: null };
  }
}
var init_pkce = __esm({
  "src/pkce.ts"() {
    "use strict";
    init_constants();
    init_errors();
  }
});

// src/session.ts
function toApiActivity(activity = {}) {
  return {
    application_id: activity.applicationId ?? META_APPLICATION_ID,
    name: activity.name ?? DEFAULT_ACTIVITY.name,
    type: activity.type ?? DEFAULT_ACTIVITY.type,
    platform: activity.platform ?? DEFAULT_ACTIVITY.platform
  };
}
async function requestJson(fetchImpl, url, { method = "POST", accessToken, body, timeoutMs = 0 }) {
  let response;
  try {
    response = await raceTimeout(
      fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "discord-vr-status (node)"
        },
        body: body === void 0 ? void 0 : JSON.stringify(body),
        signal: timeoutSignal(timeoutMs)
      }),
      timeoutMs,
      () => requestTimeoutError(url, timeoutMs)
    );
  } catch (err) {
    if (err?.code === "TIMEOUT") throw err;
    throw networkError(url, err, timeoutMs);
  }
  if (!response.ok) throw await parseErrorResponse(response);
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
async function createHeadlessSession(fetchImpl, accessToken, activity, sessionToken, timeoutMs = 0) {
  const payload = { activities: [toApiActivity(activity)] };
  if (sessionToken) payload.token = sessionToken;
  const json = await requestJson(fetchImpl, HEADLESS_SESSIONS_URL, {
    accessToken,
    body: payload,
    timeoutMs
  });
  return json?.token ?? sessionToken ?? null;
}
async function deleteHeadlessSession(fetchImpl, accessToken, sessionToken, timeoutMs = 0) {
  await requestJson(fetchImpl, HEADLESS_SESSIONS_DELETE_URL, {
    accessToken,
    body: { token: sessionToken },
    timeoutMs
  });
}
var init_session = __esm({
  "src/session.ts"() {
    "use strict";
    init_constants();
    init_http();
  }
});

// src/tokens.ts
function asString(value) {
  return typeof value === "string" ? value : null;
}
function normalizeTokens(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = raw;
  const accessToken = asString(source.accessToken ?? source.access_token);
  const refreshToken = asString(source.refreshToken ?? source.refresh_token);
  if (!accessToken && !refreshToken) return null;
  const expiresRaw = source.expiresAt ?? source.expires ?? null;
  let expiresAt = null;
  if (expiresRaw) {
    const date = expiresRaw instanceof Date ? expiresRaw : new Date(String(expiresRaw));
    if (!Number.isNaN(date.getTime())) expiresAt = date.toISOString();
  }
  return {
    accessToken,
    refreshToken,
    expiresAt,
    scope: asString(source.scope),
    sessionToken: asString(source.sessionToken ?? source.session_token)
  };
}
function serializeTokens(tokens) {
  const expires = tokens.expiresAt;
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: expires,
    scope: tokens.scope,
    sessionToken: tokens.sessionToken,
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expires,
    session_token: tokens.sessionToken
  };
}
function isExpiring(tokens, skewMs = REFRESH_SKEW_MS, now = Date.now()) {
  if (!tokens?.accessToken) return true;
  if (!tokens.expiresAt) return false;
  const expiresAt = new Date(tokens.expiresAt).getTime();
  if (Number.isNaN(expiresAt)) return true;
  return expiresAt - skewMs <= now;
}
var init_tokens = __esm({
  "src/tokens.ts"() {
    "use strict";
    init_constants();
  }
});

// src/store.ts
import { chmod, mkdir as mkdir2, readFile as readFile2, rename, rm as rm2, writeFile } from "fs/promises";
import { homedir } from "os";
import { dirname as dirname2, resolve } from "path";
function expandHome(filePath) {
  return resolve(filePath.replace(/^~(?=$|\/)/, homedir()));
}
var FileTokenStore;
var init_store = __esm({
  "src/store.ts"() {
    "use strict";
    init_errors();
    init_tokens();
    FileTokenStore = class {
      filePath;
      constructor(filePath) {
        if (!filePath) throw new VrStatusError("A file path is required.");
        this.filePath = expandHome(String(filePath));
      }
      async load() {
        let data;
        try {
          data = await readFile2(this.filePath, "utf8");
        } catch (err) {
          if (err.code === "ENOENT") return null;
          throw err;
        }
        try {
          return normalizeTokens(JSON.parse(data));
        } catch (err) {
          throw new VrStatusError(`Could not parse the token file at ${this.filePath}: ${err.message}`, {
            cause: err
          });
        }
      }
      async save(tokens) {
        await mkdir2(dirname2(this.filePath), { recursive: true });
        const tmp = `${this.filePath}.${process.pid}.tmp`;
        await writeFile(tmp, `${JSON.stringify(serializeTokens(tokens), null, 2)}
`, { mode: 384 });
        await rename(tmp, this.filePath);
        await chmod(this.filePath, 384).catch(() => void 0);
      }
      async clear() {
        await rm2(this.filePath, { force: true });
      }
    };
  }
});

// src/client.ts
import { EventEmitter } from "events";
import { randomBytes as randomBytes2 } from "crypto";
function defaultAuthFile() {
  return process.env.DISCORD_VR_AUTH_FILE || process.env.AUTH_FILE_PATH || "auth.json";
}
function withTimeout(promise, ms, message) {
  if (!ms || !Number.isFinite(ms)) return promise;
  return new Promise((resolve2, reject) => {
    const timer = setTimeout(() => reject(new VrStatusError(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve2(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}
async function defaultReadRedirectUrl() {
  if (!process.stdin.isTTY) {
    throw new VrStatusError(
      "No TTY available for the login prompt. Pass `readRedirectUrl` or run `discord-vr-status login` in a terminal."
    );
  }
  const { createInterface: createInterface2 } = await import("readline/promises");
  const rl = createInterface2({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question("Redirect URL: ");
  } finally {
    rl.close();
  }
}
var VrStatus;
var init_client = __esm({
  "src/client.ts"() {
    "use strict";
    init_constants();
    init_errors();
    init_http();
    init_lock();
    init_pkce();
    init_session();
    init_store();
    init_tokens();
    VrStatus = class extends EventEmitter {
      options;
      store;
      tokens;
      sessionToken;
      running;
      timer = null;
      busy = false;
      failures = 0;
      lastError = null;
      sessionReady = false;
      persistedSessionToken;
      stopping = null;
      lock;
      constructor(options = {}) {
        super();
        const intervalMs = Math.max(MIN_INTERVAL_MS, options.intervalMs ?? DEFAULT_INTERVAL_MS);
        this.options = {
          authFile: options.authFile ?? defaultAuthFile(),
          tokenStore: options.tokenStore ?? null,
          activity: { ...DEFAULT_ACTIVITY, ...options.activity ?? {} },
          intervalMs,
          maxBackoffMs: Math.max(intervalMs, options.maxBackoffMs ?? MAX_BACKOFF_MS),
          requestTimeoutMs: Math.max(0, options.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS),
          deleteSessionOnStop: options.deleteSessionOnStop ?? true,
          keepProcessAlive: options.keepProcessAlive ?? false,
          lock: options.lock ?? true,
          fetch: options.fetch ?? globalThis.fetch,
          logger: options.logger ?? null,
          clientId: options.clientId ?? META_APPLICATION_ID,
          redirectUri: options.redirectUri ?? META_REDIRECT_URL,
          scopes: options.scopes ?? DEFAULT_SCOPES
        };
        if (typeof this.options.fetch !== "function") {
          throw new VrStatusError("No global fetch found. Use Node.js 18+ or pass `options.fetch`.");
        }
        this.store = this.options.tokenStore ?? new FileTokenStore(this.options.authFile);
        this.lock = this.options.lock && this.store instanceof FileTokenStore ? new InstanceLock(`${this.store.filePath}.lock`) : null;
        this.tokens = normalizeTokens(options.tokens);
        this.sessionToken = this.tokens?.sessionToken ?? null;
        this.running = false;
        this.persistedSessionToken = this.sessionToken;
      }
      log(level, message) {
        this.options.logger?.(level, message);
      }
      /** Emitting `error` without a listener would throw and kill the process. */
      emitError(error) {
        if (this.listenerCount("error") > 0) this.emit("error", error);
        else this.log("error", error.message);
      }
      on(event, listener) {
        return super.on(event, listener);
      }
      once(event, listener) {
        return super.once(event, listener);
      }
      /**
       * Step 1 of a login that can be finished later (phone, headless server).
       * The verifier is sensitive: store it privately and delete it afterwards.
       */
      async createLoginUrl() {
        const { verifier, challenge } = createPkce();
        const state = randomBytes2(16).toString("base64url");
        const url = buildAuthorizeUrl({
          state,
          challenge,
          scopes: this.options.scopes,
          clientId: this.options.clientId,
          redirectUri: this.options.redirectUri
        });
        return { url, state, verifier, createdAt: Date.now() };
      }
      /** Step 2: exchange the pasted redirect URL (or bare code) for tokens. */
      async completeLogin({ redirectUrl, verifier, state }) {
        const { code, state: returnedState } = parseRedirectUrl(redirectUrl);
        if (!code) {
          throw new VrStatusError(
            "The URL did not contain a `code` parameter. Paste the full URL from your browser."
          );
        }
        if (!verifier) {
          throw new VrStatusError("The PKCE verifier is missing. Start the login again.");
        }
        if (state && returnedState && returnedState !== state) {
          throw new VrStatusError("OAuth `state` mismatch. Start the login again and use the fresh URL.");
        }
        if (state && !returnedState) {
          this.log("warn", "The redirect URL carried no `state` parameter; continuing with PKCE only.");
        }
        const tokens = await exchangeCode({
          code,
          codeVerifier: verifier,
          fetchImpl: this.options.fetch,
          clientId: this.options.clientId,
          redirectUri: this.options.redirectUri,
          timeoutMs: this.options.requestTimeoutMs
        });
        this.tokens = tokens;
        this.sessionToken = null;
        this.persistedSessionToken = null;
        await this.store.save(tokens);
        this.log("info", "Login successful, tokens saved.");
        this.emit("login", { expiresAt: tokens.expiresAt });
        return { expiresAt: tokens.expiresAt };
      }
      /** Interactive login in one call (needs a terminal). */
      async login({
        onAuthorizeUrl,
        readRedirectUrl,
        timeoutMs = 10 * 6e4
      } = {}) {
        const request = await this.createLoginUrl();
        if (onAuthorizeUrl) {
          await onAuthorizeUrl(request.url);
        } else {
          process.stderr.write(
            `
Open this URL in your browser:
${request.url}

After authorizing, copy the full oculus.com URL you were redirected to and paste it below.

`
          );
        }
        const reader = readRedirectUrl ?? defaultReadRedirectUrl;
        const input = await withTimeout(
          Promise.resolve(reader()),
          timeoutMs,
          "Timed out while waiting for the redirect URL."
        );
        return this.completeLogin({ redirectUrl: input, verifier: request.verifier, state: request.state });
      }
      /** Starts the keep-alive loop and creates the VR session immediately. */
      async start({ login = true } = {}) {
        if (this.running) return this;
        await this.lock?.acquire();
        try {
          if (!this.tokens) this.tokens = await this.store.load();
          if (!this.tokens?.accessToken && !this.tokens?.refreshToken) {
            if (!login) {
              throw new VrStatusError(
                "Not authenticated. Run `discord-vr-status login` first, then start the bot."
              );
            }
            await this.login();
          }
          this.running = true;
          this.sessionReady = false;
          await this.tick();
          if (!this.running) throw this.lastError ?? new VrStatusError("The VR session could not be started.");
          this.schedule();
          return this;
        } catch (err) {
          this.running = false;
          await this.lock?.release();
          throw err;
        }
      }
      /** Stops the loop and, by default, deletes the headless session. */
      async stop({ deleteSession = this.options.deleteSessionOnStop } = {}) {
        if (this.stopping) return this.stopping;
        this.stopping = (async () => {
          this.running = false;
          if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
          }
          const stored = this.sessionToken ? null : await this.store.load().catch(() => null);
          const sessionToken = this.sessionToken ?? stored?.sessionToken ?? null;
          let ownsFile = true;
          if (deleteSession && sessionToken && this.lock) {
            try {
              await this.lock.acquire();
            } catch (err) {
              ownsFile = false;
              this.log("warn", `Leaving the VR session alone: ${err.message}`);
            }
          }
          if (deleteSession && sessionToken && ownsFile) {
            const accessToken = await this.validAccessToken().catch(() => null);
            if (accessToken) {
              try {
                await deleteHeadlessSession(
                  this.options.fetch,
                  accessToken,
                  sessionToken,
                  this.options.requestTimeoutMs
                );
                this.log("info", "VR session deleted.");
              } catch (err) {
                this.lastError = err;
                this.log("warn", `Could not delete the VR session: ${err.message}`);
                this.emitError(err);
              }
            }
          }
          if (sessionToken) {
            this.sessionToken = null;
            if (this.tokens) this.tokens = { ...this.tokens, sessionToken: null };
            this.persistedSessionToken = null;
            await this.store.save(this.tokens).catch(() => void 0);
          }
          this.sessionReady = false;
          await this.lock?.release();
          this.emit("stopped");
          return this;
        })();
        try {
          return await this.stopping;
        } finally {
          this.stopping = null;
        }
      }
      /** Changes the activity; pushed on the next tick. */
      async setActivity(activity) {
        this.options.activity = { ...DEFAULT_ACTIVITY, ...activity };
        if (this.running) await this.tick();
      }
      async status() {
        const tokens = this.tokens ?? await this.store.load();
        const expiresAt = tokens?.expiresAt ?? null;
        return {
          authenticated: Boolean(tokens?.accessToken || tokens?.refreshToken),
          running: this.running,
          sessionActive: Boolean(this.sessionToken ?? tokens?.sessionToken),
          expiresAt,
          expiresInMs: expiresAt ? new Date(expiresAt).getTime() - Date.now() : null,
          lastError: this.lastError ? this.lastError.message : null,
          store: this.store.constructor?.name ?? "TokenStore",
          authFile: this.store instanceof FileTokenStore ? this.store.filePath : null
        };
      }
      async validAccessToken({ forceRefresh = false } = {}) {
        if (!this.tokens) this.tokens = await this.store.load();
        if (!this.tokens?.accessToken && !this.tokens?.refreshToken) {
          throw new VrStatusError("Not authenticated.");
        }
        if (forceRefresh || isExpiring(this.tokens)) {
          this.tokens = await refreshTokens({
            refreshToken: this.tokens.refreshToken,
            fetchImpl: this.options.fetch,
            clientId: this.options.clientId,
            previous: this.tokens,
            timeoutMs: this.options.requestTimeoutMs
          });
          this.persistedSessionToken = this.sessionToken;
          await this.store.save(this.tokens);
          this.log("info", `Access token refreshed (expires ${this.tokens.expiresAt ?? "unknown"}).`);
          this.emit("refreshed", { expiresAt: this.tokens.expiresAt });
        }
        if (!this.tokens.accessToken) {
          throw new VrStatusError("Not authenticated. Run `login` again.");
        }
        return this.tokens.accessToken;
      }
      async createSession(accessToken) {
        try {
          return await createHeadlessSession(
            this.options.fetch,
            accessToken,
            this.options.activity,
            this.sessionToken,
            this.options.requestTimeoutMs
          );
        } catch (err) {
          const status = err.status;
          if (this.sessionToken && status && status >= 400 && status < 500) {
            this.log("warn", `Stored session token was rejected (${status}), creating a new session.`);
            this.sessionToken = null;
            return createHeadlessSession(
              this.options.fetch,
              accessToken,
              this.options.activity,
              void 0,
              this.options.requestTimeoutMs
            );
          }
          throw err;
        }
      }
      async tick() {
        if (this.busy) return;
        this.busy = true;
        try {
          let accessToken = await this.validAccessToken();
          let token;
          try {
            token = await this.createSession(accessToken);
          } catch (err) {
            if (err.status !== 401 || !this.tokens?.refreshToken) throw err;
            accessToken = await this.validAccessToken({ forceRefresh: true });
            token = await this.createSession(accessToken);
          }
          const previous = this.sessionToken;
          this.sessionToken = token ?? previous ?? null;
          if (this.sessionToken && this.sessionToken !== this.persistedSessionToken) {
            this.tokens = { ...this.tokens, sessionToken: this.sessionToken };
            this.persistedSessionToken = this.sessionToken;
            await this.store.save(this.tokens).catch((err) => {
              this.log("warn", `Could not save the session token: ${err.message}`);
            });
          }
          this.failures = 0;
          this.lastError = null;
          if (!this.sessionReady) {
            this.sessionReady = true;
            this.log("info", "VR headless session is live.");
            this.emit("ready", { sessionToken: this.sessionToken });
          }
        } catch (err) {
          this.failures += 1;
          this.lastError = err;
          if (isRevokedGrant(err)) {
            this.running = false;
            if (this.timer) {
              clearTimeout(this.timer);
              this.timer = null;
            }
            const error = new VrStatusError(
              "The Discord authorization was revoked or expired. Run `discord-vr-status login` again.",
              { code: "invalid_grant", cause: err }
            );
            this.lastError = error;
            this.log("error", error.message);
            this.emitError(error);
            return;
          }
          this.log("error", `Status update failed (attempt ${this.failures}): ${err.message}`);
          this.emitError(err);
        } finally {
          this.busy = false;
        }
      }
      nextDelay() {
        if (!this.failures) return this.options.intervalMs;
        const backoff = this.options.intervalMs * 2 ** Math.min(this.failures, 8);
        return Math.min(backoff, this.options.maxBackoffMs);
      }
      schedule(delayMs = this.nextDelay()) {
        if (!this.running) return;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          this.timer = null;
          void this.tick().finally(() => this.schedule());
        }, delayMs);
        if (!this.options.keepProcessAlive) this.timer.unref();
      }
    };
  }
});

// src/cli.ts
import { mkdir as mkdir3, chmod as chmod2, readFile as readFile3, rm as rm3, writeFile as writeFile2 } from "fs/promises";
import { dirname as dirname3 } from "path";
import { createInterface } from "readline/promises";
import { parseArgs } from "util";
var require_cli = __commonJS({
  "src/cli.ts"() {
    init_client();
    init_store();
    init_errors();
    var USAGE = `discord-vr-status \u2014 give your Discord account the green VR indicator

Usage:
  discord-vr-status login   [--auth-file <path>] [--url <redirect-url>] [--print-url]
  discord-vr-status run     [--auth-file <path>] [--interval <ms>] [--name <text>]
  discord-vr-status status  [--auth-file <path>]
  discord-vr-status logout  [--auth-file <path>]
  discord-vr-status --help

Options:
  --auth-file <path>   Token cache file (default: $DISCORD_VR_AUTH_FILE, $AUTH_FILE_PATH or ./auth.json)
  --url <redirect-url> Finish a login started elsewhere (no terminal prompt needed)
  --print-url          Print the authorize URL and exit; finish later with --url
  --interval <ms>      Keep-alive interval in milliseconds (default: 60000)
  --name <text>        Activity name used for the VR session (default: "~~")
`;
    var PENDING_TTL_MS = 10 * 6e4;
    function parse(argv) {
      return parseArgs({
        args: argv,
        allowPositionals: true,
        options: {
          "auth-file": { type: "string" },
          url: { type: "string" },
          interval: { type: "string" },
          name: { type: "string" },
          "print-url": { type: "boolean" },
          help: { type: "boolean", short: "h" }
        }
      });
    }
    function makeStatus(values, { keepProcessAlive = false } = {}) {
      const intervalMs = values.interval ? Number(values.interval) : void 0;
      if (values.interval && (!Number.isFinite(intervalMs) || intervalMs < 1e4)) {
        throw new VrStatusError("--interval must be a number of milliseconds (>= 10000).");
      }
      return new VrStatus({
        authFile: values["auth-file"],
        intervalMs,
        keepProcessAlive,
        activity: values.name ? { name: values.name } : void 0,
        logger: (level, message) => {
          process.stderr.write(`[${(/* @__PURE__ */ new Date()).toISOString()}] ${level.toUpperCase()} ${message}
`);
        }
      });
    }
    function pendingPath(vr) {
      if (!(vr.store instanceof FileTokenStore)) {
        throw new VrStatusError("Login needs the file token store (no custom tokenStore in the CLI).");
      }
      return `${vr.store.filePath}.login.json`;
    }
    async function cmdLogin(values) {
      const vr = makeStatus(values);
      const file = pendingPath(vr);
      let request;
      if (values.url) {
        try {
          request = JSON.parse(await readFile3(file, "utf8"));
        } catch {
          throw new VrStatusError(
            "No pending login found. Run `discord-vr-status login` first to get the authorize URL."
          );
        }
        if (Date.now() - (request.createdAt ?? 0) > PENDING_TTL_MS) {
          await rm3(file, { force: true });
          throw new VrStatusError("The login link expired (10 minutes). Run the login command again.");
        }
      } else {
        const created = await vr.createLoginUrl();
        request = created;
        await mkdir3(dirname3(file), { recursive: true });
        await writeFile2(file, `${JSON.stringify(created, null, 2)}
`, { mode: 384 });
        await chmod2(file, 384).catch(() => void 0);
        process.stdout.write(
          `
1. Open this URL in your browser (any device works):

${created.url}

2. Log in to Discord and click "Authorize".
3. You will be redirected to an oculus.com page that shows an error. That is expected.
4a. On a computer: copy the FULL URL from the address bar and paste it below.
4b. On a phone / no terminal: copy the URL anywhere, then run the same command as
    discord-vr-status login --auth-file "${vr.store.filePath}" --url "<paste-url>"
    within 10 minutes.

`
        );
      }
      let input = values.url;
      if (!input && values["print-url"]) return;
      if (!input) {
        if (!process.stdin.isTTY) {
          throw new VrStatusError(
            'No TTY available for the prompt. Finish with `login --url "<redirect-url>"` instead.'
          );
        }
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        try {
          input = await rl.question("Redirect URL (or just the code): ");
        } finally {
          rl.close();
        }
      }
      const result = await vr.completeLogin({
        redirectUrl: input.trim(),
        verifier: request.verifier,
        state: request.state
      });
      await rm3(file, { force: true });
      process.stdout.write(
        `
Logged in. Tokens saved to ${vr.store instanceof FileTokenStore ? vr.store.filePath : "the token store"}
Access token expires: ${result.expiresAt ?? "unknown"}
Start it with: npx discord-vr-status run
`
      );
    }
    async function cmdRun(values) {
      const vr = makeStatus(values, { keepProcessAlive: true });
      const snapshot = await vr.status();
      if (!snapshot.authenticated) {
        throw new VrStatusError("Not authenticated. Run `discord-vr-status login` first.");
      }
      const shutdown = () => {
        process.stderr.write("\nStopping, deleting the VR session...\n");
        void vr.stop().then(() => process.exit(0)).catch((err) => {
          process.stderr.write(`Could not stop cleanly: ${err.message}
`);
          process.exit(1);
        });
      };
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
      await vr.start({ login: false });
      process.stdout.write(
        "VR session is live. Other users now see the VR indicator on your account. Press Ctrl+C to stop.\n"
      );
    }
    async function cmdStatus(values) {
      const vr = makeStatus(values);
      const snapshot = await vr.status();
      const expiresIn = snapshot.expiresInMs;
      const days = expiresIn === null ? null : Math.floor(expiresIn / 864e5);
      const hours = expiresIn === null ? null : Math.floor(expiresIn % 864e5 / 36e5);
      const minutes = expiresIn === null ? null : Math.floor(expiresIn % 36e5 / 6e4);
      process.stdout.write(
        `auth file:      ${snapshot.authFile ?? "(custom store)"}
authenticated:  ${snapshot.authenticated ? "yes" : "no"}
session active: ${snapshot.sessionActive ? "yes" : "no"}
token expires:  ${snapshot.expiresAt ?? "unknown"}
expires in:     ${days === null ? "unknown" : `${days}d ${hours}h ${minutes}m`}
` + (snapshot.lastError ? `last error:    ${snapshot.lastError}
` : "")
      );
    }
    async function cmdLogout(values) {
      const vr = makeStatus(values);
      const snapshot = await vr.status();
      if (!snapshot.authenticated && !snapshot.sessionActive) {
        throw new VrStatusError("Not logged in.");
      }
      await vr.stop();
      await vr.store.clear();
      process.stdout.write(
        `Logged out. Removed ${vr.store instanceof FileTokenStore ? vr.store.filePath : "the token store"}.
`
      );
    }
    async function main(argv) {
      const { values, positionals } = parse(argv);
      if (values.help || positionals.length === 0) {
        process.stdout.write(USAGE);
        return;
      }
      switch (positionals[0]) {
        case "login":
          return cmdLogin(values);
        case "run":
          return cmdRun(values);
        case "status":
          return cmdStatus(values);
        case "logout":
          return cmdLogout(values);
        default:
          process.stderr.write(`Unknown command: ${positionals[0]}

${USAGE}`);
          process.exitCode = 1;
      }
    }
    main(process.argv.slice(2)).catch((err) => {
      process.stderr.write(`Error: ${err.message}
`);
      if (process.env.DEBUG) process.stderr.write(`${err.stack}
`);
      process.exitCode = 1;
    });
  }
});
export default require_cli();
//# sourceMappingURL=cli.mjs.map