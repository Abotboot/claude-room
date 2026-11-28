import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { toRoomEvent, transcriptRef, type RoomEvent } from '../shared/events';
import { toLogEntry, type LogEntry } from '../shared/log';
import { applyMeta, createRoom, reduce, tick } from '../shared/reducer';
import { redactEvent, redactMeta } from '../shared/redact';
import { noteFor, type Note } from '../shared/notes';
import type { RoomState } from '../shared/state';
import { parseRangeQuery } from './events-api';
import { serveStatic } from './static';
import { createTranscriptTailer, type TranscriptTailer } from './transcript-tailer';
import type { EventStore } from './store/types';

export const DEFAULT_PORT = 4777;
const LOG_LIMIT = 200;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export interface RoomServerOptions {
  port?: number;
  host?: string;
  webDir?: string | null;
  maxBodyBytes?: number;
  tickMs?: number;
  now?: () => number;
  version?: string;
  /** Read model/usage/todos from transcripts under this root (e.g. ~/.claude/projects). Off when omitted. */
  transcripts?: { root: string; debounceMs?: number } | null;
  /** Where accepted events are persisted for replay. The caller owns opening/closing it. */
  store?: EventStore | null;
}

export interface RoomServer {
  readonly port: number;
  getState(): RoomState;
  close(): Promise<void>;
}

export type ServerMessage =
  | { type: 'hello'; state: RoomState; log: LogEntry[] }
  | { type: 'state'; state: RoomState }
  | { type: 'event'; entry: LogEntry }
  | { type: 'note'; note: Note };

class BodyTooLarge extends Error {}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new BodyTooLarge());
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const send = (res: ServerResponse, status: number, body?: unknown) => {
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
};

export async function startServer(opts: RoomServerOptions = {}): Promise<RoomServer> {
  const now = opts.now ?? Date.now;
  const limit = opts.maxBodyBytes ?? 1_000_000;
  let state = createRoom();
  let log: LogEntry[] = [];
  const clients = new Set<WebSocket>();
  const store = opts.store ?? null;
  let storeWarned = false;

  const persist = (event: RoomEvent) => {
    if (!store) return;
    try {
      store.append(event);
    } catch (err) {
      // Never let a disk problem break the live office; warn once.
      if (!storeWarned)
        process.emitWarning(`claude-room: event store write failed: ${String(err)}`);
      storeWarned = true;
    }
  };

  const handleEvents = (url: URL, res: ServerResponse) => {
    if (!store) return send(res, 503, { error: 'event store disabled' });
    const q = parseRangeQuery(url.searchParams, now());
    if (!q.ok) return send(res, 400, { error: q.error });
    const { events, truncated } = store.range(q.from, q.to, q.limit);
    send(res, 200, { from: q.from, to: q.to, events, truncated });
  };

  const broadcast = (msg: ServerMessage) => {
    const data = JSON.stringify(msg);
    for (const c of clients) if (c.readyState === c.OPEN) c.send(data);
  };

  const setState = (next: RoomState) => {
    if (next === state) return;
    state = next;
    broadcast({ type: 'state', state });
  };

  const tailer: TranscriptTailer | null = opts.transcripts
    ? createTranscriptTailer({
        ...opts.transcripts,
        onMeta: (sessionId, meta) => setState(applyMeta(state, sessionId, redactMeta(meta))),
      })
    : null;

  async function handleEvent(req: IncomingMessage, res: ServerResponse) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readBody(req, limit));
    } catch (err) {
      return send(res, err instanceof BodyTooLarge ? 413 : 400, { error: 'invalid body' });
    }
    const parsed = toRoomEvent(raw, now());
    if (!parsed) return send(res, 400, { error: 'not a Claude Code hook payload' });
    // Labels are already redacted while being built; this is the last line of defense before broadcast.
    const event = redactEvent(parsed);
    persist(event);
    setState(reduce(state, event));
    const ref = tailer ? transcriptRef(raw) : null;
    if (ref) tailer?.notify(ref.sessionId, ref.path);
    const entry = toLogEntry(event, state);
    if (entry) {
      log = [...log.slice(-(LOG_LIMIT - 1)), entry];
      broadcast({ type: 'event', entry });
    }
    const note = noteFor(event, state);
    if (note) broadcast({ type: 'note', note });
    send(res, 204);
  }

  const server = createServer((req, res) => {
    if (!LOCAL_HOST.test(req.headers.host ?? ''))
      return send(res, 403, { error: 'forbidden host' });
    const url = req.url ?? '/';
    if (req.method === 'POST' && url === '/event') {
      handleEvent(req, res).catch(() => send(res, 500, { error: 'internal error' }));
      return;
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
    if (url === '/health') {
      return send(res, 200, { ok: true, name: 'claude-room', version: opts.version ?? 'dev' });
    }
    if (url === '/api/state') return send(res, 200, state);
    if (url === '/api/events' || url.startsWith('/api/events?')) {
      try {
        return handleEvents(new URL(url, 'http://localhost'), res);
      } catch {
        return send(res, 500, { error: 'internal error' });
      }
    }
    if (opts.webDir && serveStatic(opts.webDir, url, res)) return;
    send(res, 404, { error: 'not found' });
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin;
    const okHost = LOCAL_HOST.test(req.headers.host ?? '');
    const okOrigin = !origin || LOCAL_ORIGIN.test(origin);
    if (!req.url?.startsWith('/ws') || !okHost || !okOrigin) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.add(ws);
      ws.on('close', () => clients.delete(ws));
      ws.send(JSON.stringify({ type: 'hello', state, log } satisfies ServerMessage));
    });
  });

  const timer = setInterval(() => setState(tick(state, now())), opts.tickMs ?? 1_000);
  timer.unref();

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? DEFAULT_PORT, opts.host ?? '127.0.0.1', () => resolve());
  });

  return {
    port: (server.address() as AddressInfo).port,
    getState: () => state,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(timer);
        tailer?.close();
        for (const c of clients) c.terminate();
        wss.close();
        server.close(() => resolve());
      }),
  };
}
