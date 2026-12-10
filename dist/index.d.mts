import { V as VrStatusOptions, L as Logger, a as VrStatus, F as FetchLike, R as ResolvedActivity, A as Activity } from './client-DIx8AoT5.mjs';
export { C as CompleteLoginOptions, D as DEFAULT_ACTIVITY, b as DEFAULT_SCOPES, c as FileTokenStore, d as LogLevel, e as LoginInfo, f as LoginOptions, g as LoginRequest, M as META_APPLICATION_ID, h as META_REDIRECT_URL, i as MemoryTokenStore, j as ReadyInfo, T as TokenStore, k as VrStatusError, l as VrStatusErrorOptions, m as VrStatusSnapshot, n as VrTokens, o as exchangeCode, p as isExpiring, q as normalizeTokens, r as refreshTokens, s as serializeTokens, w as withTimeout } from './client-DIx8AoT5.mjs';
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
declare function createHeadlessSession(fetchImpl: FetchLike, accessToken: string, activity: ResolvedActivity, sessionToken?: string | null): Promise<string | null>;
declare function deleteHeadlessSession(fetchImpl: FetchLike, accessToken: string, sessionToken: string): Promise<void>;

export { Activity, type AttachOptions, type DiscordClientLike, FetchLike, Logger, type PkcePair, type RedirectResult, ResolvedActivity, VrStatus, VrStatusOptions, attachVrStatus, buildAuthorizeUrl, createHeadlessSession, createPkce, deleteHeadlessSession, parseRedirectUrl, toApiActivity };
