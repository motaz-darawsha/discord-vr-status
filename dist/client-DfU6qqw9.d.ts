import { EventEmitter } from 'node:events';

/** Meta's public Discord application, whitelisted for `activities.write`. */
declare const META_APPLICATION_ID = "1417273808645259344";
/** Redirect URL whitelisted for Meta's app. The page itself errors by design. */
declare const META_REDIRECT_URL = "https://oculus.com/oauth_account_linking/login_redirect";
declare const DEFAULT_SCOPES: readonly ["identify", "activities.read", "activities.write"];
declare const DEFAULT_INTERVAL_MS = 60000;
/** Hard floor: a shorter tick hammers Discord and gets the account rate limited. */
declare const MIN_INTERVAL_MS = 10000;
declare const MAX_BACKOFF_MS: number;
/** Every Discord request is abandoned after this long, so a stalled socket cannot wedge the loop. */
declare const DEFAULT_TIMEOUT_MS = 15000;
interface Activity {
    name?: string;
    type?: number;
    applicationId?: string;
    platform?: string;
    state?: string;
    url?: string;
}
interface ResolvedActivity {
    name: string;
    type: number;
    applicationId: string;
    platform: string;
}
declare const DEFAULT_ACTIVITY: Readonly<ResolvedActivity>;
/** Identify properties used by the silent VR companion session. */
declare const VR_BOT_IDENTIFY: Readonly<{
    os: "android";
    browser: "Discord VR";
    device: "Discord VR";
}>;

interface VrStatusErrorOptions {
    status?: number;
    code?: string | number | null;
    body?: unknown;
    url?: string;
    cause?: unknown;
}
/** Error type for every failure raised by this package. */
declare class VrStatusError extends Error {
    readonly status?: number;
    readonly code?: string | number | null;
    readonly body?: unknown;
    readonly url?: string;
    constructor(message: string, options?: VrStatusErrorOptions);
}

interface VrTokens {
    accessToken: string | null;
    refreshToken: string | null;
    expiresAt: string | null;
    scope: string | null;
    sessionToken: string | null;
}
/**
 * Accepts both this package's camelCase format and the original Rust tool's
 * snake_case format, so an existing `auth.json` keeps working.
 */
declare function normalizeTokens(raw: unknown): VrTokens | null;
/** Writes the canonical shape plus the snake_case aliases. */
declare function serializeTokens(tokens: VrTokens): Record<string, unknown>;
declare function isExpiring(tokens: VrTokens | null, skewMs?: number, now?: number): boolean;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
interface ExchangeCodeOptions {
    code: string;
    codeVerifier: string;
    fetchImpl?: FetchLike;
    clientId?: string;
    redirectUri?: string;
    timeoutMs?: number;
}
declare function exchangeCode({ code, codeVerifier, fetchImpl, clientId, redirectUri, timeoutMs, }: ExchangeCodeOptions): Promise<VrTokens>;
interface RefreshTokensOptions {
    refreshToken: string | null;
    fetchImpl?: FetchLike;
    clientId?: string;
    previous?: Partial<VrTokens>;
    timeoutMs?: number;
}
/**
 * A rejected grant is permanent: retrying it never succeeds, so callers stop the
 * loop and ask for a new login instead of backing off forever.
 */
declare function isRevokedGrant(err: unknown): boolean;
declare function refreshTokens({ refreshToken, fetchImpl, clientId, previous, timeoutMs, }: RefreshTokensOptions): Promise<VrTokens>;

interface TokenStore {
    load(): Promise<VrTokens | null>;
    save(tokens: VrTokens): Promise<void>;
    clear(): Promise<void>;
}
/** JSON file store, created with mode `600` and written atomically. */
declare class FileTokenStore implements TokenStore {
    readonly filePath: string;
    constructor(filePath: string);
    load(): Promise<VrTokens | null>;
    save(tokens: VrTokens): Promise<void>;
    clear(): Promise<void>;
}
/** In-memory store, useful for tests and for bots that load tokens from env. */
declare class MemoryTokenStore implements TokenStore {
    private tokens;
    constructor(tokens?: unknown);
    load(): Promise<VrTokens | null>;
    save(tokens: VrTokens): Promise<void>;
    clear(): Promise<void>;
}

type LogLevel = 'info' | 'warn' | 'error';
type Logger = (level: LogLevel, message: string) => void;
interface VrStatusOptions {
    /** Token cache path. Defaults to `DISCORD_VR_AUTH_FILE`, `AUTH_FILE_PATH`, then `./auth.json`. */
    authFile?: string;
    tokenStore?: TokenStore | null;
    tokens?: VrTokens | null;
    activity?: Activity;
    /** Keep-alive interval. Clamped up to 10000: a shorter one gets the account rate limited. */
    intervalMs?: number;
    maxBackoffMs?: number;
    /** Per-request timeout, so a stalled socket cannot wedge the loop. `0` disables it. */
    requestTimeoutMs?: number;
    deleteSessionOnStop?: boolean;
    keepProcessAlive?: boolean;
    /** Refuse to start when another process already runs on the same token file. Default `true`. */
    lock?: boolean;
    fetch?: FetchLike;
    logger?: Logger | null;
    clientId?: string;
    redirectUri?: string;
    scopes?: readonly string[];
}
interface LoginRequest {
    url: string;
    state: string;
    verifier: string;
    createdAt: number;
}
interface LoginOptions {
    onAuthorizeUrl?: (url: string) => void | Promise<void>;
    readRedirectUrl?: () => string | Promise<string>;
    timeoutMs?: number;
}
interface CompleteLoginOptions {
    redirectUrl: string;
    verifier: string;
    state?: string | null;
}
interface VrStatusSnapshot {
    authenticated: boolean;
    running: boolean;
    sessionActive: boolean;
    expiresAt: string | null;
    expiresInMs: number | null;
    lastError: string | null;
    store: string;
    authFile: string | null;
}
interface ReadyInfo {
    sessionToken: string | null;
}
interface LoginInfo {
    expiresAt: string | null;
}
/** Headless-session client for a Discord user account. */
declare class VrStatus extends EventEmitter {
    readonly options: Required<Omit<VrStatusOptions, 'tokenStore' | 'logger' | 'tokens'>> & {
        tokenStore: TokenStore | null;
        logger: Logger | null;
        activity: ResolvedActivity;
    };
    store: TokenStore;
    tokens: VrTokens | null;
    sessionToken: string | null;
    running: boolean;
    private timer;
    private busy;
    private failures;
    private lastError;
    private sessionReady;
    private persistedSessionToken;
    private stopping;
    private readonly lock;
    constructor(options?: VrStatusOptions);
    private log;
    /** Emitting `error` without a listener would throw and kill the process. */
    emitError(error: Error): void;
    on(event: 'ready', listener: (info: ReadyInfo) => void): this;
    on(event: 'login' | 'refreshed', listener: (info: LoginInfo) => void): this;
    on(event: 'stopped', listener: () => void): this;
    on(event: 'error', listener: (error: VrStatusError) => void): this;
    once(event: 'ready', listener: (info: ReadyInfo) => void): this;
    once(event: 'login' | 'refreshed', listener: (info: LoginInfo) => void): this;
    once(event: 'stopped', listener: () => void): this;
    once(event: 'error', listener: (error: VrStatusError) => void): this;
    /**
     * Step 1 of a login that can be finished later (phone, headless server).
     * The verifier is sensitive: store it privately and delete it afterwards.
     */
    createLoginUrl(): Promise<LoginRequest>;
    /** Step 2: exchange the pasted redirect URL (or bare code) for tokens. */
    completeLogin({ redirectUrl, verifier, state }: CompleteLoginOptions): Promise<LoginInfo>;
    /** Interactive login in one call (needs a terminal). */
    login({ onAuthorizeUrl, readRedirectUrl, timeoutMs, }?: LoginOptions): Promise<LoginInfo>;
    /** Starts the keep-alive loop and creates the VR session immediately. */
    start({ login }?: {
        login?: boolean;
    }): Promise<this>;
    /** Stops the loop and, by default, deletes the headless session. */
    stop({ deleteSession }?: {
        deleteSession?: boolean;
    }): Promise<this>;
    /** Changes the activity; pushed on the next tick. */
    setActivity(activity: Activity): Promise<void>;
    status(): Promise<VrStatusSnapshot>;
    private validAccessToken;
    private createSession;
    private tick;
    private nextDelay;
    private schedule;
}
declare function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T>;

export { type Activity as A, type CompleteLoginOptions as C, DEFAULT_ACTIVITY as D, type FetchLike as F, type Logger as L, MAX_BACKOFF_MS as M, type ResolvedActivity as R, type TokenStore as T, type VrStatusOptions as V, VrStatus as a, DEFAULT_INTERVAL_MS as b, DEFAULT_SCOPES as c, DEFAULT_TIMEOUT_MS as d, FileTokenStore as e, type LogLevel as f, type LoginInfo as g, type LoginOptions as h, type LoginRequest as i, META_APPLICATION_ID as j, META_REDIRECT_URL as k, MIN_INTERVAL_MS as l, MemoryTokenStore as m, type ReadyInfo as n, VrStatusError as o, type VrStatusErrorOptions as p, type VrStatusSnapshot as q, type VrTokens as r, exchangeCode as s, isExpiring as t, isRevokedGrant as u, normalizeTokens as v, refreshTokens as w, serializeTokens as x, withTimeout as y, VR_BOT_IDENTIFY as z };
