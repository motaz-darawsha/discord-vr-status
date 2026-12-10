import type { Logger } from '../client.js';
import { startVrCompanion, type CompanionActivity, type VrGatewaySession, type WebSocketCtor } from './companion.js';
import { keepVrPresence, sendVrPresence, type BotClientLike, type PresencePayload } from './presence.js';
import { VR_BOT_IDENTIFY, withVrBotIdentity, type ClientOptionsLike } from './identity.js';

export interface BotClientLikeWithToken extends BotClientLike {
  token?: string;
}

export interface AttachVrBotOptions {
  /** Start the silent companion session. Default `true`. */
  companion?: boolean;
  /** Token for the companion. Defaults to `client.token`. */
  token?: string;
  /** Presence refresh interval in main-session mode. Default 20000 ms. */
  intervalMs?: number;
  /** Companion refresh interval. Defaults to `intervalMs`. */
  refreshMs?: number;
  /** Optional activity; `null` keeps the presence text-free. */
  activity?: CompanionActivity | null;
  WebSocket?: WebSocketCtor;
  logger?: Logger | Console | false;
}

export interface AttachVrBotResult {
  companion?: VrGatewaySession;
  stop(): void;
}

/**
 * One-call setup. Call it after your bot is ready.
 *
 * ```ts
 * const client = new Client(withVrBotIdentity({ intents: [...] }));
 * client.once('clientReady', () => attachVrBot(client));
 * ```
 */
export async function attachVrBot(
  client: BotClientLikeWithToken,
  options: AttachVrBotOptions = {},
): Promise<AttachVrBotResult> {
  const {
    companion: useCompanion = true,
    token = client.token,
    intervalMs = 20_000,
    refreshMs = intervalMs,
    activity = null,
    WebSocket,
    logger = console,
  } = options;

  const stops: Array<() => void | Promise<void>> = [];

  if (!useCompanion) {
    stops.push(keepVrPresence(client, { intervalMs, logger }));
    return {
      stop() {
        for (const stop of stops) void stop();
      },
    };
  }

  if (!token) {
    throw new Error('attachVrBot needs a token: pass `token` or start a logged-in discord.js client.');
  }

  const companion = await startVrCompanion({ token, refreshMs, activity, WebSocket, logger });
  stops.push(companion.stop);

  return {
    companion: companion.client,
    stop() {
      for (const stop of stops) void stop();
    },
  };
}

export { VR_BOT_IDENTIFY, withVrBotIdentity, type ClientOptionsLike };
export { sendVrPresence, keepVrPresence, type BotClientLike, type PresencePayload };
export {
  VrGatewaySession,
  VR_COMPANION_INTENTS,
  startVrCompanion,
  type CompanionActivity,
  type CompanionOptions,
  type StartCompanionOptions,
  type VrCompanion,
  type WebSocketCtor,
  type WebSocketLike,
} from './companion.js';
