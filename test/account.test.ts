import { describe, expect, it, vi } from 'vitest';

import { parseErrorResponse } from '../src/http.ts';
import {
  buildAuthorizeUrl,
  createPkce,
  FileTokenStore,
  isExpiring,
  MemoryTokenStore,
  normalizeTokens,
  parseRedirectUrl,
  serializeTokens,
  toApiActivity,
  VrStatus,
  VrStatusError,
} from '../src/index.ts';

const now = Date.now();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockFetch(handler: (call: { url: string; method: string; body: unknown }) => Response) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const fetchImpl = async (input: string, init?: RequestInit): Promise<Response> => {
    const call = {
      url: input,
      method: init?.method ?? 'GET',
      body:
        init?.body && typeof init.body === 'string' && init.body.trimStart().startsWith('{')
          ? JSON.parse(init.body)
          : init?.body === undefined
            ? undefined
            : String(init.body),
    };
    calls.push(call);
    return handler(call);
  };
  return { calls, fetchImpl };
}

describe('tokens', () => {
  it('normalizes both camelCase and snake_case files', () => {
    expect(
      normalizeTokens({
        accessToken: 'a',
        refreshToken: 'r',
        expiresAt: '2030-01-01T00:00:00.000Z',
        sessionToken: 's',
      }),
    ).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', scope: null, sessionToken: 's' });

    const legacy = normalizeTokens({
      access_token: 'a',
      refresh_token: 'r',
      expires: '2030-01-01T00:00:00Z',
      session_token: 's',
    });
    expect(legacy?.accessToken).toBe('a');
    expect(legacy?.refreshToken).toBe('r');
    expect(legacy?.sessionToken).toBe('s');
    expect(new Date(legacy!.expiresAt!).getUTCFullYear()).toBe(2030);
  });

  it('returns null for empty input', () => {
    expect(normalizeTokens(null)).toBeNull();
    expect(normalizeTokens({})).toBeNull();
    expect(normalizeTokens({ access_token: null })).toBeNull();
  });

  it('serializes with snake_case aliases', () => {
    const serialized = serializeTokens({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: '2030-01-01T00:00:00.000Z',
      scope: 'identify',
      sessionToken: 's',
    });
    expect(serialized).toMatchObject({ access_token: 'a', refresh_token: 'r', session_token: 's' });
  });

  it('detects expiring tokens with a skew', () => {
    expect(isExpiring(null)).toBe(true);
    expect(isExpiring({ accessToken: 'a', refreshToken: null, expiresAt: null, scope: null, sessionToken: null })).toBe(false);
    expect(
      isExpiring(
        { accessToken: 'a', refreshToken: null, expiresAt: new Date(now + 60_000).toISOString(), scope: null, sessionToken: null },
        5 * 60_000,
        now,
      ),
    ).toBe(true);
    expect(
      isExpiring(
        { accessToken: 'a', refreshToken: null, expiresAt: new Date(now + 3_600_000).toISOString(), scope: null, sessionToken: null },
        5 * 60_000,
        now,
      ),
    ).toBe(false);
  });
});

describe('pkce', () => {
  it('builds an S256 pair', () => {
    const pair = createPkce();
    expect(pair.verifier.length).toBeGreaterThan(20);
    expect(pair.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('builds the authorize URL with every required parameter', () => {
    const url = new URL(
      buildAuthorizeUrl({ state: 'state', challenge: 'challenge', prompt: 'consent' }),
    );
    expect(url.origin + url.pathname).toBe('https://discord.com/oauth2/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('identify activities.read activities.write');
    expect(url.searchParams.get('prompt')).toBe('consent');
  });

  it('parses a redirect URL or a bare code', () => {
    expect(parseRedirectUrl('https://oculus.com/x?code=abc&state=xyz')).toEqual({ code: 'abc', state: 'xyz' });
    expect(parseRedirectUrl('abc123')).toEqual({ code: 'abc123', state: null });
    expect(() => parseRedirectUrl('   ')).toThrow(VrStatusError);
  });
});

describe('session payload', () => {
  it('maps an activity to the API shape', () => {
    expect(toApiActivity({ name: 'x', type: 3 })).toEqual({
      application_id: '1417273808645259344',
      name: 'x',
      type: 3,
      platform: 'meta_quest',
    });
  });
});

describe('VrStatus', () => {
  it('creates a session, persists its token and deletes it on stop', async () => {
    const store = new MemoryTokenStore({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: new Date(now + 86_400_000).toISOString(),
    });

    const { calls, fetchImpl } = mockFetch((call) => {
      if (call.url.endsWith('/headless-sessions')) return json({ token: 'session-1' });
      if (call.url.endsWith('/delete')) return new Response(null, { status: 204 });
      throw new Error(`unexpected ${call.url}`);
    });

    const vr = new VrStatus({ tokenStore: store, fetch: fetchImpl, logger: null });
    await vr.start({ login: false });

    expect((await vr.status()).sessionActive).toBe(true);
    expect((await store.load())?.sessionToken).toBe('session-1');

    await vr.stop();
    expect(calls.some((call) => call.url.endsWith('/delete'))).toBe(true);
    expect((await store.load())?.sessionToken).toBeNull();
  });

  it('refreshes an expired access token before creating the session', async () => {
    const store = new MemoryTokenStore({
      accessToken: 'old',
      refreshToken: 'r',
      expiresAt: new Date(now - 60_000).toISOString(),
    });

    const { calls, fetchImpl } = mockFetch((call) => {
      if (call.url.endsWith('/oauth2/token')) {
        return json({ access_token: 'new', refresh_token: 'r2', expires_in: 3600 });
      }
      if (call.url.endsWith('/headless-sessions')) return json({ token: 'session' });
      throw new Error(`unexpected ${call.url}`);
    });

    const vr = new VrStatus({ tokenStore: store, fetch: fetchImpl, logger: null });
    await vr.start({ login: false });

    const authorize = calls.find((call) => call.url.endsWith('/headless-sessions'));
    expect((authorize?.body as { activities: unknown[] }).activities).toHaveLength(1);
    expect(calls.some((call) => call.url.endsWith('/oauth2/token'))).toBe(true);
    expect((await store.load())?.accessToken).toBe('new');
  });

  it('retries once with a fresh token after a 401', async () => {
    const store = new MemoryTokenStore({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: new Date(now + 86_400_000).toISOString(),
    });

    let attempts = 0;
    const { calls, fetchImpl } = mockFetch((call) => {
      if (call.url.endsWith('/oauth2/token')) {
        return json({ access_token: 'fresh', refresh_token: 'r', expires_in: 3600 });
      }
      if (call.url.endsWith('/headless-sessions')) {
        attempts += 1;
        return attempts === 1 ? json({ message: '401: Unauthorized' }, 401) : json({ token: 'session' });
      }
      throw new Error(`unexpected ${call.url}`);
    });

    const vr = new VrStatus({ tokenStore: store, fetch: fetchImpl, logger: null });
    await vr.start({ login: false });

    expect(attempts).toBe(2);
    expect(calls.some((call) => call.url.endsWith('/oauth2/token'))).toBe(true);
    expect((await vr.status()).sessionActive).toBe(true);
  });

  it('reports a useful snapshot', async () => {
    const store = new MemoryTokenStore({ accessToken: 'a', refreshToken: 'r' });
    const vr = new VrStatus({ tokenStore: store, logger: null });
    const snapshot = await vr.status();
    expect(snapshot.authenticated).toBe(true);
    expect(snapshot.running).toBe(false);
    expect(snapshot.store).toBe('MemoryTokenStore');
    expect(snapshot.authFile).toBeNull();
  });
});

describe('hardening', () => {
  it('deletes a stored session even when only `status()` ran first (logout path)', async () => {
    const store = new MemoryTokenStore({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: new Date(now + 86_400_000).toISOString(),
      sessionToken: 'stored-session',
    });

    const deleted: unknown[] = [];
    const { calls, fetchImpl } = mockFetch((call) => {
      if (call.url.endsWith('/delete')) {
        deleted.push(call.body);
        return new Response(null, { status: 204 });
      }
      throw new Error(`unexpected ${call.url}`);
    });

    const vr = new VrStatus({ tokenStore: store, fetch: fetchImpl, logger: null });
    await vr.status();
    await vr.stop();

    expect(calls.some((call) => call.url.endsWith('/delete'))).toBe(true);
    expect(deleted[0]).toEqual({ token: 'stored-session' });
    expect((await store.load())?.sessionToken).toBeNull();
  });

  it('clamps a too-small interval up to 10 seconds', async () => {
    const store = new MemoryTokenStore({ accessToken: 'a', refreshToken: 'r' });
    let sessions = 0;
    const { fetchImpl } = mockFetch((call) => {
      if (call.url.endsWith('/headless-sessions')) {
        sessions += 1;
        return json({ token: 's' });
      }
      throw new Error(`unexpected ${call.url}`);
    });

    vi.useFakeTimers();
    try {
      const vr = new VrStatus({ tokenStore: store, fetch: fetchImpl, intervalMs: 0, logger: null });
      await vr.start({ login: false });
      expect(sessions).toBe(1);

      await vi.advanceTimersByTimeAsync(9_999);
      expect(sessions).toBe(1);

      await vi.advanceTimersByTimeAsync(1);
      expect(sessions).toBe(2);

      await vr.stop({ deleteSession: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it('abandons a request that never settles', async () => {
    const store = new MemoryTokenStore({ accessToken: 'a', refreshToken: 'r' });
    const fetchImpl = (): Promise<Response> => new Promise(() => {});

    const vr = new VrStatus({ tokenStore: store, fetch: fetchImpl, requestTimeoutMs: 40, logger: null });
    await vr.start({ login: false });

    const snapshot = await vr.status();
    expect(snapshot.lastError).toMatch(/timed out after 40ms/);

    await vr.stop({ deleteSession: false });
  });

  it('stops retrying when the refresh token was revoked', async () => {
    const store = new MemoryTokenStore({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: new Date(now - 60_000).toISOString(),
    });
    const { fetchImpl } = mockFetch(() => json({ error: 'invalid_grant' }, 400));

    const vr = new VrStatus({ tokenStore: store, fetch: fetchImpl, logger: null });
    await expect(vr.start({ login: false })).rejects.toThrow(/revoked/);
    expect((await vr.status()).running).toBe(false);
  });

  it('refuses a second instance on the same token file', async () => {
    const { mkdtemp, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'vr-lock-'));

    try {
      const path = join(dir, 'auth.json');
      await new FileTokenStore(path).save({
        accessToken: 'a',
        refreshToken: 'r',
        expiresAt: new Date(now + 86_400_000).toISOString(),
        scope: null,
        sessionToken: null,
      });

      let deletes = 0;
      const { fetchImpl } = mockFetch((call) => {
        if (call.url.endsWith('/headless-sessions')) return json({ token: 's' });
        if (call.url.endsWith('/delete')) {
          deletes += 1;
          return new Response(null, { status: 204 });
        }
        throw new Error(`unexpected ${call.url}`);
      });

      const first = new VrStatus({ authFile: path, fetch: fetchImpl, logger: null });
      await first.start({ login: false });

      const second = new VrStatus({ authFile: path, fetch: fetchImpl, logger: null });
      await expect(second.start({ login: false })).rejects.toThrow(/Another instance/);

      // The non-owner must not delete the session the owner is still using.
      await second.stop();
      expect(deletes).toBe(0);

      await first.stop();
      expect(deletes).toBe(1);

      const third = new VrStatus({ authFile: path, fetch: fetchImpl, logger: null });
      await third.start({ login: false });
      await third.stop();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('keeps a non-JSON error body for diagnosis', async () => {
    const err = await parseErrorResponse(
      new Response('<html>502 Bad Gateway</html>', { status: 502, statusText: 'Bad Gateway' }),
    );
    expect(err.status).toBe(502);
    expect(err.message).toContain('502 Bad Gateway');
    expect(err.body).toBe('<html>502 Bad Gateway</html>');
  });
});

describe('FileTokenStore', () => {
  it('round-trips and clears a token file', async () => {
    const { mkdtemp, rm } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'vr-tokens-'));

    try {
      const store = new FileTokenStore(join(dir, 'auth.json'));
      await store.save({ accessToken: 'a', refreshToken: 'r', expiresAt: null, scope: null, sessionToken: null });
      expect((await store.load())?.accessToken).toBe('a');
      await store.clear();
      expect(await store.load()).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
