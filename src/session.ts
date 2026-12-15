import {
  DEFAULT_ACTIVITY,
  HEADLESS_SESSIONS_DELETE_URL,
  HEADLESS_SESSIONS_URL,
  META_APPLICATION_ID,
  type Activity,
  type ResolvedActivity,
} from './constants.js';
import { VrStatusError } from './errors.js';
import { parseErrorResponse, networkError, raceTimeout, requestTimeoutError, timeoutSignal, type FetchLike } from './http.js';

interface SessionResponse {
  token?: string;
}

interface RequestOptions {
  method?: string;
  accessToken: string;
  body?: unknown;
  timeoutMs?: number;
}

export function toApiActivity(activity: Activity = {}): {
  application_id: string;
  name: string;
  type: number;
  platform: string;
} {
  return {
    application_id: activity.applicationId ?? META_APPLICATION_ID,
    name: activity.name ?? DEFAULT_ACTIVITY.name,
    type: activity.type ?? DEFAULT_ACTIVITY.type,
    platform: activity.platform ?? DEFAULT_ACTIVITY.platform,
  };
}

async function requestJson(
  fetchImpl: FetchLike,
  url: string,
  { method = 'POST', accessToken, body, timeoutMs = 0 }: RequestOptions,
): Promise<unknown> {
  let response: Response;
  try {
    response = await raceTimeout(
      fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'discord-vr-status (node)',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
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
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function createHeadlessSession(
  fetchImpl: FetchLike,
  accessToken: string,
  activity: ResolvedActivity,
  sessionToken?: string | null,
  timeoutMs = 0,
): Promise<string | null> {
  const payload: Record<string, unknown> = { activities: [toApiActivity(activity)] };
  if (sessionToken) payload.token = sessionToken;

  const json = (await requestJson(fetchImpl, HEADLESS_SESSIONS_URL, {
    accessToken,
    body: payload,
    timeoutMs,
  })) as SessionResponse | null;

  return json?.token ?? sessionToken ?? null;
}

export async function deleteHeadlessSession(
  fetchImpl: FetchLike,
  accessToken: string,
  sessionToken: string,
  timeoutMs = 0,
): Promise<void> {
  await requestJson(fetchImpl, HEADLESS_SESSIONS_DELETE_URL, {
    accessToken,
    body: { token: sessionToken },
    timeoutMs,
  });
}
