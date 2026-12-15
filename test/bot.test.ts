import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';

import {
  attachVrBot,
  keepVrPresence,
  sendVrPresence,
  startVrCompanion,
  VR_BOT_IDENTIFY,
  VR_COMPANION_INTENTS,
  withVrBotIdentity,
  type PresencePayload,
} from '../src/bot/index.ts';

function fakeClient() {
  const sent: PresencePayload[] = [];
  const client = new EventEmitter() as EventEmitter & {
    token: string;
    presence: { status: string; activities: Array<{ name: string; type: number }> };
    ws: { shards: { first: () => { send: (payload: unknown) => void } } };
    sent: PresencePayload[];
  };
  client.token = 'token';
  client.presence = { status: 'online', activities: [{ name: 'VR', type: 3 }] };
  client.ws = { shards: { first: () => ({ send: (payload) => sent.push(payload as PresencePayload) }) } };
  client.sent = sent;
  return client;
}

describe('withVrBotIdentity', () => {
  it('merges defaults and keeps user values', () => {
    const options = withVrBotIdentity({ intents: [1], ws: { identifyProperties: { os: 'linux' } } });
    expect(options.intents).toEqual([1]);
    expect(options.ws.identifyProperties.os).toBe('linux');
    expect(options.ws.identifyProperties.browser).toBe(VR_BOT_IDENTIFY.browser);
    expect(options.ws.identifyProperties.device).toBe(VR_BOT_IDENTIFY.device);
  });
});

describe('sendVrPresence', () => {
  it('sends op 3 with client_status vr and the current activity', () => {
    const client = fakeClient();
    const payload = sendVrPresence(client);

    expect(payload.op).toBe(3);
    expect(payload.d.client_status).toEqual({ vr: 'online' });
    expect(payload.d.activities).toEqual([{ name: 'VR', type: 3 }]);
    expect(client.sent[0]).toBe(payload);
  });

  it('can send a text-free presence', () => {
    const client = fakeClient();
    const payload = sendVrPresence(client, { activities: [] });
    expect(payload.d.activities).toEqual([]);
  });

  it('refuses a disconnected client', () => {
    expect(() => sendVrPresence({})).toThrow(/not connected/);
  });
});

describe('keepVrPresence', () => {
  it('repeats and stops cleanly', async () => {
    const client = fakeClient();
    const stop = keepVrPresence(client, { intervalMs: 10, logger: false });
    await new Promise((resolve) => setTimeout(resolve, 35));
    expect(client.sent.length).toBeGreaterThanOrEqual(2);

    stop();
    const count = client.sent.length;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(client.sent.length).toBe(count);
  });
});

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  sent: Array<Record<string, any>> = [];
  handlers: Record<string, (event?: any) => void> = {};

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.emit('message', { data: JSON.stringify({ op: 10, d: { heartbeat_interval: 60_000 } }) });
      this.emit('message', {
        data: JSON.stringify({ op: 0, t: 'READY', s: 1, d: { user: { id: '2', username: 'Bot' } } }),
      });
    });
  }

  addEventListener(type: string, handler: (event?: any) => void): void {
    this.handlers[type] = handler;
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.handlers.close?.({ code: 1000 });
  }

  private emit(type: string, event?: any): void {
    this.handlers[type]?.(event);
  }
}

describe('startVrCompanion', () => {
  it('opens a raw session, identifies and claims vr', async () => {
    const companion = await startVrCompanion({
      token: 'secret',
      WebSocket: FakeWebSocket,
      refreshMs: 60_000,
      logger: false,
    });

    expect(companion.client.ready).toBe(true);
    expect(companion.client.user?.tag).toBe('Bot');

    const socket = FakeWebSocket.instances.at(-1)!;
    const identify = socket.sent.find((packet) => packet.op === 2);
    expect(identify?.d.intents).toBe(VR_COMPANION_INTENTS);
    expect(identify?.d.properties).toEqual(VR_BOT_IDENTIFY);

    await new Promise((resolve) => setTimeout(resolve, 1_400));
    const claim = socket.sent.find((packet) => packet.op === 3);
    expect(claim?.d.client_status).toEqual({ vr: 'online' });
    expect(claim?.d.activities).toEqual([]);

    await companion.stop();
    expect(companion.client.ready).toBe(false);
  });

  it('requires a token', async () => {
    await expect(startVrCompanion({ token: '', WebSocket: FakeWebSocket })).rejects.toThrow(/token/);
  });

  it('closes the socket when the handshake times out', async () => {
    class SilentSocket {
      static instances: SilentSocket[] = [];
      closed = false;
      handlers: Record<string, (event?: any) => void> = {};

      constructor(public url: string) {
        SilentSocket.instances.push(this);
      }

      addEventListener(type: string, handler: (event?: any) => void): void {
        this.handlers[type] = handler;
      }

      send(): void {}

      close(): void {
        this.closed = true;
        this.handlers.close?.({ code: 1000 });
      }
    }

    await expect(
      startVrCompanion({ token: 'x', WebSocket: SilentSocket, startTimeoutMs: 30, logger: false }),
    ).rejects.toThrow(/did not become ready/);

    expect(SilentSocket.instances).toHaveLength(1);
    expect(SilentSocket.instances[0]!.closed).toBe(true);
  });
});

describe('attachVrBot', () => {
  it('injects the presence on the main session when companion is disabled', async () => {
    const client = fakeClient();
    const handle = await attachVrBot(client, { companion: false, intervalMs: 10, logger: false });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(client.sent.length).toBeGreaterThanOrEqual(2);
    handle.stop();
  });

  it('needs a token to start the companion', async () => {
    const client = fakeClient();
    client.token = '';
    await expect(attachVrBot(client)).rejects.toThrow(/token/);
  });

  it('stops the companion when the client session is invalidated', async () => {
    const client = fakeClient();
    const handle = await attachVrBot(client, {
      WebSocket: FakeWebSocket,
      refreshMs: 60_000,
      logger: false,
    });

    expect(handle.companion?.ready).toBe(true);
    client.emit('invalidated');
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(handle.companion?.ready).toBe(false);
  });
});
