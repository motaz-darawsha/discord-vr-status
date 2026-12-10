import { createHash, randomBytes } from 'node:crypto';

import {
  DEFAULT_SCOPES,
  DISCORD_AUTHORIZE_URL,
  META_APPLICATION_ID,
  META_REDIRECT_URL,
} from './constants.js';
import { VrStatusError } from './errors.js';

export interface PkcePair {
  verifier: string;
  challenge: string;
}

export interface AuthorizeUrlOptions {
  state: string;
  challenge: string;
  scopes?: readonly string[];
  clientId?: string;
  redirectUri?: string;
  prompt?: string;
}

export interface RedirectResult {
  code: string | null;
  state: string | null;
}

/** Creates a PKCE verifier and its S256 challenge. */
export function createPkce(): PkcePair {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function buildAuthorizeUrl({
  state,
  challenge,
  scopes = DEFAULT_SCOPES,
  clientId = META_APPLICATION_ID,
  redirectUri = META_REDIRECT_URL,
  prompt,
}: AuthorizeUrlOptions): string {
  if (!state) throw new VrStatusError('A `state` value is required.');
  if (!challenge) throw new VrStatusError('A PKCE `challenge` is required.');

  const url = new URL(DISCORD_AUTHORIZE_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', scopes.join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (prompt) url.searchParams.set('prompt', prompt);
  return url.toString();
}

/** Extracts `code` and `state` from a pasted redirect URL, or treats the input as a bare code. */
export function parseRedirectUrl(input: unknown): RedirectResult {
  const value = String(input ?? '').trim();
  if (!value) throw new VrStatusError('Nothing was pasted.');

  try {
    const url = new URL(value);
    return { code: url.searchParams.get('code'), state: url.searchParams.get('state') };
  } catch {
    return { code: value, state: null };
  }
}
