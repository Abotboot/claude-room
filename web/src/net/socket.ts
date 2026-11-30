import type { PendingApproval } from '../../../src/shared/approvals';
import { parseConfig, type RoomConfig } from '../../../src/shared/config';
import type { LogEntry } from '../../../src/shared/log';
import type { Note } from '../../../src/shared/notes';
import type { RoomState } from '../../../src/shared/state';
import { parseGithubView, type GithubView } from '../../../src/shared/github';
import { parseWorkflowBoards } from '../../../src/shared/workflow-schema';
import type { WorkflowBoard } from '../../../src/shared/workflows';

export interface FeedHandlers {
  onState(state: RoomState): void;
  /** New log rows; `replace` when they are the whole log again (after a (re)connect). */
  onLog(entries: LogEntry[], replace?: boolean): void;
  onNote(note: Note): void;
  onStatus(status: 'live' | 'connecting' | 'offline'): void;
  onConfig(config: RoomConfig): void;
  /** Pending screen approvals (only when the opt-in permission hook is installed). */
  onApprovals(items: PendingApproval[]): void;
  /** GitHub in the office (this computer only); null when the connection drops. */
  onGithub?(view: GithubView | null): void;
  /** Workflow boards (helper runs) on show now; none on phones. */
  onWorkflows?(boards: WorkflowBoard[]): void;
}

type Message =
  | {
      type: 'hello';
      state: RoomState;
      log: LogEntry[];
      config?: unknown;
      approvals?: PendingApproval[];
    }
  | { type: 'approvals'; items: PendingApproval[] }
  | { type: 'state'; state: RoomState }
  | { type: 'event'; entry: LogEntry }
  | { type: 'note'; note: Note }
  | { type: 'config'; config: unknown }
  | { type: 'github'; github: unknown }
  | { type: 'workflows'; runs: unknown }
  | { type: 'ping' };

/** No message at all (not even the server's ping, every 25s) for this long: the line is dead. */
export const SILENT_MS = 70_000;
const RETRY_MIN_MS = 500;
const RETRY_MAX_MS = 5_000;

/** What the feed needs from the browser; tests pass fakes. */
export interface LiveDeps {
  readonly url: string;
  readonly open: (url: string) => WebSocket;
  readonly now: () => number;
  /** Calls back when the page becomes visible again or the network comes back. */
  readonly onWake: (listener: () => void) => void;
}

function browserDeps(): LiveDeps {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return {
    url: `${proto}://${location.host}/ws`,
    open: (url) => new WebSocket(url),
    now: () => Date.now(),
    onWake: (listener) => {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) listener();
      });
      window.addEventListener('online', listener);
    },
  };
}

/** Hands one parsed server message to the handlers. */
function dispatch(msg: Message, handlers: FeedHandlers): void {
  if (msg.type === 'hello' || msg.type === 'config') {
    const config = parseConfig(msg.config);
    if (config) handlers.onConfig(config);
  }
  if (msg.type === 'hello') {
    handlers.onState(msg.state);
    // The full log again: it replaces what the page shows, so a reconnect never doubles rows.
    handlers.onLog(msg.log, true);
    handlers.onApprovals(msg.approvals ?? []);
  } else if (msg.type === 'approvals') handlers.onApprovals(msg.items);
  else if (msg.type === 'state') handlers.onState(msg.state);
  else if (msg.type === 'event') handlers.onLog([msg.entry]);
  else if (msg.type === 'note') handlers.onNote(msg.note);
  // Validated again here: anything malformed is dropped, never drawn.
  else if (msg.type === 'github') handlers.onGithub?.(parseGithubView(msg.github));
  else if (msg.type === 'workflows') handlers.onWorkflows?.(parseWorkflowBoards(msg.runs));
}

/**
 * WebSocket feed that comes back by itself: reconnects with backoff (up to 5s) when the server
 * restarts or the line drops, at once when the page is shown again or the network returns,
 * and treats a line that has been silent too long as dead (the server pings every 25s).
 */
export function connectLive(handlers: FeedHandlers, deps: LiveDeps = browserDeps()): () => void {
  let ws: WebSocket | null = null;
  let retry = RETRY_MIN_MS;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heardAt = deps.now();

  const open = () => {
    clearTimeout(timer);
    timer = undefined;
    handlers.onStatus('connecting');
    heardAt = deps.now();
    const socket = deps.open(deps.url);
    ws = socket;
    socket.onopen = () => {
      retry = RETRY_MIN_MS;
      handlers.onStatus('live');
    };
    socket.onmessage = (m) => {
      heardAt = deps.now();
      let msg: Message;
      try {
        msg = JSON.parse(String(m.data)) as Message;
      } catch {
        return;
      }
      dispatch(msg, handlers);
    };
    socket.onclose = () => {
      // A socket we already gave up on (see check) must not schedule a second reconnect.
      if (ws !== socket) return;
      ws = null;
      handlers.onStatus('offline');
      handlers.onApprovals([]);
      handlers.onGithub?.(null);
      if (stopped) return;
      timer = setTimeout(open, retry);
      retry = Math.min(retry * 2, RETRY_MAX_MS);
    };
  };

  /** Reconnects now if the line is down or has been silent too long. */
  const check = () => {
    if (stopped) return;
    const silent = deps.now() - heardAt > SILENT_MS;
    if (ws && !silent) return;
    if (ws) {
      const dead = ws;
      ws = null;
      dead.close();
      handlers.onStatus('offline');
      handlers.onApprovals([]);
      handlers.onGithub?.(null);
    }
    retry = RETRY_MIN_MS;
    open();
  };
  deps.onWake(check);
  const watchdog = setInterval(check, SILENT_MS / 2);

  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    clearInterval(watchdog);
    const last = ws;
    ws = null;
    last?.close();
  };
}
