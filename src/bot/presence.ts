import { VrStatusError } from '../errors.js';
import type { Logger } from '../client.js';

export interface PresencePayload {
  op: 3;
  d: Record<string, unknown>;
}

export interface BotClientLike {
  presence?: {
    status?: string | null;
    activities?: ReadonlyArray<{
      name: string;
      type: number;
      state?: string | null;
      url?: string | null;
    }>;
  } | null;
  ws?: {
    shards?: {
      first?(): { send(payload: unknown): void } | null;
    };
  };
  on?(event: string, listener: (...args: any[]) => void): unknown;
  off?(event: string, listener: (...args: any[]) => void): unknown;
}

/**
 * Sends an undocumented Gateway presence update (`op 3`) that asks Discord to
 * mark the current discord.js session as `vr`.
 */
export function sendVrPresence(
  client: BotClientLike,
  overrides: Record<string, unknown> = {},
): PresencePayload {
  const shard = client?.ws?.shards?.first?.();
  if (!shard?.send) {
    throw new VrStatusError('The discord.js client is not connected yet.');
  }

  const presence = client.presence ?? {};
  const activities = (presence.activities ?? []).map((activity) => ({
    name: activity.name,
    type: activity.type,
    ...(activity.state ? { state: activity.state } : {}),
    ...(activity.url ? { url: activity.url } : {}),
  }));

  const payload: PresencePayload = {
    op: 3,
    d: {
      status: presence.status ?? 'online',
      since: 0,
      afk: false,
      activities,
      client_status: { vr: 'online' },
      ...overrides,
    },
  };

  shard.send(payload);
  return payload;
}

export interface KeepPresenceOptions {
  intervalMs?: number;
  logger?: Logger | Console | false;
}

/** Re-sends the VR presence on an interval and after every Gateway resume. */
export function keepVrPresence(
  client: BotClientLike,
  { intervalMs = 20_000, logger = console }: KeepPresenceOptions = {},
): () => void {
  const log = logger as Console | false;

  const send = (): void => {
    try {
      sendVrPresence(client);
      if (log !== false) log.log?.('[vr] presence claimed');
    } catch (err) {
      if (log !== false) log.error?.(`[vr] claim failed: ${(err as Error).message}`);
    }
  };

  const timer = setInterval(send, intervalMs);
  timer.unref?.();

  const onResume = (): void => {
    setTimeout(send, 2_000);
  };
  client.on?.('shardResume', onResume);

  return () => {
    clearInterval(timer);
    client.off?.('shardResume', onResume);
  };
}
