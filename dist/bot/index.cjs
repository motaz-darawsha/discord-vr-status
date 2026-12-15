"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/bot/index.ts
var bot_exports = {};
__export(bot_exports, {
  VR_BOT_IDENTIFY: () => VR_BOT_IDENTIFY,
  VR_COMPANION_INTENTS: () => VR_COMPANION_INTENTS,
  VrGatewaySession: () => VrGatewaySession,
  VrStatusError: () => VrStatusError,
  attachVrBot: () => attachVrBot,
  keepVrPresence: () => keepVrPresence,
  sendVrPresence: () => sendVrPresence,
  startVrCompanion: () => startVrCompanion,
  withVrBotIdentity: () => withVrBotIdentity
});
module.exports = __toCommonJS(bot_exports);

// src/constants.ts
var DISCORD_API = "https://discord.com/api/v10";
var DISCORD_TOKEN_URL = `${DISCORD_API}/oauth2/token`;
var HEADLESS_SESSIONS_URL = `${DISCORD_API}/users/@me/headless-sessions`;
var HEADLESS_SESSIONS_DELETE_URL = `${HEADLESS_SESSIONS_URL}/delete`;
var META_APPLICATION_ID = "1417273808645259344";
var MAX_BACKOFF_MS = 5 * 6e4;
var REFRESH_SKEW_MS = 5 * 6e4;
var DEFAULT_ACTIVITY = Object.freeze({
  name: "~~",
  type: 6,
  applicationId: META_APPLICATION_ID,
  platform: "meta_quest"
});
var VR_BOT_IDENTIFY = Object.freeze({
  os: "android",
  browser: "Discord VR",
  device: "Discord VR"
});

// src/errors.ts
var VrStatusError = class extends Error {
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

// src/bot/companion.ts
var GATEWAY_URL = "wss://gateway.discord.gg/?v=10&encoding=json";
var VR_COMPANION_INTENTS = 1 | 32768;
async function resolveWebSocket(WebSocket) {
  if (WebSocket) return WebSocket;
  if (typeof globalThis.WebSocket === "function") {
    return globalThis.WebSocket;
  }
  try {
    const mod = await import("ws");
    const ctor = mod.WebSocket ?? mod.default ?? mod;
    if (typeof ctor === "function") return ctor;
  } catch (err) {
    throw new VrStatusError(
      "No WebSocket implementation. Use Node.js 22+ or install the optional `ws` package.",
      { cause: err }
    );
  }
  throw new VrStatusError(
    "No WebSocket implementation. Use Node.js 22+ or install the optional `ws` package."
  );
}
function attachSocketHandlers(socket, handlers) {
  const readData = (data) => typeof data === "string" ? data : String(data?.toString?.() ?? data);
  if (typeof socket.addEventListener === "function") {
    socket.addEventListener("message", (event) => handlers.message?.(readData(event.data)));
    socket.addEventListener(
      "close",
      (event) => handlers.close?.(event.code, event.reason)
    );
    socket.addEventListener("error", () => handlers.error?.());
    return;
  }
  socket.on?.("message", (data) => handlers.message?.(readData(data)));
  socket.on?.(
    "close",
    (code, reason) => handlers.close?.(code, reason === void 0 ? void 0 : String(reason))
  );
  socket.on?.("error", () => handlers.error?.());
}
var VrGatewaySession = class {
  token;
  user = null;
  ready = false;
  WebSocket;
  intents;
  properties;
  activity;
  status;
  startTimeoutMs;
  refreshMs;
  logger;
  socket = null;
  heartbeat = null;
  refresh = null;
  sequence = null;
  retry = 0;
  stopped = false;
  readyWaiters = [];
  constructor(options) {
    if (!options.token) throw new VrStatusError("A bot token is required for the companion session.");
    this.token = options.token;
    this.WebSocket = options.WebSocket;
    this.intents = options.intents ?? VR_COMPANION_INTENTS;
    this.properties = options.properties ?? { ...VR_BOT_IDENTIFY };
    this.activity = options.activity ?? null;
    this.status = options.status ?? "online";
    this.startTimeoutMs = options.startTimeoutMs ?? 2e4;
    this.refreshMs = options.refreshMs ?? 2e4;
    this.logger = options.logger ?? console;
  }
  log(level, message) {
    if (this.logger !== false) {
      this.logger[level]?.(`[vr] ${message}`);
    }
  }
  async start() {
    this.WebSocket ??= await resolveWebSocket(this.WebSocket);
    this.connect();
    await new Promise((resolve) => {
      if (this.ready) return resolve();
      this.readyWaiters.push(resolve);
      const timer = setTimeout(resolve, this.startTimeoutMs);
      timer.unref?.();
    });
    if (!this.ready) {
      await this.stop();
      throw new VrStatusError("The companion session did not become ready in time.");
    }
    return this;
  }
  connect() {
    if (this.stopped || !this.WebSocket) return;
    const socket = new this.WebSocket(GATEWAY_URL);
    this.socket = socket;
    attachSocketHandlers(socket, {
      message: (raw) => this.handleMessage(raw),
      close: (code) => this.handleClose(code),
      error: () => void 0
    });
  }
  send(payload) {
    try {
      this.socket?.send(JSON.stringify(payload));
    } catch {
    }
  }
  handleMessage(raw) {
    let packet;
    try {
      packet = JSON.parse(raw);
    } catch {
      return;
    }
    if (packet.s !== void 0) this.sequence = packet.s;
    if (packet.op === 10) {
      const interval = Number(packet.d?.heartbeat_interval) || 41250;
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => this.send({ op: 1, d: this.sequence }), interval);
      this.heartbeat.unref?.();
      this.send({
        op: 2,
        d: { token: this.token, intents: this.intents, properties: this.properties }
      });
      return;
    }
    if (packet.op === 1) {
      this.send({ op: 1, d: this.sequence });
      return;
    }
    if (packet.t === "READY") {
      this.user = { id: packet.d?.user?.id, tag: packet.d?.user?.username };
      this.ready = true;
      this.retry = 0;
      this.log("log", `companion connected as ${packet.d?.user?.username ?? "unknown"}`);
      const first = setTimeout(() => this.claim(), 1200);
      first.unref?.();
      if (this.refresh) clearInterval(this.refresh);
      this.refresh = setInterval(() => this.claim(), this.refreshMs);
      this.refresh.unref?.();
      for (const resolve of this.readyWaiters.splice(0)) resolve();
    }
  }
  handleClose(code) {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.refresh) clearInterval(this.refresh);
    this.ready = false;
    if (this.stopped) return;
    if (code === 4004) {
      this.stopped = true;
      this.log("error", "companion authentication failed (4004); check the bot token");
      return;
    }
    if (code === 4014 && this.intents !== 1) {
      this.intents = 1;
      this.log("warn", "presence intent is disabled; retrying with Guilds only");
    }
    const delay = Math.min(3e4, 1e3 * 2 ** this.retry++);
    this.log("warn", `companion closed (${code ?? "no code"}); reconnecting in ${delay}ms`);
    const timer = setTimeout(() => this.connect(), delay);
    timer.unref?.();
  }
  /** Sends the presence that carries `client_status: { vr: "online" }`. */
  claim() {
    if (!this.ready) return null;
    const activities = this.activity ? [
      {
        name: this.activity.name,
        type: this.activity.type ?? 3,
        ...this.activity.state ? { state: this.activity.state } : {}
      }
    ] : [];
    const payload = {
      op: 3,
      d: {
        status: this.status,
        since: 0,
        afk: false,
        activities,
        client_status: { vr: "online" }
      }
    };
    this.send(payload);
    return payload;
  }
  async stop() {
    this.stopped = true;
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.refresh) clearInterval(this.refresh);
    this.ready = false;
    try {
      this.socket?.close();
    } catch {
    }
  }
};
async function startVrCompanion(options) {
  const session = new VrGatewaySession(options);
  await session.start();
  return { client: session, stop: () => session.stop() };
}

// src/bot/presence.ts
function sendVrPresence(client, overrides = {}) {
  const shard = client?.ws?.shards?.first?.();
  if (!shard?.send) {
    throw new VrStatusError("The discord.js client is not connected yet.");
  }
  const presence = client.presence ?? {};
  const activities = (presence.activities ?? []).map((activity) => ({
    name: activity.name,
    type: activity.type,
    ...activity.state ? { state: activity.state } : {},
    ...activity.url ? { url: activity.url } : {}
  }));
  const payload = {
    op: 3,
    d: {
      status: presence.status ?? "online",
      since: 0,
      afk: false,
      activities,
      client_status: { vr: "online" },
      ...overrides
    }
  };
  shard.send(payload);
  return payload;
}
function keepVrPresence(client, { intervalMs = 2e4, logger = console } = {}) {
  const log = logger;
  const send = () => {
    try {
      sendVrPresence(client);
      if (log !== false) log.log?.("[vr] presence claimed");
    } catch (err) {
      if (log !== false) log.error?.(`[vr] claim failed: ${err.message}`);
    }
  };
  const timer = setInterval(send, intervalMs);
  timer.unref?.();
  const onResume = () => {
    setTimeout(send, 2e3);
  };
  client.on?.("shardResume", onResume);
  return () => {
    clearInterval(timer);
    client.off?.("shardResume", onResume);
  };
}

// src/bot/identity.ts
function withVrBotIdentity(clientOptions = {}) {
  const ws = clientOptions.ws ?? {};
  return {
    ...clientOptions,
    ws: {
      ...ws,
      identifyProperties: {
        ...VR_BOT_IDENTIFY,
        ...ws.identifyProperties ?? {}
      }
    }
  };
}

// src/bot/index.ts
async function attachVrBot(client, options = {}) {
  const {
    companion: useCompanion = true,
    token = client.token,
    intervalMs = 2e4,
    refreshMs = intervalMs,
    activity = null,
    status,
    WebSocket,
    logger = console
  } = options;
  const stops = [];
  if (!useCompanion) {
    stops.push(keepVrPresence(client, { intervalMs, logger }));
    return {
      stop() {
        for (const stop2 of stops) void stop2();
      }
    };
  }
  if (!token) {
    throw new Error("attachVrBot needs a token: pass `token` or start a logged-in discord.js client.");
  }
  const companion = await startVrCompanion({ token, refreshMs, activity, status, WebSocket, logger });
  stops.push(companion.stop);
  const stop = () => {
    client.off?.("invalidated", stop);
    for (const entry of stops) void entry();
  };
  client.on?.("invalidated", stop);
  return {
    companion: companion.client,
    stop
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  VR_BOT_IDENTIFY,
  VR_COMPANION_INTENTS,
  VrGatewaySession,
  VrStatusError,
  attachVrBot,
  keepVrPresence,
  sendVrPresence,
  startVrCompanion,
  withVrBotIdentity
});
//# sourceMappingURL=index.cjs.map