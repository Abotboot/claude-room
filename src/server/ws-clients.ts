/**
 * The open websockets and what keeps them healthy over days:
 * - a heartbeat: every beat each client gets a tiny {type:'ping'} (so a page can tell a silently
 *   dead connection, e.g. after the laptop slept, from a quiet office) and a protocol ping; a
 *   client that did not answer the previous protocol ping is gone and is dropped;
 * - a cap on what may queue up for one client: a frozen or stuck tab that stops reading is
 *   dropped instead of growing the server's memory. It reconnects and gets a fresh hello.
 */
import type { WebSocket } from 'ws';

export const HEARTBEAT_MS = 25_000;
/** More than this many bytes waiting for one client means it stopped reading. */
export const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;
export const PING_MESSAGE = JSON.stringify({ type: 'ping' });

export interface ClientHub<F extends string> {
  add(ws: WebSocket, feed: F, onClose: () => void): void;
  /** Sends one message to every open client, encoded once per feed. */
  broadcast(encode: (feed: F) => string): void;
  readonly size: number;
  close(): void;
}

export function createClientHub<F extends string>(
  opts: { heartbeatMs?: number; maxBufferedBytes?: number } = {},
): ClientHub<F> {
  const maxBuffered = opts.maxBufferedBytes ?? MAX_BUFFERED_BYTES;
  const clients = new Map<WebSocket, F>();
  const answered = new WeakMap<WebSocket, boolean>();

  /** Sends, or drops a client whose queue is already too long. */
  const deliver = (ws: WebSocket, data: string) => {
    if (ws.readyState !== ws.OPEN) return;
    if (ws.bufferedAmount > maxBuffered) return void ws.terminate();
    ws.send(data);
  };

  const beat = () => {
    for (const ws of clients.keys()) {
      if (answered.get(ws) === false) {
        ws.terminate();
        continue;
      }
      answered.set(ws, false);
      try {
        ws.ping();
      } catch {
        ws.terminate();
        continue;
      }
      deliver(ws, PING_MESSAGE);
    }
  };
  const timer = setInterval(beat, opts.heartbeatMs ?? HEARTBEAT_MS);
  timer.unref();

  return {
    add(ws, feed, onClose) {
      clients.set(ws, feed);
      answered.set(ws, true);
      ws.on('pong', () => answered.set(ws, true));
      ws.on('close', () => {
        clients.delete(ws);
        onClose();
      });
      // A socket error is followed by 'close'; without a listener it would crash the server.
      ws.on('error', () => ws.terminate());
    },
    broadcast(encode) {
      const data: Partial<Record<F, string>> = {};
      for (const [ws, feed] of clients) {
        if (ws.readyState !== ws.OPEN) continue;
        data[feed] ??= encode(feed);
        deliver(ws, data[feed]);
      }
    },
    get size() {
      return clients.size;
    },
    close() {
      clearInterval(timer);
      for (const ws of clients.keys()) ws.terminate();
    },
  };
}
