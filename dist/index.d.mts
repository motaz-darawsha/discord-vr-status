import { V as VrStatusOptions, L as Logger, a as VrStatus, F as FetchLike, R as ResolvedActivity, A as Activity } from './client-DfU6qqw9.mjs';
export { C as CompleteLoginOptions, D as DEFAULT_ACTIVITY, b as DEFAULT_INTERVAL_MS, c as DEFAULT_SCOPES, d as DEFAULT_TIMEOUT_MS, e as FileTokenStore, f as LogLevel, g as LoginInfo, h as LoginOptions, i as LoginRequest, M as MAX_BACKOFF_MS, j as META_APPLICATION_ID, k as META_REDIRECT_URL, l as MIN_INTERVAL_MS, m as MemoryTokenStore, n as ReadyInfo, T as TokenStore, o as VrStatusError, p as VrStatusErrorOptions, q as VrStatusSnapshot, r as VrTokens, s as exchangeCode, t as isExpiring, u as isRevokedGrant, v as normalizeTokens, w as refreshTokens, x as serializeTokens, y as withTimeout } from './client-DfU6qqw9.mjs';
import 'node:events';

interface DiscordClientLike {
    once(event: string, listener: (...args: any[]) => void): unknown;
    on?(event: string, listener: (...args: any[]) => void): unknown;
    off?(event: string, listener: (...args: any[]) => void): unknown;
}
interface AttachOptions extends Omit<VrStatusOptions, 'logger'> {
    startOnReady?: boolean;
    login?: boolean;
    handleProcessSignals?: boolean;
    readyEvents?: string[];
    logger?: Logger | false;
}
/**
 * discord.js adapter: starts the VR session when the client is ready and stops
 * it when the client is destroyed or the process shuts down.
 *
 * Works with discord.js v14+ without importing it.
 */
declare function attachVrStatus(client: DiscordClientLike, options?: AttachOptions): VrStatus;

interface PkcePair {
    verifier: string;
    challenge: string;
}
interface AuthorizeUrlOptions {
    state: string;
    challenge: string;
    scopes?: readonly string[];
    clientId?: string;
    redirectUri?: string;
    prompt?: string;
}
interface RedirectResult {
    code: string | null;
    state: string | null;
}
/** Creates a PKCE verifier and its S256 challenge. */
declare function createPkce(): PkcePair;
declare function buildAuthorizeUrl({ state, challenge, scopes, clientId, redirectUri, prompt, }: AuthorizeUrlOptions): string;
/** Extracts `code` and `state` from a pasted redirect URL, or treats the input as a bare code. */
declare function parseRedirectUrl(input: unknown): RedirectResult;

declare function toApiActivity(activity?: Activity): {
    application_id: string;
    name: string;
    type: number;
    platform: string;
};
declare function createHeadlessSession(fetchImpl: FetchLike, accessToken: string, activity: ResolvedActivity, sessionToken?: string | null, timeoutMs?: number): Promise<string | null>;
declare function deleteHeadlessSession(fetchImpl: FetchLike, accessToken: string, sessionToken: string, timeoutMs?: number): Promise<void>;

export { Activity, type AttachOptions, type DiscordClientLike, FetchLike, Logger, type PkcePair, type RedirectResult, ResolvedActivity, VrStatus, VrStatusOptions, attachVrStatus, buildAuthorizeUrl, createHeadlessSession, createPkce, deleteHeadlessSession, parseRedirectUrl, toApiActivity };
