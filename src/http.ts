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
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    try {
      body = await response.text();
    } catch {
      body = null;
    }
  }

  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  const message =
    (record && typeof record.error_description === 'string' && record.error_description) ||
    (record && typeof record.message === 'string' && record.message) ||
    (typeof body === 'string' && body) ||
    `${response.status} ${response.statusText}`;

  return new VrStatusError(`Discord API error: ${message}`, {
    status: response.status,
    code: record ? ((record.code as string | number | undefined) ?? (record.error as string | undefined)) : null,
    body,
    url: response.url,
  });
}

async function postForm(
  fetchImpl: FetchLike,
  url: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {},
): Promise<TokenResponse> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        ...headers,
      },
      body: new URLSearchParams(fields).toString(),
    });
  } catch (err) {
    throw new VrStatusError(`Could not reach ${url}: ${(err as Error).message}`, { url, cause: err });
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
}

export async function exchangeCode({
  code,
  codeVerifier,
  fetchImpl = globalThis.fetch,
  clientId = META_APPLICATION_ID,
  redirectUri = META_REDIRECT_URL,
}: ExchangeCodeOptions): Promise<VrTokens> {
  if (!code) throw new VrStatusError('The redirect URL did not contain a `code` parameter.');
  if (!codeVerifier) throw new VrStatusError('A PKCE code verifier is required.');

  const json = await postForm(fetchImpl, DISCORD_TOKEN_URL, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier,
  });

  return tokensFromResponse(json);
}

export interface RefreshTokensOptions {
  refreshToken: string | null;
  fetchImpl?: FetchLike;
  clientId?: string;
  previous?: Partial<VrTokens>;
}

export async function refreshTokens({
  refreshToken,
  fetchImpl = globalThis.fetch,
  clientId = META_APPLICATION_ID,
  previous = {},
}: RefreshTokensOptions): Promise<VrTokens> {
  if (!refreshToken) throw new VrStatusError('No refresh token available.');

  const json = await postForm(fetchImpl, DISCORD_TOKEN_URL, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
  });

  return tokensFromResponse(json, { ...previous, refreshToken });
}
