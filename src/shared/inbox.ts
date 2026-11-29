/**
 * Messages from the page to an agent (opt-in, "install --messages-from-screen"). Zero
 * dependencies: the message hook bundles this file.
 *
 * Delivery: a Stop hook that runs in the background (async + asyncRewake). When a turn ends it
 * waits for this session's next message; when one arrives it prints the message and exits 2,
 * which wakes Claude even when the session is idle.
 */

/** Longest message the page can send (characters). */
export const MESSAGE_MAX = 2_000;
/** How long the server holds one long poll from the hook before answering "nothing yet". */
export const INBOX_POLL_MS = 50_000;
/** How long one hook keeps listening after a turn ends; then the terminal is the only way in. */
export const MESSAGE_LISTEN_MS = 60 * 60_000;
/** Claude Code's timeout for the hook: comfortably longer than it listens plus one last poll. */
export const MESSAGE_HOOK_TIMEOUT_S = MESSAGE_LISTEN_MS / 1000 + 120;
/** Messages per session the page still shows (sent, delivered or cancelled). */
export const INBOX_HISTORY = 10;

export type InboxStatus = 'waiting' | 'delivered' | 'cancelled';

export interface InboxItem {
  readonly id: string;
  readonly at: number;
  readonly text: string;
  readonly status: InboxStatus;
}

/** What the page sees of one session's inbox. */
export interface InboxView {
  /** A hook is waiting right now: a message reaches the agent at once. */
  readonly listening: boolean;
  /** The agent is in the middle of a turn: it gets a message when that turn ends. */
  readonly busy: boolean;
  readonly items: readonly InboxItem[];
}

/** The text that wakes Claude (the hook prints it; Claude sees it as a system reminder). */
export const wakeText = (text: string): string =>
  `The user sent you this message from the Claude Room page on this computer:\n\n${text}`;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
/** Zero-width (non-)joiners stay: emoji sequences and Persian need them. */
const INVISIBLE =
  /[\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/u;

/** Trimmed text if it can be sent, else null (empty, too long, control or invisible characters). */
export function cleanMessage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/\r\n?/g, '\n').trim();
  if (!text || text.length > MESSAGE_MAX) return null;
  // Tabs and newlines are fine; other control characters (terminal escapes) never are, nor
  // invisible ones (bidi overrides, zero-width marks, line separators, tag characters) that
  // could hide words the user never saw.
  return CONTROL.test(text) || INVISIBLE.test(text) ? null : text;
}
