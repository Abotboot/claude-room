import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { emptyConfig, type RoomConfig } from '../shared/config';
import { toRoomEvent } from '../shared/events';
import { toLogEntry, type LogEntry } from '../shared/log';
import { createRoom, reduce, tick } from '../shared/reducer';
import type { RoomState } from '../shared/state';
import { handleConfigPut } from './config-api';
import { loadConfig, saveConfig } from './config-store';
import { isLocalHost, isLocalOrigin, readJson, send } from './http';
import { serveStatic } from './static';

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
  | { type: 'config'; config: RoomConfig };

export async function startServer(opts: RoomServerOptions = {}): Promise<RoomServer> {
  const now = opts.now ?? Date.now;
  const limit = opts.maxBodyBytes ?? 1_000_000;
  let state = createRoom();
  let log: LogEntry[] = [];
  const configFile = opts.configFile ?? null;
  let config = configFile ? loadConfig(configFile) : emptyConfig();
  const clients = new Set<WebSocket>();

  const broadcast = (msg: ServerMessage) => {
    const data = JSON.stringify(msg);
    for (const c of clients) if (c.readyState === c.OPEN) c.send(data);
  };

  const setState = (next: RoomState) => {
    if (next === state) return;
    state = next;
    broadcast({ type: 'state', state });
  };

  async function handleEvent(req: IncomingMessage, res: ServerResponse) {
    const body = await readJson(req, res, limit);
    if (!body) return;
    const event = toRoomEvent(body.value, now());
    if (!event) return send(res, 400, { error: 'not a Claude Code hook payload' });
    setState(reduce(state, event));
    const entry = toLogEntry(event, state);
    if (entry) {
      log = [...log.slice(-(LOG_LIMIT - 1)), entry];
      broadcast({ type: 'event', entry });
    }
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
        for (const c of clients) c.terminate();
        wss.close();
        server.close(() => resolve());
      }),
  };
}
