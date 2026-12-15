import { L as Logger } from '../client-DfU6qqw9.mjs';
export { z as VR_BOT_IDENTIFY, o as VrStatusError } from '../client-DfU6qqw9.mjs';
import 'node:events';

/** Guilds + GuildPresences. The presence intent is dropped automatically on 4014. */
declare const VR_COMPANION_INTENTS: number;
interface WebSocketLike {
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener?(type: string, handler: (event: any) => void): void;
    on?(type: string, handler: (...args: any[]) => void): void;
}
type WebSocketCtor = new (url: string) => WebSocketLike;
interface CompanionActivity {
    name: string;
    type?: number;
    state?: string;
}
type CompanionStatus = 'online' | 'idle' | 'dnd' | 'invisible';
interface CompanionOptions {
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
interface PresencePayload$1 {
    op: 3;
    d: Record<string, unknown>;
}
/** One silent Gateway session that claims `client_status.vr`. */
declare class VrGatewaySession {
    readonly token: string;
    user: {
        id?: string;
        tag?: string;
    } | null;
    ready: boolean;
    private WebSocket;
    private intents;
    private readonly properties;
    private readonly activity;
    private readonly status;
    private readonly startTimeoutMs;
    private readonly refreshMs;
    private readonly logger;
    private socket;
    private heartbeat;
    private refresh;
    private sequence;
    private retry;
    private stopped;
    private readyWaiters;
    constructor(options: CompanionOptions);
    private log;
    start(): Promise<this>;
    private connect;
    private send;
    private handleMessage;
    private handleClose;
    /** Sends the presence that carries `client_status: { vr: "online" }`. */
    claim(): PresencePayload$1 | null;
    stop(): Promise<void>;
}
interface StartCompanionOptions extends CompanionOptions {
}
interface VrCompanion {
    client: VrGatewaySession;
    stop(): Promise<void>;
}
/** Opens one extra, silent Gateway session that carries the VR client status. */
declare function startVrCompanion(options: StartCompanionOptions): Promise<VrCompanion>;

interface PresencePayload {
    op: 3;
    d: Record<string, unknown>;
}
interface BotClientLike {
    presence?: {
        status?: string | null;
        activities?: ReadonlyArray<{
            name: string;
            type: number;
            state?: string | null;
            url?: string | null;
        }>;
    } | null;
    ws?: {
        shards?: {
            first?(): {
                send(payload: unknown): void;
            } | null;
        };
    };
    on?(event: string, listener: (...args: any[]) => void): unknown;
    off?(event: string, listener: (...args: any[]) => void): unknown;
}
/**
 * Sends an undocumented Gateway presence update (`op 3`) that asks Discord to
 * mark the current discord.js session as `vr`.
 */
declare function sendVrPresence(client: BotClientLike, overrides?: Record<string, unknown>): PresencePayload;
interface KeepPresenceOptions {
    intervalMs?: number;
    logger?: Logger | Console | false;
}
/** Re-sends the VR presence on an interval and after every Gateway resume. */
declare function keepVrPresence(client: BotClientLike, { intervalMs, logger }?: KeepPresenceOptions): () => void;

interface ClientOptionsLike {
    intents?: readonly number[] | number;
    ws?: {
        identifyProperties?: Record<string, string>;
        [key: string]: unknown;
    };
    [key: string]: unknown;
}
/** Merges the VR identify properties into discord.js `ClientOptions`. */
declare function withVrBotIdentity<T extends ClientOptionsLike>(clientOptions?: T): T & {
    ws: {
        identifyProperties: Record<string, string>;
        [key: string]: unknown;
    };
};

interface BotClientLikeWithToken extends BotClientLike {
    token?: string;
}
interface AttachVrBotOptions {
    /** Start the silent companion session. Default `true`. */
    companion?: boolean;
    /** Token for the companion. Defaults to `client.token`. */
    token?: string;
    /** Presence refresh interval in main-session mode. Default 20000 ms. */
    intervalMs?: number;
    /** Companion refresh interval. Defaults to `intervalMs`. */
    refreshMs?: number;
    /** Optional activity; `null` keeps the presence text-free. */
    activity?: CompanionActivity | null;
    /** Presence status the companion reports. Default `online`. */
    status?: CompanionStatus;
    WebSocket?: WebSocketCtor;
    logger?: Logger | Console | false;
}
interface AttachVrBotResult {
    companion?: VrGatewaySession;
    stop(): void;
}
/**
 * One-call setup. Call it after your bot is ready.
 *
 * ```ts
 * const client = new Client(withVrBotIdentity({ intents: [...] }));
 * client.once('clientReady', () => attachVrBot(client));
 * ```
 */
declare function attachVrBot(client: BotClientLikeWithToken, options?: AttachVrBotOptions): Promise<AttachVrBotResult>;

export { type AttachVrBotOptions, type AttachVrBotResult, type BotClientLike, type BotClientLikeWithToken, type ClientOptionsLike, type CompanionActivity, type CompanionOptions, type CompanionStatus, type PresencePayload, type StartCompanionOptions, VR_COMPANION_INTENTS, type VrCompanion, VrGatewaySession, type WebSocketCtor, type WebSocketLike, attachVrBot, keepVrPresence, sendVrPresence, startVrCompanion, withVrBotIdentity };
