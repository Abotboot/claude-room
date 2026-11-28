import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { APPROVAL_WAIT_MS, type PendingApproval } from '../shared/approvals';
import { toRoomEvent } from '../shared/events';
import { toLogEntry, type LogEntry } from '../shared/log';
import { agentKey, createRoom, reduce, resolveAsk, tick } from '../shared/reducer';
import type { RoomState } from '../shared/state';
import { createApprovalBroker } from './approvals';
import { prepareAuditFile } from './audit';
import {
  handleBootstrap,
  handleDecision,
  handlePermission,
  type ApproveContext,
} from './approve-routes';
import { isLocalHost, isLocalOrigin, newToken } from './guards';
import { BodyTooLarge, readBody, send } from './http';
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
  /** How long a permission request waits for a click (default 55s). */
  approvalTimeoutMs?: number;
  /** Where each screen decision is appended (CLAUDE_ROOM_HOME/approvals.log). */
  auditFile?: string | null;
}

export interface RoomServer {
  readonly port: number;
  getState(): RoomState;
  close(): Promise<void>;
}

export type ServerMessage =
  | { type: 'hello'; state: RoomState; log: LogEntry[]; approvals: PendingApproval[] }
  | { type: 'approvals'; items: PendingApproval[] }
  | { type: 'state'; state: RoomState }
  | { type: 'event'; entry: LogEntry };

export async function startServer(opts: RoomServerOptions = {}): Promise<RoomServer> {
  const now = opts.now ?? Date.now;
  const limit = opts.maxBodyBytes ?? 1_000_000;
  let state = createRoom();
  let log: LogEntry[] = [];
  const clients = new Set<WebSocket>();

  const broadcast = (msg: ServerMessage) => {
    const data = JSON.stringify(msg);
    for (const c of clients) if (c.readyState === c.OPEN) c.send(data);
  };

  const broker = createApprovalBroker({
    timeoutMs: opts.approvalTimeoutMs ?? APPROVAL_WAIT_MS,
    now,
    onChange: () => broadcast({ type: 'approvals', items: broker.list() }),
  });

  const setState = (next: RoomState) => {
    if (next === state) return;
    state = next;
    broadcast({ type: 'state', state });
    // Decisions only for agents still waiting: answering in the terminal ends the request.
    broker.keepOnly(new Set(state.bossQueue));
  };

  if (opts.auditFile) prepareAuditFile(opts.auditFile);
  const approve: ApproveContext = {
    broker,
    token: newToken(),
    auditFile: opts.auditFile ?? null,
    bodyLimit: limit,
    now,
    onAsk: (event) => {
      setState(reduce(state, event));
      return state.bossQueue.includes(agentKey(event));
    },
    onDecided: (item, decision) => setState(resolveAsk(state, item.agentId, decision, now())),
  };

  const fail = (res: ServerResponse) => () => send(res, 500, { error: 'internal error' });

  async function handleEvent(req: IncomingMessage, res: ServerResponse) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readBody(req, limit)) as unknown;
    } catch (err) {
      return send(res, err instanceof BodyTooLarge ? 413 : 400, { error: 'invalid body' });
    }
    const event = toRoomEvent(raw, now());
    if (!event) return send(res, 400, { error: 'not a Claude Code hook payload' });
    setState(reduce(state, event));
    const entry = toLogEntry(event, state);
    if (entry) {
      log = [...log.slice(-(LOG_LIMIT - 1)), entry];
      broadcast({ type: 'event', entry });
    }
    send(res, 204);
  }

  const server = createServer((req, res) => {
    if (!isLocalHost(req.headers.host)) return send(res, 403, { error: 'forbidden host' });
    const url = req.url ?? '/';
    if (req.method === 'POST') {
      if (url === '/event') return void handleEvent(req, res).catch(fail(res));
      if (url === '/permission') return void handlePermission(approve, req, res).catch(fail(res));
      if (url === '/api/decision') return void handleDecision(approve, req, res).catch(fail(res));
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
    if (url === '/health') {
      return send(res, 200, { ok: true, name: 'claude-room', version: opts.version ?? 'dev' });
    }
    if (url === '/api/state') return send(res, 200, state);
    if (url === '/api/approvals') return send(res, 200, broker.list());
    if (url === '/api/bootstrap') return handleBootstrap(approve, req, res);
    if (opts.webDir && serveStatic(opts.webDir, url, res)) return;
    send(res, 404, { error: 'not found' });
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin;
    const okHost = isLocalHost(req.headers.host);
    const okOrigin = !origin || isLocalOrigin(origin);
    if (!req.url?.startsWith('/ws') || !okHost || !okOrigin) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.add(ws);
      ws.on('close', () => clients.delete(ws));
      const hello: ServerMessage = { type: 'hello', state, log, approvals: broker.list() };
      ws.send(JSON.stringify(hello));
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
        broker.closeAll();
        for (const c of clients) c.terminate();
        wss.close();
        server.close(() => resolve());
      }),
  };
}
