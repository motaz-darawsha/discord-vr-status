import type { Logger, VrStatusOptions } from './client.js';
import { VrStatus } from './client.js';
import type { VrTokens } from './tokens.js';

export interface DiscordClientLike {
  once(event: string, listener: (...args: any[]) => void): unknown;
  on?(event: string, listener: (...args: any[]) => void): unknown;
  off?(event: string, listener: (...args: any[]) => void): unknown;
}

export interface AttachOptions extends Omit<VrStatusOptions, 'logger'> {
  startOnReady?: boolean;
  login?: boolean;
  handleProcessSignals?: boolean;
  readyEvents?: string[];
  logger?: Logger | false;
}

/**
 * discord.js adapter: starts the VR session when the client is ready and stops
 * it when the client is destroyed or the process shuts down.
 *
 * Works with discord.js v14+ without importing it.
 */
export function attachVrStatus(client: DiscordClientLike, options: AttachOptions = {}): VrStatus {
  const {
    startOnReady = true,
    login = false,
    handleProcessSignals = true,
    readyEvents = ['clientReady', 'ready'],
    logger,
    ...vrOptions
  } = options;

  const vr = new VrStatus({
    ...vrOptions,
    logger:
      logger === false
        ? null
        : (logger ??
          ((level, message) => {
            const write =
              level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
            write(`[discord-vr-status] ${message}`);
          })),
  });

  const start = (): void => {
    vr.start({ login }).catch((err: Error) => vr.emitError(err));
  };

  const listeners: Array<[string, () => void]> = [];
  if (startOnReady) {
    for (const event of readyEvents) {
      const handler = (): void => start();
      client.once(event, handler);
      listeners.push([event, handler]);
    }
  } else {
    start();
  }

  const cleanup = (): void => {
    for (const [event, handler] of listeners.splice(0)) client.off?.(event, handler);
  };

  vr.once('stopped', cleanup);

  if (handleProcessSignals && typeof process.once === 'function') {
    const onSignal = (): void => {
      void vr.stop().catch(() => undefined);
    };
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
    vr.once('stopped', () => {
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
    });
  }

  client.once('invalidated', () => {
    void vr.stop().catch(() => undefined);
  });

  return vr;
}

export type { VrTokens };
