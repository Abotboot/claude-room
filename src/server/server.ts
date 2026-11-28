import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { emptyConfig, type RoomConfig } from '../shared/config';
import { toRoomEvent, transcriptRef, type RoomEvent } from '../shared/events';
import { toLogEntry, type LogEntry } from '../shared/log';
import { applyMeta, createRoom, reduce, tick } from '../shared/reducer';
import { redactEvent, redactMeta } from '../shared/redact';
import { noteFor, type Note } from '../shared/notes';
import type { RoomState } from '../shared/state';
import { handleConfigPut } from './config-api';
import { loadConfig, saveConfig } from './config-store';
import { parseRangeQuery } from './events-api';
import { isLocalHost, isLocalOrigin, readJson, send } from './http';
import { serveStatic } from './static';
import { createTranscriptTailer, type TranscriptTailer } from './transcript-tailer';
import type { EventStore } from './store/types';

export const DEFAULT_PORT = 4777;
const LOG_LIMIT = 200;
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
  /** Where per-project character settings are saved; null/undefined keeps them in memory. */
  configFile?: string | null;
}

export interface RoomServer {
  readonly port: number;
  getState(): RoomState;
  getConfig(): RoomConfig;
  close(): Promise<void>;
}

export type ServerMessage =
  | { type: 'hello'; state: RoomState; log: LogEntry[]; config: RoomConfig }
  | { type: 'state'; state: RoomState }
  | { type: 'event'; entry: LogEntry }
  | { type: 'note'; note: Note }
  | { type: 'config'; config: RoomConfig };

export async function startServer(opts: RoomServerOptions = {}): Promise<RoomServer> {
  const now = opts.now ?? Date.now;
  const limit = opts.maxBodyBytes ?? 1_000_000;
  let state = createRoom();
  let log: LogEntry[] = [];
  const configFile = opts.configFile ?? null;
  let config = configFile ? loadConfig(configFile) : emptyConfig();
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
    const body = await readJson(req, res, limit);
    if (!body) return;
    const raw = body.value;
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

  const applyConfig = (next: RoomConfig) => {
    if (configFile) saveConfig(configFile, next);
    config = next;
    broadcast({ type: 'config', config });
  };

  const server = createServer((req, res) => {
    if (!isLocalHost(req)) return send(res, 403, { error: 'forbidden host' });
    const url = req.url ?? '/';
    const fail = () => send(res, 500, { error: 'internal error' });
    if (req.method === 'POST' && url === '/event') return void handleEvent(req, res).catch(fail);
    if (req.method === 'PUT' && url === '/api/config')
      return void handleConfigPut(req, res, applyConfig).catch(fail);
    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
    if (url === '/health') {
      return send(res, 200, { ok: true, name: 'claude-room', version: opts.version ?? 'dev' });
    }
    if (url === '/api/state') return send(res, 200, state);
    if (url === '/api/config') return send(res, 200, config);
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
    if (!req.url?.startsWith('/ws') || !isLocalHost(req) || !isLocalOrigin(req)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.add(ws);
      ws.on('close', () => clients.delete(ws));
      ws.send(JSON.stringify({ type: 'hello', state, log, config } satisfies ServerMessage));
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
    getConfig: () => config,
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
