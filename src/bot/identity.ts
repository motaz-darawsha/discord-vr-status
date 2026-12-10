import { VR_BOT_IDENTIFY } from '../constants.js';

export interface ClientOptionsLike {
  intents?: readonly number[] | number;
  ws?: {
    identifyProperties?: Record<string, string>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** Merges the VR identify properties into discord.js `ClientOptions`. */
export function withVrBotIdentity<T extends ClientOptionsLike>(
  clientOptions: T = {} as T,
): T & { ws: { identifyProperties: Record<string, string>; [key: string]: unknown } } {
  const ws = clientOptions.ws ?? {};
  return {
    ...clientOptions,
    ws: {
      ...ws,
      identifyProperties: {
        ...VR_BOT_IDENTIFY,
        ...(ws.identifyProperties ?? {}),
      },
    },
  };
}

export { VR_BOT_IDENTIFY };
