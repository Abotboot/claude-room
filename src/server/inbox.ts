/**
 * Holds messages from the page until the agent's message hook picks them up. One message waits
 * per session at a time. The hook long-polls after every turn; whoever comes second (a message
 * or a poll) completes the hand-over at once.
 */
import { randomBytes } from 'node:crypto';
import { INBOX_HISTORY, type InboxItem, type InboxView } from '../shared/inbox';

/**
 * Sessions whose inbox is remembered. The oldest quiet one is forgotten first; a session with a
 * waiting message or a listening hook is never dropped.
 */
export const MAX_SESSIONS = 64;
/** A message nobody picked up within this time is withdrawn: an old instruction never wakes an agent. */
export const WAITING_TTL_MS = 60 * 60_000;
/** After a "nothing yet" answer the hook polls again at once: still counts as listening. */
const REPOLL_GRACE_MS = 3_000;

export type Answer =
  | { readonly kind: 'message'; readonly item: InboxItem }
  /** Nothing within one poll: ask again. */
  | { readonly kind: 'nothing' }
  /** Stop listening: the user typed in the terminal, the session ended, or a newer hook took over. */
  | { readonly kind: 'gone' };

export interface Listener {
  readonly wait: Promise<Answer>;
  /** The poll's connection closed: forget it without delivering anything. */
  stop(): void;
}

export type SendResult =
  | { readonly ok: true; readonly item: InboxItem; readonly delivered: boolean }
  | { readonly ok: false; readonly why: 'busy' };

/** How a message left the inbox, for the log. */
export type Outcome = 'delivered' | 'cancelled';

export interface Inbox {
  /** `id` from newMessageId(), so the log line can name it before the message exists. */
  send(session: string, text: string, id?: string): SendResult;
  /** Withdraws a waiting message; null if it was not waiting. */
  cancel(session: string, id: string): InboxItem | null;
  /**
   * A hook asks for this session's next message. `startedAt` is when that hook began: one that
   * started before the user last typed (or before a newer hook) is told to stop.
   */
  listen(session: string, startedAt: number, alive: () => boolean): Listener;
  /**
   * The user typed in the terminal: the waiting hook stops, and a waiting message is withdrawn
   * (the user took over; it must not wake the agent later).
   */
  hangUp(session: string): void;
  /** The session ended: stop listening and withdraw its waiting message. */
  endSession(session: string): void;
  view(session: string): Omit<InboxView, 'busy'>;
  closeAll(): void;
}

interface Waiter {
  readonly startedAt: number;
  readonly alive: () => boolean;
  readonly answer: (a: Answer) => void;
}

interface Box {
  readonly items: readonly InboxItem[];
  readonly waiter: Waiter | null;
  /** Hooks that started before this are stale. */
  readonly cutoff: number;
  /** When the last poll ended with "nothing yet" (the hook is about to ask again). */
  readonly repollAt: number | null;
}

export const newMessageId = (): string => randomBytes(12).toString('hex');

const EMPTY: Box = { items: [], waiter: null, cutoff: 0, repollAt: null };

const isActive = (b: Box) => b.waiter !== null || b.items.some((i) => i.status === 'waiting');

export function createInbox(opts: {
  now: () => number;
  pollMs: number;
  onChange?: (session: string) => void;
  onEnd?: (session: string, item: InboxItem, outcome: Outcome) => void;
}): Inbox {
  let boxes: ReadonlyMap<string, Box> = new Map();
  const box = (s: string): Box => boxes.get(s) ?? EMPTY;
  const put = (s: string, b: Box) => {
    let rest = [...boxes].filter(([k]) => k !== s);
    // Forget the oldest quiet sessions; never one with a waiting message or a listening hook.
    while (rest.length >= MAX_SESSIONS) {
      const quiet = rest.findIndex(([, x]) => !isActive(x));
      if (quiet < 0) break;
      rest = rest.filter((_, i) => i !== quiet);
    }
    boxes = new Map([...rest, [s, b]]);
  };
  const changed = (s: string) => opts.onChange?.(s);

  /** Replaces one item (by id) and keeps the history short. */
  const withItem = (b: Box, item: InboxItem): Box => {
    const items = b.items.some((i) => i.id === item.id)
      ? b.items.map((i) => (i.id === item.id ? item : i))
      : [...b.items, item];
    return { ...b, items: items.slice(-INBOX_HISTORY) };
  };
  const waitingOf = (b: Box) => b.items.find((i) => i.status === 'waiting') ?? null;

  const withdraw = (s: string, id: string): InboxItem | null => {
    const b = box(s);
    const hit = b.items.find((i) => i.id === id && i.status === 'waiting');
    if (!hit) return null;
    const gone: InboxItem = { ...hit, status: 'cancelled' };
    put(s, withItem(b, gone));
    opts.onEnd?.(s, gone, 'cancelled');
    changed(s);
    return gone;
  };

  /** Withdraws a message that waited too long (checked whenever the session is looked at). */
  const expire = (s: string) => {
    const w = waitingOf(box(s));
    if (w && opts.now() - w.at >= WAITING_TTL_MS) withdraw(s, w.id);
  };

  /** Ends the current poll of a session (if any) with this answer. */
  const release = (s: string, a: Answer, extra: Partial<Box> = {}) => {
    const b = box(s);
    put(s, { ...b, waiter: null, ...extra });
    b.waiter?.answer(a);
  };

  const deliver = (s: string, item: InboxItem): InboxItem => {
    const done: InboxItem = { ...item, status: 'delivered' };
    const b = box(s);
    put(s, { ...withItem(b, done), waiter: null, repollAt: null });
    opts.onEnd?.(s, done, 'delivered');
    b.waiter?.answer({ kind: 'message', item: done });
    changed(s);
    return done;
  };

  const gone = (): Listener => ({ wait: Promise.resolve({ kind: 'gone' }), stop: () => {} });

  /** Stops the listening hook; hooks that started before now are stale from here on. */
  const stopListening = (s: string) => {
    release(s, { kind: 'gone' }, { cutoff: opts.now() + 1, repollAt: null });
  };

  /** Withdraws the waiting message and stops the hook (recorded even before the first poll). */
  const takeOver = (s: string) => {
    const waiting = waitingOf(box(s));
    if (waiting) withdraw(s, waiting.id);
    stopListening(s);
    changed(s);
  };

  return {
    send(s, text, id = newMessageId()) {
      expire(s);
      const b = box(s);
      if (waitingOf(b)) return { ok: false, why: 'busy' };
      const item: InboxItem = { id, at: opts.now(), text, status: 'waiting' };
      put(s, withItem(b, item));
      if (b.waiter?.alive()) return { ok: true, item: deliver(s, item), delivered: true };
      changed(s);
      return { ok: true, item, delivered: false };
    },
    cancel: withdraw,
    listen(s, startedAt, alive) {
      expire(s);
      const b = box(s);
      if (startedAt < b.cutoff) return gone();
      // A newer hook (the agent finished another turn) replaces the older one.
      if (b.waiter) {
        if (startedAt < b.waiter.startedAt) return gone();
        release(s, { kind: 'gone' });
      }
      const waiting = waitingOf(box(s));
      // A poll whose connection already died never takes the message.
      if (waiting && !alive()) return gone();
      if (waiting) {
        const item = deliver(s, waiting);
        return { wait: Promise.resolve({ kind: 'message', item }), stop: () => {} };
      }
      let waiter: Waiter | null = null;
      const wait = new Promise<Answer>((resolve) => {
        const timer = setTimeout(() => {
          if (box(s).waiter !== waiter) return;
          release(s, { kind: 'nothing' }, { repollAt: opts.now() });
        }, opts.pollMs);
        timer.unref?.();
        waiter = {
          startedAt,
          alive,
          answer: (a) => {
            clearTimeout(timer);
            resolve(a);
          },
        };
        put(s, { ...box(s), waiter, repollAt: null });
      });
      changed(s);
      return {
        wait,
        stop: () => {
          if (box(s).waiter !== waiter) return;
          release(s, { kind: 'gone' });
          changed(s);
        },
      };
    },
    // The user took over in the terminal, or the session ended: the same clean-up.
    hangUp: (s) => takeOver(s),
    endSession: (s) => takeOver(s),
    view(s) {
      expire(s);
      const b = box(s);
      const t = opts.now();
      const repolling = b.repollAt !== null && t - b.repollAt < REPOLL_GRACE_MS;
      return { listening: (b.waiter?.alive() ?? false) || repolling, items: b.items };
    },
    closeAll() {
      for (const s of [...boxes.keys()]) {
        const waiting = waitingOf(box(s));
        if (waiting) withdraw(s, waiting.id);
        release(s, { kind: 'gone' });
      }
    },
  };
}
