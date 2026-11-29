import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer, type RoomServer } from '../src/server/server';
import { createClientHub, PING_MESSAGE } from '../src/server/ws-clients';
import { hooks } from './fixtures/hooks';

const waitFor = async (ok: () => boolean, ms = 3_000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error('condition not reached');
    await new Promise((r) => setTimeout(r, 10));
  }
};

let server: RoomServer | null = null;
const sockets: WebSocket[] = [];
afterEach(async () => {
  for (const s of sockets.splice(0)) s.terminate();
  await server?.close();
  server = null;
});

/** A tool-style client (no Origin) collecting every message it gets. */
function client(port: number, opts: WebSocket.ClientOptions = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, opts);
  sockets.push(ws);
  const got: Array<{ type: string; state?: { agents: Record<string, unknown> } }> = [];
  ws.on('message', (d) => got.push(JSON.parse(String(d))));
  return { ws, got };
}

const post = (port: number, body: unknown) =>
  fetch(`http://127.0.0.1:${port}/event`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('websocket clients over time', () => {
  it('pings every client, so a page can tell a quiet office from a dead line', async () => {
    server = await startServer({ port: 0, heartbeatMs: 40 });
    const { got } = client(server.port);
    await waitFor(() => got.filter((m) => m.type === 'ping').length >= 2);
    expect(PING_MESSAGE).toBe('{"type":"ping"}');
  });

  it('drops a client that stops answering pings', async () => {
    server = await startServer({ port: 0, heartbeatMs: 40 });
    // autoPong off: this client never answers, like a laptop that went to sleep.
    const { ws } = client(server.port, { autoPong: false });
    let closed = false;
    ws.on('close', () => (closed = true));
    await waitFor(() => closed);
  });

  it('keeps a client that answers', async () => {
    server = await startServer({ port: 0, heartbeatMs: 30 });
    const { ws } = client(server.port);
    await new Promise((r) => setTimeout(r, 200));
    expect(ws.readyState).toBe(WebSocket.OPEN);
  });

  it('a reconnecting client gets the whole room again in its hello', async () => {
    server = await startServer({ port: 0 });
    const first = client(server.port);
    await waitFor(() => first.got.some((m) => m.type === 'hello'));
    await post(server.port, { ...hooks.sessionStart, session_id: 's1' });
    first.ws.terminate();
    await post(server.port, { ...hooks.sessionStart, session_id: 's2' });
    const again = client(server.port);
    await waitFor(() => again.got.some((m) => m.type === 'hello'));
    const h = again.got.find((m) => m.type === 'hello');
    expect(Object.keys(h?.state?.agents ?? {}).sort()).toEqual(['s1', 's2']);
  });

  it('a client sending garbage frames does not take the server down', async () => {
    server = await startServer({ port: 0 });
    const bad = client(server.port);
    await waitFor(() => bad.ws.readyState === WebSocket.OPEN);
    // An invalid frame (reserved opcode) makes ws emit an error on the server side.
    (bad.ws as unknown as { _socket: { write(b: Buffer): void } })._socket.write(
      Buffer.from([0x83, 0x80, 0, 0, 0, 0]),
    );
    await waitFor(() => bad.ws.readyState === WebSocket.CLOSED);
    const ok = client(server.port);
    await waitFor(() => ok.got.some((m) => m.type === 'hello'));
  });
});

describe('client hub', () => {
  it('drops a client whose send queue is too long, instead of buffering forever', () => {
    const hub = createClientHub<'page'>({ heartbeatMs: 60_000, maxBufferedBytes: 10 });
    const sent: string[] = [];
    let terminated = 0;
    const fake = {
      OPEN: 1,
      readyState: 1,
      bufferedAmount: 0,
      send: (d: string) => void sent.push(d),
      terminate: () => void terminated++,
      ping: () => undefined,
      on: () => undefined,
    };
    hub.add(fake as unknown as WebSocket, 'page', () => undefined);
    hub.broadcast(() => 'one');
    fake.bufferedAmount = 11;
    hub.broadcast(() => 'two');
    expect(sent).toEqual(['one']);
    expect(terminated).toBe(1);
    expect(hub.size).toBe(1);
    hub.close();
  });
});
