/**
 * Stuck detector: notices an agent going in circles, from real events only. Pure.
 *
 * Three rules, each over the agent's own recent events:
 * - the same command (or tool target) fails FAIL_REPEAT times within WINDOW_MS;
 * - the same file is edited EDIT_REPEAT times within WINDOW_MS, with failures in between;
 * - the agent is working but nothing new has happened for QUIET_MS, and no tool is running.
 *
 * Commands and files are compared by short hashes. The one short label kept for the "why" line
 * is the activity label (already redacted and capped); privacy views drop it (see privacy.ts).
 */
import type { RoomEvent } from './events';
import type { AgentStatus } from './state';
import { stuckText, type StuckReason } from './stuck-text';

export type { StuckReason } from './stuck-text';

/** The same failure this many times within WINDOW_MS. */
export const FAIL_REPEAT = 3;
/** The same file edited this many times within WINDOW_MS ... */
export const EDIT_REPEAT = 6;
/** ... with at least this many failures between those edits. */
export const EDIT_FAILS = 2;
/** How far back the repeat rules look. */
export const WINDOW_MS = 10 * 60_000;
/** Working with no new event for this long (and no tool still running). */
export const QUIET_MS = 10 * 60_000;
/** Kept for older callers: the repeat window. */
export const FAIL_WINDOW_MS = WINDOW_MS;

export interface Watch {
  /** Hash of the command or tool target that failed last. */
  readonly failKey: string | null;
  /** Its short label ("npm test"), for the "why" line. Null in privacy views. */
  readonly failLabel: string | null;
  /** When that same target failed, newest last. */
  readonly failTimes: readonly number[];
  /** Hash of the file edited last. */
  readonly editKey: string | null;
  /** Its file name, for the "why" line. Null in privacy views. */
  readonly editLabel: string | null;
  /** When that same file was edited, newest last. */
  readonly editTimes: readonly number[];
  /** When any tool failed lately (for "failures in between" edits). */
  readonly anyFails: readonly number[];
  /** When this agent's last event arrived. */
  readonly lastAt: number;
  /** Tools started and not finished yet. */
  readonly running: number;
  /** When the agent started waiting for your answer, or null. */
  readonly askAt: number | null;
  /**
   * The turn ended without a Stop (you pressed Esc) and Claude Code said it is waiting for
   * your next task. Waiting for you is never stuck; the next event clears it.
   */
  readonly idle: boolean;
}

export interface Stuck {
  readonly reason: StuckReason;
  /** Why, in plain words ("npm test failed 4 times in 6 minutes"). */
  readonly text: string;
  /** The same without commands or file names, for privacy mode and the phone. */
  readonly plain: string;
}

const KEEP = 20;

export const freshWatch = (at: number): Watch => ({
  failKey: null,
  failLabel: null,
  failTimes: [],
  editKey: null,
  editLabel: null,
  editTimes: [],
  anyFails: [],
  lastAt: at,
  running: 0,
  askAt: null,
  idle: false,
});

/** The agent asks you something: the wait is yours, not its. */
export const pauseWatch = (w: Watch, at: number): Watch =>
  w.askAt === null ? { ...w, askAt: at } : w;

/** You answered: the quiet clock starts again from your answer. */
export function resumeWatch(w: Watch, at: number): Watch {
  if (w.askAt === null) return w;
  return { ...w, askAt: null, lastAt: Math.max(w.lastAt, at) };
}

/** Drops the labels: what privacy views and the phone get. */
export const privateWatch = (w: Watch): Watch =>
  w.failLabel === null && w.editLabel === null ? w : { ...w, failLabel: null, editLabel: null };

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const GOOD_EFFECTS = new Set(['tests_pass', 'build_ok', 'commit', 'push', 'party']);
const RESETS = new Set(['prompt', 'session_start', 'stop']);

const recent = (times: readonly number[], now: number): number[] =>
  times.filter((t) => now - t <= WINDOW_MS);

/** "$ npm test" → "npm test"; a description ("Run unit tests") stays as it is. */
const targetOf = (e: RoomEvent): string => (e.activity?.label ?? '').replace(/^\$\s*/, '');
/** "Editing auth.ts" → "auth.ts". */
const fileOf = (e: RoomEvent): string => (e.activity?.label ?? '').replace(/^\S+\s+/, '');
const keyOf = (e: RoomEvent): string => hash(`${e.activity?.tool ?? ''}|${targetOf(e)}`);

const clearFails = (w: Watch): Watch => ({ ...w, failKey: null, failLabel: null, failTimes: [] });
const clearEdits = (w: Watch): Watch => ({ ...w, editKey: null, editLabel: null, editTimes: [] });

function onFail(w: Watch, e: RoomEvent): Watch {
  const key = keyOf(e);
  const same = key === w.failKey ? recent(w.failTimes, e.at) : [];
  return {
    ...w,
    failKey: key,
    failLabel: targetOf(e) || null,
    failTimes: [...same, e.at].slice(-KEEP),
    anyFails: [...recent(w.anyFails, e.at), e.at].slice(-KEEP),
  };
}

function onEdit(w: Watch, e: RoomEvent): Watch {
  const key = hash(fileOf(e));
  const same = key === w.editKey ? recent(w.editTimes, e.at) : [];
  return {
    ...w,
    editKey: key,
    editLabel: fileOf(e) || null,
    editTimes: [...same, e.at].slice(-KEEP),
  };
}

/** A tool finished well: the same command passing, or a passing test run, build or commit. */
function onEnd(w: Watch, e: RoomEvent): Watch {
  const good = !!e.effect && GOOD_EFFECTS.has(e.effect.kind);
  if (good) return clearEdits(clearFails(w));
  return keyOf(e) === w.failKey ? clearFails(w) : w;
}

/** Updates the watch with one event. `todoDone`: this event moved a todo into Done. */
export function observe(w: Watch, e: RoomEvent, todoDone: boolean): Watch {
  // A new task from you, a fresh session or a finished turn starts a clean slate.
  if (RESETS.has(e.kind)) return { ...freshWatch(e.at), askAt: w.askAt };
  // "Waiting for your input": the agent is idle, not quiet. Its running count is stale too
  // (an interrupted tool never ends), so it starts over.
  if (e.kind === 'idle_prompt') return { ...w, lastAt: e.at, running: 0, idle: true };
  const seen: Watch = { ...w, lastAt: e.at, idle: false };
  const base = todoDone ? clearEdits(clearFails(seen)) : seen;
  switch (e.kind) {
    case 'tool_start': {
      const started = { ...base, running: base.running + 1 };
      return EDIT_TOOLS.has(e.activity?.tool ?? '') ? onEdit(started, e) : started;
    }
    case 'tool_end':
      return onEnd({ ...base, running: Math.max(0, base.running - 1) }, e);
    case 'tool_fail':
      return onFail({ ...base, running: Math.max(0, base.running - 1) }, e);
    default:
      return base;
  }
}

/** Failures that fall between the first and the last of these edits. */
function failsBetween(edits: readonly number[], fails: readonly number[]): number {
  const first = edits[0];
  const last = edits[edits.length - 1];
  if (first === undefined || last === undefined) return 0;
  return fails.filter((t) => t > first && t < last).length;
}

const spanOf = (times: readonly number[]): number =>
  (times[times.length - 1] ?? 0) - (times[0] ?? 0);

export interface StuckContext {
  readonly status: AgentStatus;
  readonly now: number;
  /** A main agent whose helpers are still at work is waiting on them, not stuck. */
  readonly waitingOnHelpers?: boolean;
}

/** Why the agent looks stuck right now, or null. Only while it works. */
export function stuckOf(w: Watch, ctx: StuckContext): Stuck | null {
  const { status, now } = ctx;
  if (status !== 'working' && status !== 'error') return null;
  if (w.askAt !== null || w.idle) return null;
  const fails = recent(w.failTimes, now);
  if (fails.length >= FAIL_REPEAT)
    return stuckText('same-error', fails.length, spanOf(fails), w.failLabel);
  const edits = recent(w.editTimes, now);
  if (edits.length >= EDIT_REPEAT && failsBetween(edits, w.anyFails) >= EDIT_FAILS)
    return stuckText('edit-loop', edits.length, spanOf(edits), w.editLabel);
  const quiet = now - w.lastAt;
  if (w.running === 0 && !ctx.waitingOnHelpers && quiet >= QUIET_MS)
    return stuckText('quiet', 0, quiet, null);
  return null;
}
