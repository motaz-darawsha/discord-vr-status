import { DISCORD_TOKEN_URL, META_APPLICATION_ID, META_REDIRECT_URL } from './constants.js';
import { VrStatusError } from './errors.js';
import type { VrTokens } from './tokens.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

/** Turns a failed response into a `VrStatusError` carrying status, code and body. */
export async function parseErrorResponse(response: Response): Promise<VrStatusError> {
  // Read the body once: `json()` consumes it and a later `text()` always throws.
  let text = '';
  try {
    text = await response.text();
  } catch {
    text = '';
  }

  let body: unknown = text || null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON: keep the raw text, it is what a proxy page looks like */
    }
  }

  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  const message =
    (record && typeof record.error_description === 'string' && record.error_description) ||
    (record && typeof record.message === 'string' && record.message) ||
    (typeof body === 'string' && body.slice(0, 500)) ||
    `${response.status} ${response.statusText}`;

  return new VrStatusError(`Discord API error: ${message}`, {
    status: response.status,
    code: record ? ((record.code as string | number | undefined) ?? (record.error as string | undefined)) : null,
    body,
    url: response.url,
  });
}

/** Abort signal for one request. `AbortSignal.timeout` exists on every supported Node. */
export function timeoutSignal(ms: number): AbortSignal | undefined {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return undefined;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

function isTimeout(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError';
}

/**
 * Rejects when the promise takes longer than `ms`, even if the fetch
 * implementation ignores its abort signal (a custom `fetch` often does).
 */
export function raceTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return promise;

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(onTimeout()), ms);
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

export function requestTimeoutError(url: string, ms: number): VrStatusError {
  return new VrStatusError(`Request to ${url} timed out after ${ms}ms.`, { url, code: 'TIMEOUT' });
}

export function networkError(url: string, err: unknown, timeoutMs: number): VrStatusError {
  return new VrStatusError(
    isTimeout(err)
      ? `Request to ${url} timed out after ${timeoutMs}ms.`
      : `Could not reach ${url}: ${(err as Error).message}`,
    { url, cause: err },
  );
}

async function postForm(
  fetchImpl: FetchLike,
  url: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {},
  timeoutMs = 0,
): Promise<TokenResponse> {
  let response: Response;
  try {
    response = await raceTimeout(
      fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          ...headers,
        },
        body: new URLSearchParams(fields).toString(),
        signal: timeoutSignal(timeoutMs),
      }),
      timeoutMs,
      () => requestTimeoutError(url, timeoutMs),
    );
  } catch (err) {
    if ((err as VrStatusError)?.code === 'TIMEOUT') throw err;
    throw networkError(url, err, timeoutMs);
  }

  if (!response.ok) throw await parseErrorResponse(response);
  return (await response.json()) as TokenResponse;
}

export function tokensFromResponse(json: TokenResponse, previous: Partial<VrTokens> = {}): VrTokens {
  const expiresIn = Number(json.expires_in);
  const expiresAt =
    Number.isFinite(expiresIn) && expiresIn > 0
      ? new Date(Date.now() + expiresIn * 1000).toISOString()
      : null;

  return {
    accessToken: json.access_token ?? null,
    refreshToken: json.refresh_token ?? previous.refreshToken ?? null,
    expiresAt,
    scope: json.scope ?? previous.scope ?? null,
    sessionToken: previous.sessionToken ?? null,
  };
}

export interface ExchangeCodeOptions {
  code: string;
  codeVerifier: string;
  fetchImpl?: FetchLike;
  clientId?: string;
  redirectUri?: string;
  timeoutMs?: number;
}

export async function exchangeCode({
  code,
  codeVerifier,
  fetchImpl = globalThis.fetch,
  clientId = META_APPLICATION_ID,
  redirectUri = META_REDIRECT_URL,
  timeoutMs = 0,
}: ExchangeCodeOptions): Promise<VrTokens> {
  if (!code) throw new VrStatusError('The redirect URL did not contain a `code` parameter.');
  if (!codeVerifier) throw new VrStatusError('A PKCE code verifier is required.');

  const json = await postForm(fetchImpl, DISCORD_TOKEN_URL, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier,
  }, {}, timeoutMs);

  return tokensFromResponse(json);
}

export interface RefreshTokensOptions {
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
export function isRevokedGrant(err: unknown): boolean {
  const error = err as { status?: number; code?: unknown } | null;
  if (!error) return false;
  return (
    error.code === 'invalid_grant' ||
    error.code === 'invalid_token' ||
    (error.status === 401 && error.code === null)
  );
}

export async function refreshTokens({
  refreshToken,
  fetchImpl = globalThis.fetch,
  clientId = META_APPLICATION_ID,
  previous = {},
  timeoutMs = 0,
}: RefreshTokensOptions): Promise<VrTokens> {
  if (!refreshToken) throw new VrStatusError('No refresh token available.', { code: 'invalid_grant' });

  const json = await postForm(fetchImpl, DISCORD_TOKEN_URL, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
  }, {}, timeoutMs);

  return tokensFromResponse(json, { ...previous, refreshToken });
}
