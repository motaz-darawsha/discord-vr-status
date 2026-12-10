import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';

import {
  DEFAULT_ACTIVITY,
  DEFAULT_INTERVAL_MS,
  DEFAULT_SCOPES,
  MAX_BACKOFF_MS,
  META_APPLICATION_ID,
  META_REDIRECT_URL,
  type Activity,
  type ResolvedActivity,
} from './constants.js';
import { VrStatusError } from './errors.js';
import { exchangeCode, refreshTokens, type FetchLike } from './http.js';
import { buildAuthorizeUrl, createPkce, parseRedirectUrl } from './pkce.js';
import {
  createHeadlessSession,
  deleteHeadlessSession,
} from './session.js';
import { FileTokenStore, type TokenStore } from './store.js';
import { isExpiring, normalizeTokens, type VrTokens } from './tokens.js';

export type LogLevel = 'info' | 'warn' | 'error';
export type Logger = (level: LogLevel, message: string) => void;

export interface VrStatusOptions {
  /** Token cache path. Defaults to `DISCORD_VR_AUTH_FILE`, `AUTH_FILE_PATH`, then `./auth.json`. */
  authFile?: string;
  tokenStore?: TokenStore | null;
  tokens?: VrTokens | null;
  activity?: Activity;
  intervalMs?: number;
  maxBackoffMs?: number;
  deleteSessionOnStop?: boolean;
  keepProcessAlive?: boolean;
  fetch?: FetchLike;
  logger?: Logger | null;
  clientId?: string;
  redirectUri?: string;
  scopes?: readonly string[];
}

export interface LoginRequest {
  url: string;
  state: string;
  verifier: string;
  createdAt: number;
}

export interface LoginOptions {
  onAuthorizeUrl?: (url: string) => void | Promise<void>;
  readRedirectUrl?: () => string | Promise<string>;
  timeoutMs?: number;
}

export interface CompleteLoginOptions {
  redirectUrl: string;
  verifier: string;
  state?: string | null;
}

export interface VrStatusSnapshot {
  authenticated: boolean;
  running: boolean;
  sessionActive: boolean;
  expiresAt: string | null;
  expiresInMs: number | null;
  lastError: string | null;
  store: string;
  authFile: string | null;
}

export interface ReadyInfo {
  sessionToken: string | null;
}

export interface LoginInfo {
  expiresAt: string | null;
}

function defaultAuthFile(): string {
  return process.env.DISCORD_VR_AUTH_FILE || process.env.AUTH_FILE_PATH || 'auth.json';
}

/** Headless-session client for a Discord user account. */
export class VrStatus extends EventEmitter {
  readonly options: Required<Omit<VrStatusOptions, 'tokenStore' | 'logger' | 'tokens'>> & {
    tokenStore: TokenStore | null;
    logger: Logger | null;
    activity: ResolvedActivity;
  };
  store: TokenStore;
  tokens: VrTokens | null;
  sessionToken: string | null;
  running: boolean;

  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private failures = 0;
  private lastError: Error | null = null;
  private sessionReady = false;
  private persistedSessionToken: string | null;
  private stopping: Promise<this> | null = null;

  constructor(options: VrStatusOptions = {}) {
    super();

    this.options = {
      authFile: options.authFile ?? defaultAuthFile(),
      tokenStore: options.tokenStore ?? null,
      activity: { ...DEFAULT_ACTIVITY, ...(options.activity ?? {}) },
      intervalMs: options.intervalMs ?? DEFAULT_INTERVAL_MS,
      maxBackoffMs: options.maxBackoffMs ?? MAX_BACKOFF_MS,
      deleteSessionOnStop: options.deleteSessionOnStop ?? true,
      keepProcessAlive: options.keepProcessAlive ?? false,
      fetch: options.fetch ?? globalThis.fetch,
      logger: options.logger ?? null,
      clientId: options.clientId ?? META_APPLICATION_ID,
      redirectUri: options.redirectUri ?? META_REDIRECT_URL,
      scopes: options.scopes ?? DEFAULT_SCOPES,
    };

    if (typeof this.options.fetch !== 'function') {
      throw new VrStatusError('No global fetch found. Use Node.js 18+ or pass `options.fetch`.');
    }

    this.store = this.options.tokenStore ?? new FileTokenStore(this.options.authFile);
    this.tokens = normalizeTokens(options.tokens);
    this.sessionToken = this.tokens?.sessionToken ?? null;
    this.running = false;
    this.persistedSessionToken = this.sessionToken;
  }

  private log(level: LogLevel, message: string): void {
    this.options.logger?.(level, message);
  }

  /** Emitting `error` without a listener would throw and kill the process. */
  emitError(error: Error): void {
    if (this.listenerCount('error') > 0) this.emit('error', error);
  }

  on(event: 'ready', listener: (info: ReadyInfo) => void): this;
  on(event: 'login' | 'refreshed', listener: (info: LoginInfo) => void): this;
  on(event: 'stopped', listener: () => void): this;
  on(event: 'error', listener: (error: VrStatusError) => void): this;
  on(event: string, listener: (...args: any[]) => void): this {
    return super.on(event, listener);
  }

  once(event: 'ready', listener: (info: ReadyInfo) => void): this;
  once(event: 'login' | 'refreshed', listener: (info: LoginInfo) => void): this;
  once(event: 'stopped', listener: () => void): this;
  once(event: 'error', listener: (error: VrStatusError) => void): this;
  once(event: string, listener: (...args: any[]) => void): this {
    return super.once(event, listener);
  }

  /**
   * Step 1 of a login that can be finished later (phone, headless server).
   * The verifier is sensitive: store it privately and delete it afterwards.
   */
  async createLoginUrl(): Promise<LoginRequest> {
    const { verifier, challenge } = createPkce();
    const state = randomBytes(16).toString('base64url');
    const url = buildAuthorizeUrl({
      state,
      challenge,
      scopes: this.options.scopes,
      clientId: this.options.clientId,
      redirectUri: this.options.redirectUri,
    });
    return { url, state, verifier, createdAt: Date.now() };
  }

  /** Step 2: exchange the pasted redirect URL (or bare code) for tokens. */
  async completeLogin({ redirectUrl, verifier, state }: CompleteLoginOptions): Promise<LoginInfo> {
    const { code, state: returnedState } = parseRedirectUrl(redirectUrl);

    if (!code) {
      throw new VrStatusError(
        'The URL did not contain a `code` parameter. Paste the full URL from your browser.',
      );
    }
    if (!verifier) {
      throw new VrStatusError('The PKCE verifier is missing. Start the login again.');
    }
    if (state && returnedState && returnedState !== state) {
      throw new VrStatusError('OAuth `state` mismatch. Start the login again and use the fresh URL.');
    }

    const tokens = await exchangeCode({
      code,
      codeVerifier: verifier,
      fetchImpl: this.options.fetch,
      clientId: this.options.clientId,
      redirectUri: this.options.redirectUri,
    });

    this.tokens = tokens;
    this.sessionToken = null;
    this.persistedSessionToken = null;
    await this.store.save(tokens);
    this.log('info', 'Login successful, tokens saved.');
    this.emit('login', { expiresAt: tokens.expiresAt });
    return { expiresAt: tokens.expiresAt };
  }

  /** Interactive login in one call (needs a terminal). */
  async login({
    onAuthorizeUrl,
    readRedirectUrl,
    timeoutMs = 10 * 60_000,
  }: LoginOptions = {}): Promise<LoginInfo> {
    const request = await this.createLoginUrl();

    if (onAuthorizeUrl) {
      await onAuthorizeUrl(request.url);
    } else {
      process.stderr.write(
        `\nOpen this URL in your browser:\n${request.url}\n\n` +
          'After authorizing, copy the full oculus.com URL you were redirected to and paste it below.\n\n',
      );
    }

    const reader = readRedirectUrl ?? defaultReadRedirectUrl;
    const input = await withTimeout(
      Promise.resolve(reader()),
      timeoutMs,
      'Timed out while waiting for the redirect URL.',
    );

    return this.completeLogin({ redirectUrl: input, verifier: request.verifier, state: request.state });
  }

  /** Starts the keep-alive loop and creates the VR session immediately. */
  async start({ login = true }: { login?: boolean } = {}): Promise<this> {
    if (this.running) return this;

    if (!this.tokens) this.tokens = await this.store.load();

    if (!this.tokens?.accessToken && !this.tokens?.refreshToken) {
      if (!login) {
        throw new VrStatusError(
          'Not authenticated. Run `discord-vr-status login` first, then start the bot.',
        );
      }
      await this.login();
    }

    this.running = true;
    this.sessionReady = false;

    await this.tick();
    if (this.running) this.schedule();
    return this;
  }

  /** Stops the loop and, by default, deletes the headless session. */
  async stop({ deleteSession = this.options.deleteSessionOnStop }: { deleteSession?: boolean } = {}): Promise<this> {
    if (this.stopping) return this.stopping;

    this.stopping = (async () => {
      this.running = false;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }

      const sessionToken = this.sessionToken;
      if (deleteSession && sessionToken) {
        const accessToken = await this.validAccessToken().catch(() => null);
        if (accessToken) {
          try {
            await deleteHeadlessSession(this.options.fetch, accessToken, sessionToken);
            this.log('info', 'VR session deleted.');
          } catch (err) {
            this.lastError = err as Error;
            this.log('warn', `Could not delete the VR session: ${(err as Error).message}`);
            this.emitError(err as Error);
          }
        }
      }

      if (sessionToken) {
        this.sessionToken = null;
        if (this.tokens) this.tokens = { ...this.tokens, sessionToken: null };
        this.persistedSessionToken = null;
        await this.store.save(this.tokens as VrTokens).catch(() => undefined);
      }

      this.sessionReady = false;
      this.emit('stopped');
      return this;
    })();

    try {
      return await this.stopping;
    } finally {
      this.stopping = null;
    }
  }

  /** Changes the activity; pushed on the next tick. */
  async setActivity(activity: Activity): Promise<void> {
    this.options.activity = { ...DEFAULT_ACTIVITY, ...activity };
    if (this.running) await this.tick();
  }

  async status(): Promise<VrStatusSnapshot> {
    const tokens = this.tokens ?? (await this.store.load());
    const expiresAt = tokens?.expiresAt ?? null;
    return {
      authenticated: Boolean(tokens?.accessToken || tokens?.refreshToken),
      running: this.running,
      sessionActive: Boolean(this.sessionToken ?? tokens?.sessionToken),
      expiresAt,
      expiresInMs: expiresAt ? new Date(expiresAt).getTime() - Date.now() : null,
      lastError: this.lastError ? this.lastError.message : null,
      store: this.store.constructor?.name ?? 'TokenStore',
      authFile: this.store instanceof FileTokenStore ? this.store.filePath : null,
    };
  }

  private async validAccessToken({ forceRefresh = false }: { forceRefresh?: boolean } = {}): Promise<string> {
    if (!this.tokens) this.tokens = await this.store.load();
    if (!this.tokens?.accessToken && !this.tokens?.refreshToken) {
      throw new VrStatusError('Not authenticated.');
    }

    if (forceRefresh || isExpiring(this.tokens)) {
      this.tokens = await refreshTokens({
        refreshToken: this.tokens.refreshToken,
        fetchImpl: this.options.fetch,
        clientId: this.options.clientId,
        previous: this.tokens,
      });
      this.persistedSessionToken = this.sessionToken;
      await this.store.save(this.tokens);
      this.log('info', `Access token refreshed (expires ${this.tokens.expiresAt ?? 'unknown'}).`);
      this.emit('refreshed', { expiresAt: this.tokens.expiresAt });
    }

    if (!this.tokens.accessToken) {
      throw new VrStatusError('Not authenticated. Run `login` again.');
    }
    return this.tokens.accessToken;
  }

  private async createSession(accessToken: string): Promise<string | null> {
    try {
      return await createHeadlessSession(
        this.options.fetch,
        accessToken,
        this.options.activity,
        this.sessionToken,
      );
    } catch (err) {
      const status = (err as VrStatusError).status;
      // A stale session token is rejected: retry once without it.
      if (this.sessionToken && status && status >= 400 && status < 500) {
        this.log('warn', `Stored session token was rejected (${status}), creating a new session.`);
        this.sessionToken = null;
        return createHeadlessSession(
          this.options.fetch,
          accessToken,
          this.options.activity,
          undefined,
        );
      }
      throw err;
    }
  }

  private async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;

    try {
      let accessToken = await this.validAccessToken();
      let token: string | null;
      try {
        token = await this.createSession(accessToken);
      } catch (err) {
        if ((err as VrStatusError).status !== 401 || !this.tokens?.refreshToken) throw err;
        accessToken = await this.validAccessToken({ forceRefresh: true });
        token = await this.createSession(accessToken);
      }

      const previous = this.sessionToken;
      this.sessionToken = token ?? previous ?? null;

      if (this.sessionToken && this.sessionToken !== this.persistedSessionToken) {
        this.tokens = { ...(this.tokens as VrTokens), sessionToken: this.sessionToken };
        this.persistedSessionToken = this.sessionToken;
        await this.store.save(this.tokens).catch((err: Error) => {
          this.log('warn', `Could not save the session token: ${err.message}`);
        });
      }

      this.failures = 0;
      this.lastError = null;

      if (!this.sessionReady) {
        this.sessionReady = true;
        this.log('info', 'VR headless session is live.');
        this.emit('ready', { sessionToken: this.sessionToken });
      }
    } catch (err) {
      this.failures += 1;
      this.lastError = err as Error;
      this.log('error', `Status update failed (attempt ${this.failures}): ${(err as Error).message}`);
      this.emitError(err as Error);
    } finally {
      this.busy = false;
    }
  }

  private nextDelay(): number {
    if (!this.failures) return this.options.intervalMs;
    const backoff = this.options.intervalMs * 2 ** Math.min(this.failures, 8);
    return Math.min(backoff, this.options.maxBackoffMs);
  }

  private schedule(delayMs: number = this.nextDelay()): void {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);

    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick().finally(() => this.schedule());
    }, delayMs);

    if (!this.options.keepProcessAlive) this.timer.unref();
  }
}

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  if (!ms || !Number.isFinite(ms)) return promise;

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new VrStatusError(message)), ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function defaultReadRedirectUrl(): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new VrStatusError(
      'No TTY available for the login prompt. Pass `readRedirectUrl` or run `discord-vr-status login` in a terminal.',
    );
  }

  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question('Redirect URL: ');
  } finally {
    rl.close();
  }
}
