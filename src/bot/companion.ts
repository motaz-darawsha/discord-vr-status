import type { Logger } from '../client.js';
import { VR_BOT_IDENTIFY } from '../constants.js';
import { VrStatusError } from '../errors.js';

const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';

/** Guilds + GuildPresences. The presence intent is dropped automatically on 4014. */
export const VR_COMPANION_INTENTS = 1 | 32768;

export interface WebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener?(type: string, handler: (event: any) => void): void;
  on?(type: string, handler: (...args: any[]) => void): void;
}

export type WebSocketCtor = new (url: string) => WebSocketLike;

export interface CompanionActivity {
  name: string;
  type?: number;
  state?: string;
}

export type CompanionStatus = 'online' | 'idle' | 'dnd' | 'invisible';

export interface CompanionOptions {
  token: string;
  refreshMs?: number;
  activity?: CompanionActivity | null;
  /** Presence status the companion session reports. Default `online`. */
  status?: CompanionStatus;
  /** How long to wait for the gateway `READY` event. Default 20000 ms. */
  startTimeoutMs?: number;
  WebSocket?: WebSocketCtor;
  intents?: number;
  properties?: Record<string, string>;
  logger?: Logger | Console | false;
}

export interface PresencePayload {
  op: 3;
  d: Record<string, unknown>;
}

async function resolveWebSocket(WebSocket?: WebSocketCtor): Promise<WebSocketCtor> {
  if (WebSocket) return WebSocket;
  if (typeof globalThis.WebSocket === 'function') {
    return globalThis.WebSocket as unknown as WebSocketCtor;
  }

  try {
    const mod = (await import('ws')) as unknown as {
      WebSocket?: WebSocketCtor;
      default?: WebSocketCtor;
    } & WebSocketCtor;
    const ctor = mod.WebSocket ?? mod.default ?? mod;
    if (typeof ctor === 'function') return ctor;
  } catch (err) {
    throw new VrStatusError(
      'No WebSocket implementation. Use Node.js 22+ or install the optional `ws` package.',
      { cause: err },
    );
  }

  throw new VrStatusError(
    'No WebSocket implementation. Use Node.js 22+ or install the optional `ws` package.',
  );
}

function attachSocketHandlers(
  socket: WebSocketLike,
  handlers: {
    message?: (raw: string) => void;
    close?: (code?: number, reason?: string) => void;
    error?: () => void;
  },
): void {
  const readData = (data: unknown): string =>
    typeof data === 'string' ? data : String((data as { toString(): string })?.toString?.() ?? data);

  if (typeof socket.addEventListener === 'function') {
    socket.addEventListener('message', (event: { data: unknown }) => handlers.message?.(readData(event.data)));
    socket.addEventListener('close', (event: { code?: number; reason?: string }) =>
      handlers.close?.(event.code, event.reason),
    );
    socket.addEventListener('error', () => handlers.error?.());
    return;
  }

  socket.on?.('message', (data: unknown) => handlers.message?.(readData(data)));
  socket.on?.('close', (code?: number, reason?: unknown) =>
    handlers.close?.(code, reason === undefined ? undefined : String(reason)),
  );
  socket.on?.('error', () => handlers.error?.());
}

interface GatewayPacket {
  op: number;
  t?: string;
  s?: number;
  d?: any;
}

/** One silent Gateway session that claims `client_status.vr`. */
export class VrGatewaySession {
  readonly token: string;
  user: { id?: string; tag?: string } | null = null;
  ready = false;

  private WebSocket: WebSocketCtor | undefined;
  private intents: number;
  private readonly properties: Record<string, string>;
  private readonly activity: CompanionActivity | null;
  private readonly status: CompanionStatus;
  private readonly startTimeoutMs: number;
  private readonly refreshMs: number;
  private readonly logger: Logger | Console | false;

  private socket: WebSocketLike | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private refresh: NodeJS.Timeout | null = null;
  private sequence: number | null = null;
  private retry = 0;
  private stopped = false;
  private readyWaiters: Array<() => void> = [];

  constructor(options: CompanionOptions) {
    if (!options.token) throw new VrStatusError('A bot token is required for the companion session.');

    this.token = options.token;
    this.WebSocket = options.WebSocket;
    this.intents = options.intents ?? VR_COMPANION_INTENTS;
    this.properties = options.properties ?? { ...VR_BOT_IDENTIFY };
    this.activity = options.activity ?? null;
    this.status = options.status ?? 'online';
    this.startTimeoutMs = options.startTimeoutMs ?? 20_000;
    this.refreshMs = options.refreshMs ?? 20_000;
    this.logger = options.logger ?? console;
  }

  private log(level: 'log' | 'warn' | 'error', message: string): void {
    if (this.logger !== false) {
      (this.logger as Console)[level]?.(`[vr] ${message}`);
    }
  }

  async start(): Promise<this> {
    this.WebSocket ??= await resolveWebSocket(this.WebSocket);
    this.connect();

    await new Promise<void>((resolve) => {
      if (this.ready) return resolve();
      this.readyWaiters.push(resolve);
      const timer = setTimeout(resolve, this.startTimeoutMs);
      timer.unref?.();
    });

    if (!this.ready) {
      // Closing first matters: otherwise the socket reconnects in the background
      // forever and the whole process never exits.
      await this.stop();
      throw new VrStatusError('The companion session did not become ready in time.');
    }
    return this;
  }

  private connect(): void {
    if (this.stopped || !this.WebSocket) return;

    const socket = new this.WebSocket(GATEWAY_URL);
    this.socket = socket;

    attachSocketHandlers(socket, {
      message: (raw) => this.handleMessage(raw),
      close: (code) => this.handleClose(code),
      error: () => undefined,
    });
  }

  private send(payload: unknown): void {
    try {
      this.socket?.send(JSON.stringify(payload));
    } catch {
      /* closed socket: the reconnect path handles it */
    }
  }

  private handleMessage(raw: string): void {
    let packet: GatewayPacket;
    try {
      packet = JSON.parse(raw) as GatewayPacket;
    } catch {
      return;
    }

    if (packet.s !== undefined) this.sequence = packet.s;

    if (packet.op === 10) {
      const interval = Number(packet.d?.heartbeat_interval) || 41_250;
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => this.send({ op: 1, d: this.sequence }), interval);
      this.heartbeat.unref?.();

      this.send({
        op: 2,
        d: { token: this.token, intents: this.intents, properties: this.properties },
      });
      return;
    }

    if (packet.op === 1) {
      this.send({ op: 1, d: this.sequence });
      return;
    }

    if (packet.t === 'READY') {
      this.user = { id: packet.d?.user?.id, tag: packet.d?.user?.username };
      this.ready = true;
      this.retry = 0;
      this.log('log', `companion connected as ${packet.d?.user?.username ?? 'unknown'}`);

      const first = setTimeout(() => this.claim(), 1_200);
      first.unref?.();

      if (this.refresh) clearInterval(this.refresh);
      this.refresh = setInterval(() => this.claim(), this.refreshMs);
      this.refresh.unref?.();

      for (const resolve of this.readyWaiters.splice(0)) resolve();
    }
  }

  private handleClose(code?: number): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.refresh) clearInterval(this.refresh);
    this.ready = false;

    if (this.stopped) return;

    // Bad token: the gateway will reject every retry, so stop instead of looping.
    if (code === 4004) {
      this.stopped = true;
      this.log('error', 'companion authentication failed (4004); check the bot token');
      return;
    }

    if (code === 4014 && this.intents !== 1) {
      this.intents = 1;
      this.log('warn', 'presence intent is disabled; retrying with Guilds only');
    }

    const delay = Math.min(30_000, 1_000 * 2 ** this.retry++);
    this.log('warn', `companion closed (${code ?? 'no code'}); reconnecting in ${delay}ms`);
    const timer = setTimeout(() => this.connect(), delay);
    timer.unref?.();
  }

  /** Sends the presence that carries `client_status: { vr: "online" }`. */
  claim(): PresencePayload | null {
    if (!this.ready) return null;

    const activities = this.activity
      ? [
          {
            name: this.activity.name,
            type: this.activity.type ?? 3,
            ...(this.activity.state ? { state: this.activity.state } : {}),
          },
        ]
      : [];

    const payload: PresencePayload = {
      op: 3,
      d: {
        status: this.status,
        since: 0,
        afk: false,
        activities,
        client_status: { vr: 'online' },
      },
    };

    this.send(payload);
    return payload;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.refresh) clearInterval(this.refresh);
    this.ready = false;
    try {
      this.socket?.close();
    } catch {
      /* already closed */
    }
  }
}

export interface StartCompanionOptions extends CompanionOptions {}

export interface VrCompanion {
  client: VrGatewaySession;
  stop(): Promise<void>;
}

/** Opens one extra, silent Gateway session that carries the VR client status. */
export async function startVrCompanion(options: StartCompanionOptions): Promise<VrCompanion> {
  const session = new VrGatewaySession(options);
  await session.start();
  return { client: session, stop: () => session.stop() };
}
