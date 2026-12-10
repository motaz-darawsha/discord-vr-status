import { REFRESH_SKEW_MS } from './constants.js';

export interface VrTokens {
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: string | null;
  scope: string | null;
  sessionToken: string | null;
}

type RawTokens = Record<string, unknown>;

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/**
 * Accepts both this package's camelCase format and the original Rust tool's
 * snake_case format, so an existing `auth.json` keeps working.
 */
export function normalizeTokens(raw: unknown): VrTokens | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as RawTokens;

  const accessToken = asString(source.accessToken ?? source.access_token);
  const refreshToken = asString(source.refreshToken ?? source.refresh_token);
  if (!accessToken && !refreshToken) return null;

  const expiresRaw = source.expiresAt ?? source.expires ?? null;
  let expiresAt: string | null = null;
  if (expiresRaw) {
    const date = expiresRaw instanceof Date ? expiresRaw : new Date(String(expiresRaw));
    if (!Number.isNaN(date.getTime())) expiresAt = date.toISOString();
  }

  return {
    accessToken,
    refreshToken,
    expiresAt,
    scope: asString(source.scope),
    sessionToken: asString(source.sessionToken ?? source.session_token),
  };
}

/** Writes the canonical shape plus the snake_case aliases. */
export function serializeTokens(tokens: VrTokens): Record<string, unknown> {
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
    session_token: tokens.sessionToken,
  };
}

export function isExpiring(
  tokens: VrTokens | null,
  skewMs: number = REFRESH_SKEW_MS,
  now: number = Date.now(),
): boolean {
  if (!tokens?.accessToken) return true;
  if (!tokens.expiresAt) return false;
  const expiresAt = new Date(tokens.expiresAt).getTime();
  if (Number.isNaN(expiresAt)) return true;
  return expiresAt - skewMs <= now;
}
