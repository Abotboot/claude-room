import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import { APPROVAL_WAIT_MS, auditLine, type PendingApproval } from '../shared/approvals';
import { emptyConfig, type RoomConfig } from '../shared/config';
import { toRoomEvent, transcriptRef, type RoomEvent } from '../shared/events';
import { toLogEntry, type LogEntry } from '../shared/log';
import { agentKey, applyMeta, createRoom, reduce, resolveAsk, tick } from '../shared/reducer';
import { redactEvent, redactMeta } from '../shared/redact';
import { noteFor, type Note } from '../shared/notes';
import type { RoomState } from '../shared/state';
import { createApprovalBroker } from './approvals';
import { appendAudit, prepareAuditFile } from './audit';
import {
  DEFAULT_APPROVE_LIMITS,
  handleApprovalsList,
  handleBootstrap,
  handleHookHello,
  handleDecision,
  handlePermission,
  type ApproveContext,
  type ApproveRoute,
  type AuditInput,
} from './approve-routes';
import { handleConfigPut } from './config-api';
import { loadConfig, saveConfig } from './config-store';
import { parseRangeQuery } from './events-api';
import { createCostRecorder } from './cost-book-file';
import { createInsightsHandler } from './insights-api';
import { createLevelTracker, handleLevel } from './level-tracker';
import { newToken } from './guards';
import {
  isCrossSiteRead,
  isHookPost,
  isSameOriginOrNone,
  readJson,
  SECURITY_HEADERS,
  send,
} from './http';
import { agentCwds, createGithubFeed, type GithubOptions } from './github/feed';
import type { GithubView } from '../shared/github';
import type { WorkflowBoard } from '../shared/workflows';
import { createWorkflowFeed, seedEvents } from './workflow-feed';
import { createChallengeGuard } from './hook-auth';
import { createRateLimiter, type RateRule } from './rate-limit';
import { toolCallKey } from './tool-key';
import { createLanAccess, type LanOptions, type Viewer } from './lan-access';
import { forPhone, phoneConfig, withoutApprovals } from './phone-feed';
import { createGames } from './games/routes';
import type { RateRule as GameRule } from './rate-limit';
import { privateState } from '../shared/privacy';
import { MONTH_MS, topProject } from '../shared/employee';
import { serveStatic } from './static';
import { createClientHub } from './ws-clients';
import { createTranscriptTailer, type TranscriptTailer } from './transcript-tailer';
import { createConversationReader } from './conversation-reader';
import { createInbox } from './inbox';
import {
  DEFAULT_INBOX_LIMITS,
  handleInboxPoll,
  handleMessage,
  handleMessageCancel,
  messageLine,
  SESSION_ID,
  type InboxContext,
  type InboxRoute,
  type MessageRecord,
} from './inbox-routes';
import { INBOX_POLL_MS } from '../shared/inbox';
import type { EventStore } from './store/types';
import type { OptIns } from '../shared/opt-ins';

export const DEFAULT_PORT = 4777;

/** A prompt the user typed, not one Claude Code made itself (those start with "<"). */
const typedPrompt = (raw: unknown): boolean => {
  const prompt = (raw as { prompt?: unknown } | null)?.prompt;
  return typeof prompt !== 'string' || !prompt.trimStart().startsWith('<');
};

/** Who a websocket feeds: the page itself, a local tool without an Origin, or a phone. */
type Feed = 'page' | 'tool' | Viewer;
const LOG_LIMIT = 200;
/** Largest frame a client may send (clients only ever receive). The ws default is 100 MB. */
const WS_MAX_PAYLOAD = 1_024;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export interface RoomServerOptions {
  port?: number;
  host?: string;
  webDir?: string | null;
  maxBodyBytes?: number;
  tickMs?: number;
  now?: () => number;
  version?: string;
  /** Started by itself (the hook or a login item), not from a terminal. Shown on /health. */
  background?: boolean;
  /** Read model/usage/todos from transcripts under this root (e.g. ~/.claude/projects). Off when omitted. */
  transcripts?: { root: string; debounceMs?: number } | null;
  /** Where accepted events are persisted for replay. The caller owns opening/closing it. */
  store?: EventStore | null;
  /** Where per-project character settings are saved; null/undefined keeps them in memory. */
  configFile?: string | null;
  /** Phone view on the same Wi-Fi (`--lan`): token-gated, read-only, always private. Off when omitted. */
  lan?: LanOptions | null;
  /** How long a permission request waits for a click (default 55s). */
  approvalTimeoutMs?: number;
  /** Where every approval outcome is appended (CLAUDE_ROOM_HOME/approvals.log). */
  auditFile?: string | null;
  /** Override the rate limits of the approve routes (tests). */
  approveRateLimits?: Partial<Record<ApproveRoute, RateRule>>;
  /**
   * Per-launch secret shared with the permission hook through server.json. Without it,
   * /permission refuses everything (approve from the screen is off).
   */
  hookSecret?: string | null;
  /**
   * Send messages to agents from the page (the opt-in message hook is installed). Needs
   * hookSecret. Off when omitted.
   */
  messages?: {
    logFile: string | null;
    pollMs?: number;
    limits?: Partial<Record<InboxRoute, RateRule>>;
  } | null;
  /**
   * GitHub in the office (opt-in). Only code can pass a source: the CLI passes the gh source
   * when the user turned the feature on, tests pass a fake one. Off when omitted.
   */
  github?: GithubOptions | null;
  /** How often open websockets are checked and pinged (tests). */
  heartbeatMs?: number;
  /**
   * Whether the approve-from-screen hook is installed, asked on every GET /api/opt-ins (the
   * hook can be added while the office runs). Off when omitted.
   */
  approveOn?: () => boolean;
  /** Whether the office starts by itself, asked on every GET /api/opt-ins. Off when omitted. */
  autostartOn?: () => boolean;
  /** Where estimated spend per project per day is saved for weekly insights; memory only when omitted. */
  costBookFile?: string | null;
  /** Where the office level's counts are saved (levels.json); memory only when omitted. */
  levelFile?: string | null;
  /** Games add-on: where the coin ledger is saved (coins.json); memory only when omitted. */
  coinFile?: string | null;
  /** Override the rate limits of the game routes (tests). */
  gameLimits?: Readonly<Record<string, GameRule>>;
}

/** Asks a status check; a missing one or one that throws counts as off. */
const askSafely = (check: (() => boolean) | undefined): boolean => {
  try {
    return check?.() ?? false;
  } catch {
    return false;
  }
};

export interface RoomServer {
  readonly port: number;
  readonly host: string;
  getState(): RoomState;
  getConfig(): RoomConfig;
  close(): Promise<void>;
}

export type ServerMessage =
  | {
      type: 'hello';
      state: RoomState;
      log: LogEntry[];
      config: RoomConfig;
      approvals: PendingApproval[];
    }
  | { type: 'approvals'; items: PendingApproval[] }
  | { type: 'state'; state: RoomState }
  | { type: 'event'; entry: LogEntry }
  | { type: 'note'; note: Note }
  | { type: 'config'; config: RoomConfig }
  | { type: 'github'; github: GithubView }
  | { type: 'workflows'; runs: WorkflowBoard[] };

export async function startServer(opts: RoomServerOptions = {}): Promise<RoomServer> {
  const host = opts.host ?? '127.0.0.1';
  if (!LOOPBACK_HOSTS.has(host) && !opts.lan)
    throw new Error('Listening beyond this computer needs the --lan access gate');
  const access = createLanAccess(opts.lan ?? null);
  const now = opts.now ?? Date.now;
  const limit = opts.maxBodyBytes ?? 1_000_000;
  let state = createRoom();
  let log: LogEntry[] = [];
  const configFile = opts.configFile ?? null;
  let config = configFile ? loadConfig(configFile) : emptyConfig();
  const clients = createClientHub<Feed>({ heartbeatMs: opts.heartbeatMs });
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

  const conversations = opts.transcripts ? createConversationReader(opts.transcripts.root) : null;
  /** An agent's conversation from its transcript (this computer only, never phones). */
  const handleConversation = async (url: URL, res: ServerResponse) => {
    if (!tailer || !conversations) return send(res, 503, { error: 'transcripts are off' });
    const session = url.searchParams.get('session') ?? '';
    if (!SESSION_ID.test(session)) return send(res, 400, { error: 'bad session' });
    const sinceRaw = url.searchParams.get('since');
    const since = sinceRaw !== null && /^\d{1,15}$/.test(sinceRaw) ? Number(sinceRaw) : null;
    const path = tailer.pathFor(session);
    const reply = path ? await conversations.read(path, since) : null;
    if (!reply) {
      // No transcript yet, but the agent can already get a message.
      const inbox = messages?.knows(session) ? { inbox: inboxView(session) } : {};
      return send(res, 404, { error: 'no conversation for this session', ...inbox });
    }
    send(res, 200, messages ? { ...reply, inbox: inboxView(session) } : reply);
  };

  /** Employee of the month: counted in the store, so a busy month is never cut short. */
  const handleEmployee = (res: ServerResponse) => {
    if (!store) return send(res, 503, { error: 'event store disabled' });
    const t = now();
    const counts = store.toolCounts(t - MONTH_MS, t);
    const project = topProject(counts);
    // The tool count is the "why" on the portrait's card.
    send(res, 200, { project, tools: project ? (counts[project] ?? 0) : 0 });
  };

  const encode = (msg: ServerMessage, feed: Feed) =>
    JSON.stringify(
      feed === 'phone' ? forPhone(msg) : feed === 'tool' ? withoutApprovals(msg) : msg,
    );
  const broadcast = (msg: ServerMessage) => clients.broadcast((feed) => encode(msg, feed));

  const workflows = createWorkflowFeed({
    now,
    seed: seedEvents(store, now()),
    onChange: (runs) => broadcast({ type: 'workflows', runs }),
  });

  const costs = createCostRecorder({ file: opts.costBookFile ?? null, now });
  /** "This week": counted from the store, for the page on this computer only. */
  const handleInsights = createInsightsHandler(
    store ? { store, book: costs.book, github: opts.github != null } : null,
    now,
  );

  /** The office level: counted from the store, read-only for the page on this computer. */
  const levels = createLevelTracker({
    file: opts.levelFile ?? null,
    store,
    now,
    github: opts.github != null,
  });

  /** Games add-on: no coin work at all until the office's config turns games on. */
  const games = createGames({
    file: opts.coinFile ?? null,
    store,
    now,
    github: opts.github != null,
    ...(opts.gameLimits ? { limits: opts.gameLimits } : {}),
  });
  games.setOn(config.games === true);
  games.setBugs(config.bugHunt !== false);

  const github = createGithubFeed(opts.github ?? null, {
    cwds: () => agentCwds(state),
    onUpdate: (view) => {
      games.github(view);
      broadcast({ type: 'github', github: view });
    },
  });
  /** GitHub data is for the page on this computer only (phones get the "off" view). */
  const handleGithub = (req: IncomingMessage, res: ServerResponse) =>
    isSameOriginOrNone(req)
      ? send(res, 200, github.view())
      : send(res, 403, { error: 'forbidden origin' });

  /** Status only, for the settings panel: the page can never turn an opt-in on or off. */
  const handleOptIns = (res: ServerResponse) => {
    const status: OptIns = {
      // An unreadable settings file means the hook cannot run either: report it as off.
      approve: askSafely(opts.approveOn),
      messages: messages !== null,
      github: opts.github != null,
      autostart: askSafely(opts.autostartOn),
      background: opts.background === true,
    };
    send(res, 200, status);
  };

  const auditFile = opts.auditFile ?? null;
  if (auditFile) prepareAuditFile(auditFile);
  let auditWarned = false;
  const audit = (record: AuditInput) => {
    if (auditFile) appendAudit(auditFile, auditLine({ ...record, at: now() }));
  };
  const auditQuietly = (record: AuditInput) => {
    try {
      audit(record);
    } catch (err) {
      if (!auditWarned) process.emitWarning(`claude-room: audit log write failed: ${String(err)}`);
      auditWarned = true;
    }
  };

  const broker = createApprovalBroker({
    timeoutMs: opts.approvalTimeoutMs ?? APPROVAL_WAIT_MS,
    now,
    onChange: () => broadcast({ type: 'approvals', items: broker.list() }),
    onEnd: (item, outcome, reason, extras) => auditQuietly({ ...item, ...extras, outcome, reason }),
  });

  const setState = (next: RoomState) => {
    if (next === state) return;
    state = next;
    broadcast({ type: 'state', state });
    // An agent that left the queue for any other reason (new prompt, another tool, session
    // ended) has moved on: cancelling its requests is the safe choice, since nothing should wait
    // for a click that can no longer matter. A finished tool ends only its own request (see
    // reduceEvent), and a click keeps the agent queued while others wait (onDecided).
    broker.keepOnly(new Set(state.bossQueue));
  };

  const tailer: TranscriptTailer | null = opts.transcripts
    ? createTranscriptTailer({
        ...opts.transcripts,
        onMeta: (sessionId, meta) => {
          setState(applyMeta(state, sessionId, redactMeta(meta)));
          costs.record(state);
        },
      })
    : null;

  const approve: ApproveContext = {
    broker,
    token: newToken(),
    hookSecret: opts.hookSecret ?? null,
    challenges: createChallengeGuard(),
    limiter: createRateLimiter({ ...DEFAULT_APPROVE_LIMITS, ...opts.approveRateLimits }, now),
    bodyLimit: limit,
    audit,
    auditQuietly,
    now,
    onAsk: (event) => {
      // The emitter hook posts the same event to /event, which persists and logs it.
      setState(reduce(state, redactEvent(event)));
      return state.bossQueue.includes(agentKey(event));
    },
    onDecided: (item, decision) => {
      // Other requests of this agent keep waiting: it stays in the queue until the last one.
      if (broker.askFor(item.agentId)) return;
      setState(resolveAsk(state, item.agentId, decision, now()));
    },
  };

  const messageLog = opts.messages?.logFile ?? null;
  let messageLogWarned = false;
  if (messageLog) prepareAuditFile(messageLog);
  const writeMessage = (record: MessageRecord) => {
    if (messageLog) appendAudit(messageLog, messageLine(record, now()));
  };
  const messages: InboxContext | null =
    opts.messages && approve.hookSecret
      ? {
          inbox: createInbox({
            now,
            pollMs: opts.messages.pollMs ?? INBOX_POLL_MS,
            onEnd: (session, item, outcome) => {
              try {
                writeMessage({ outcome, session, id: item.id, text: item.text });
              } catch (err) {
                // The "sent" line was written: a failed later line must not lose the message.
                if (!messageLogWarned)
                  process.emitWarning(`claude-room: message log write failed: ${String(err)}`);
                messageLogWarned = true;
              }
            },
          }),
          token: approve.token,
          hookSecret: approve.hookSecret,
          challenges: approve.challenges,
          limiter: createRateLimiter({ ...DEFAULT_INBOX_LIMITS, ...opts.messages.limits }, now),
          knows: (session) =>
            Object.values(state.agents).some(
              (a) => a.sessionId === session && a.parentId === null && a.status !== 'leaving',
            ),
          log: writeMessage,
        }
      : null;

  /** What the page sees of a session's inbox, with whether its agent is mid-turn. */
  const inboxView = (session: string) => ({
    ...(messages?.inbox.view(session) ?? { listening: false, items: [] }),
    busy: Object.values(state.agents).some(
      (a) =>
        a.sessionId === session &&
        a.parentId === null &&
        (a.status === 'working' || a.status === 'asking'),
    ),
  });

  /**
   * A tool that finished was answered in the terminal: end only the screen request for that
   * call, and keep the agent in the queue while it still waits on others.
   */
  const reduceEvent = (event: RoomEvent, raw: unknown): RoomState => {
    const id = agentKey(event);
    const finished = event.kind === 'tool_end' || event.kind === 'tool_fail';
    const key = finished ? toolCallKey(raw) : null;
    if (!key || !broker.cancelMatching(id, key)) return reduce(state, event);
    const next = reduce(state, event);
    const rest = broker.askFor(id);
    return rest && !next.bossQueue.includes(id) ? reduce(next, rest) : next;
  };

  async function handleEvent(req: IncomingMessage, res: ServerResponse) {
    // Hooks are plain Node processes: JSON, and never an Origin (websites always send one).
    const refused = isHookPost(req);
    if (refused) {
      req.resume();
      return send(res, refused, { error: 'hooks only' });
    }
    const body = await readJson(req, res, limit);
    if (!body) return;
    const raw = body.value;
    const parsed = toRoomEvent(raw, now());
    if (!parsed) return send(res, 400, { error: 'not a Claude Code hook payload' });
    // Labels are already redacted while being built; this is the last line of defense before broadcast.
    const event = redactEvent(parsed);
    persist(event);
    levels.add(event);
    games.add(event);
    setState(reduceEvent(event, raw));
    workflows.add(event);
    // Typed in the terminal: the waiting message hook stops; a new one starts after this turn.
    // A prompt Claude Code makes itself (a woken session, a task notification) starts with "<".
    if (event.agentId === null && event.kind === 'prompt' && typedPrompt(raw)) {
      messages?.inbox.hangUp(event.sessionId);
    }
    if (event.agentId === null && event.kind === 'session_end') {
      messages?.inbox.endSession(event.sessionId);
    }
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
    games.setOn(next.games === true);
    games.setBugs(next.bugHunt !== false);
    broadcast({ type: 'config', config });
  };

  const server = createServer((req, res) => {
    // Never framed, never sniffed: on every answer, including refusals and static files.
    for (const [name, value] of SECURITY_HEADERS) res.setHeader(name, value);
    const viewer = access.http(req, res);
    if (!viewer) return;
    const url = req.url ?? '/';
    const fail = () => send(res, 500, { error: 'internal error' });
    if (req.method === 'POST' && url === '/event') return void handleEvent(req, res).catch(fail);
    if (req.method === 'PUT' && url === '/api/config')
      return void handleConfigPut(req, res, applyConfig).catch(fail);
    // Approve from the screen: this computer only. Phones are read-only, never approvers.
    if (viewer === 'local' && req.method === 'POST') {
      if (url === '/permission') return void handlePermission(approve, req, res).catch(fail);
      if (url === '/api/decision') return void handleDecision(approve, req, res).catch(fail);
      if (messages && url === '/inbox') return void handleInboxPoll(messages, req, res).catch(fail);
      if (messages && url === '/api/message')
        return void handleMessage(messages, req, res).catch(fail);
      if (messages && url === '/api/message/cancel')
        return void handleMessageCancel(messages, req, res).catch(fail);
    }
    if (url.startsWith('/api/games/'))
      return void games.handle(req, res, url, viewer === 'local').catch(fail);
    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
    // The office's data is for its own page and local tools, never another site's page.
    if (url.startsWith('/api/') && isCrossSiteRead(req))
      return send(res, 403, { error: 'forbidden origin' });
    if (url === '/health') {
      return send(res, 200, {
        ok: true,
        name: 'claude-room',
        version: opts.version ?? 'dev',
        background: opts.background === true,
        // Lets `claude-room stop` check that its server.json is for this very office.
        ...(viewer === 'local' ? { pid: process.pid } : {}),
      });
    }
    if (url === '/api/state')
      return send(res, 200, viewer === 'phone' ? privateState(state) : state);
    if (url === '/api/config')
      return send(res, 200, viewer === 'phone' ? phoneConfig(config) : config);
    if (url === '/api/events' || url.startsWith('/api/events?')) {
      try {
        return handleEvents(new URL(url, 'http://localhost'), res);
      } catch {
        return send(res, 500, { error: 'internal error' });
      }
    }
    if (viewer === 'local' && url.startsWith('/api/conversation?')) {
      return void handleConversation(new URL(url, 'http://localhost'), res).catch(() =>
        send(res, 500, { error: 'internal error' }),
      );
    }
    if (url === '/api/employee') {
      try {
        return handleEmployee(res);
      } catch {
        return send(res, 500, { error: 'internal error' });
      }
    }
    if (viewer === 'local' && (url === '/api/insights' || url.startsWith('/api/insights?'))) {
      try {
        return handleInsights(new URL(url, 'http://localhost'), res);
      } catch {
        return send(res, 500, { error: 'internal error' });
      }
    }
    if (viewer === 'local' && url === '/api/github') return handleGithub(req, res);
    if (viewer === 'local' && url === '/api/level') return handleLevel(levels, res);
    if (viewer === 'local' && url === '/api/opt-ins') return handleOptIns(res);
    if (viewer === 'local' && url === '/api/approvals')
      return handleApprovalsList(approve, req, res);
    if (viewer === 'local' && url.startsWith('/api/hook-hello'))
      return handleHookHello(approve, req, res);
    if (viewer === 'local' && url === '/api/bootstrap') return handleBootstrap(approve, req, res);
    if (
      opts.webDir &&
      serveStatic(opts.webDir, url, res, acceptEncoding(req.headers['accept-encoding']))
    )
      return;
    send(res, 404, { error: 'not found' });
  });

  // The page never sends anything on its feed: a tiny cap closes any socket that tries.
  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD });
  server.on('upgrade', (req, socket, head) => {
    const viewer = req.url?.startsWith('/ws') ? access.upgrade(req) : null;
    if (!viewer) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    // Approvals (full detail and nonces) go only to the page of this exact origin.
    const feed: Feed =
      viewer === 'phone' ? 'phone' : req.headers.origin === undefined ? 'tool' : 'page';
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.add(ws, feed, () => {
        if (feed === 'page') github.pageClosed();
      });
      ws.send(encode({ type: 'hello', state, log, config, approvals: broker.list() }, feed));
      ws.send(encode({ type: 'github', github: github.view() }, feed));
      ws.send(encode({ type: 'workflows', runs: workflows.boards() }, feed));
      // GitHub is polled only while a page on this computer is open.
      if (feed === 'page') github.pageOpened();
    });
  });

  const timer = setInterval(() => {
    setState(tick(state, now()));
    workflows.tick();
    costs.tick();
    levels.tick();
    games.tick();
  }, opts.tickMs ?? 1_000);
  timer.unref();

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? DEFAULT_PORT, host, () => resolve());
  });

  return {
    port: (server.address() as AddressInfo).port,
    host: (server.address() as AddressInfo).address,
    getState: () => state,
    getConfig: () => config,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(timer);
        tailer?.close();
        costs.flush();
        levels.flush();
        games.flush();
        broker.closeAll();
        messages?.inbox.closeAll();
        github.close();
        clients.close();
        wss.close();
        server.close(() => resolve());
      }),
  };
}

/** The Accept-Encoding header as one string (Node gives a string, or rarely a list). */
function acceptEncoding(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(',') : value;
}
