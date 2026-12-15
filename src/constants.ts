/** Discord endpoints and defaults shared by both entry points. */

export const DISCORD_API = 'https://discord.com/api/v10';
export const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
export const DISCORD_TOKEN_URL = `${DISCORD_API}/oauth2/token`;
export const HEADLESS_SESSIONS_URL = `${DISCORD_API}/users/@me/headless-sessions`;
export const HEADLESS_SESSIONS_DELETE_URL = `${HEADLESS_SESSIONS_URL}/delete`;

/** Meta's public Discord application, whitelisted for `activities.write`. */
export const META_APPLICATION_ID = '1417273808645259344';

/** Redirect URL whitelisted for Meta's app. The page itself errors by design. */
export const META_REDIRECT_URL = 'https://oculus.com/oauth_account_linking/login_redirect';

export const DEFAULT_SCOPES = ['identify', 'activities.read', 'activities.write'] as const;

export const DEFAULT_INTERVAL_MS = 60_000;
/** Hard floor: a shorter tick hammers Discord and gets the account rate limited. */
export const MIN_INTERVAL_MS = 10_000;
export const MAX_BACKOFF_MS = 5 * 60_000;
export const REFRESH_SKEW_MS = 5 * 60_000;
/** Every Discord request is abandoned after this long, so a stalled socket cannot wedge the loop. */
export const DEFAULT_TIMEOUT_MS = 15_000;

export interface Activity {
  name?: string;
  type?: number;
  applicationId?: string;
  platform?: string;
  state?: string;
  url?: string;
}

export interface ResolvedActivity {
  name: string;
  type: number;
  applicationId: string;
  platform: string;
}

export const DEFAULT_ACTIVITY: Readonly<ResolvedActivity> = Object.freeze({
  name: '~~',
  type: 6,
  applicationId: META_APPLICATION_ID,
  platform: 'meta_quest',
});

/** Identify properties used by the silent VR companion session. */
export const VR_BOT_IDENTIFY = Object.freeze({
  os: 'android',
  browser: 'Discord VR',
  device: 'Discord VR',
});
