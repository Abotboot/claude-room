import type { PendingApproval } from '../../../src/shared/approvals';
import { parseConfig, type RoomConfig } from '../../../src/shared/config';
import type { LogEntry } from '../../../src/shared/log';
import type { Note } from '../../../src/shared/notes';
import type { RoomState } from '../../../src/shared/state';
import { parseGithubView, type GithubView } from '../../../src/shared/github';

export interface FeedHandlers {
  onState(state: RoomState): void;
  onLog(entries: LogEntry[]): void;
  onNote(note: Note): void;
  onStatus(status: 'live' | 'connecting' | 'offline'): void;
  onConfig(config: RoomConfig): void;
  /** Pending screen approvals (only when the opt-in permission hook is installed). */
  onApprovals(items: PendingApproval[]): void;
  /** GitHub in the office (this computer only); null when the connection drops. */
  onGithub?(view: GithubView | null): void;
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
  | { type: 'github'; github: unknown };

/** WebSocket feed with automatic reconnect (backoff up to 5s). */
export function connectLive(handlers: FeedHandlers): () => void {
  let ws: WebSocket | null = null;
  let retry = 500;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const open = () => {
    handlers.onStatus('connecting');
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => {
      retry = 500;
      handlers.onStatus('live');
    };
    ws.onmessage = (m) => {
      let msg: Message;
      try {
        msg = JSON.parse(String(m.data)) as Message;
      } catch {
        return;
      }
      if (msg.type === 'hello' || msg.type === 'config') {
        const config = parseConfig(msg.config);
        if (config) handlers.onConfig(config);
      }
      if (msg.type === 'hello') {
        handlers.onState(msg.state);
        handlers.onLog(msg.log);
        handlers.onApprovals(msg.approvals ?? []);
      } else if (msg.type === 'approvals') handlers.onApprovals(msg.items);
      else if (msg.type === 'state') handlers.onState(msg.state);
      else if (msg.type === 'event') handlers.onLog([msg.entry]);
      else if (msg.type === 'note') handlers.onNote(msg.note);
      // Validated again here: anything malformed is dropped, never drawn.
      else if (msg.type === 'github') handlers.onGithub?.(parseGithubView(msg.github));
    };
    ws.onclose = () => {
      handlers.onStatus('offline');
      handlers.onApprovals([]);
      handlers.onGithub?.(null);
      if (stopped) return;
      timer = setTimeout(open, retry);
      retry = Math.min(retry * 2, 5_000);
    };
  };
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    ws?.close();
  };
}
