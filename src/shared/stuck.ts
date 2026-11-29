/**
 * Stuck detector: notices an agent going in circles, from real events only. Pure. Commands
 * and errors are kept as short hashes, never as text.
 */
import type { RoomEvent } from './events';
import type { AgentStatus } from './state';

/** The same failure this many times within FAIL_WINDOW_MS. */
export const FAIL_REPEAT = 3;
export const FAIL_WINDOW_MS = 10 * 60_000;
/** The same command this many times in a row, with no file edit in between. */
export const CIRCLE_RUNS = 5;
/** Working this long with nothing finished. */
export const NO_PROGRESS_MS = 15 * 60_000;

export interface Watch {
  readonly failKey: string | null;
  readonly failTimes: readonly number[];
  readonly cmdKey: string | null;
  readonly cmdRuns: number;
  readonly progressAt: number;
}

export type StuckReason = 'same-error' | 'circles' | 'no-progress';

export interface Stuck {
  readonly reason: StuckReason;
  readonly text: string;
}

export const freshWatch = (at: number): Watch => ({
  failKey: null,
  failTimes: [],
  cmdKey: null,
  cmdRuns: 0,
  progressAt: at,
});

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const GOOD_EFFECTS = new Set(['tests_pass', 'build_ok', 'commit', 'push', 'party']);

/** A step forward: a saved file, passing tests, a build, a commit, a finished todo. */
function isProgress(e: RoomEvent, todoDone: boolean): boolean {
  if (todoDone) return true;
  if (e.kind === 'tool_end' && EDIT_TOOLS.has(e.activity?.tool ?? '')) return true;
  return e.kind === 'tool_end' && !!e.effect && GOOD_EFFECTS.has(e.effect.kind);
}

const keyOf = (e: RoomEvent): string =>
  hash(`${e.activity?.tool ?? ''}|${e.activity?.label ?? ''}`);

/** Updates the watch with one event. `todoDone`: this event moved a todo into Done. */
export function observe(w: Watch, e: RoomEvent, todoDone: boolean): Watch {
  // A new task from you starts a clean slate.
  if (e.kind === 'prompt') return freshWatch(e.at);
  if (isProgress(e, todoDone)) return { ...w, failKey: null, failTimes: [], progressAt: e.at };
  if (e.kind === 'tool_fail') {
    const key = keyOf(e);
    const recent = key === w.failKey ? w.failTimes.filter((t) => e.at - t <= FAIL_WINDOW_MS) : [];
    return { ...w, failKey: key, failTimes: [...recent, e.at].slice(-FAIL_REPEAT * 2) };
  }
  if (e.kind !== 'tool_start') return w;
  const tool = e.activity?.tool ?? '';
  // Changing a file between runs is a normal fix loop, not going in circles.
  if (EDIT_TOOLS.has(tool)) return { ...w, cmdKey: null, cmdRuns: 0 };
  if (tool !== 'Bash') return w;
  const key = keyOf(e);
  return { ...w, cmdKey: key, cmdRuns: key === w.cmdKey ? w.cmdRuns + 1 : 1 };
}

/** Why the agent looks stuck right now, or null. Only while it works. */
export function stuckOf(w: Watch, status: AgentStatus, now: number): Stuck | null {
  if (status !== 'working' && status !== 'error') return null;
  const fails = w.failTimes.filter((t) => now - t <= FAIL_WINDOW_MS).length;
  if (fails >= FAIL_REPEAT)
    return { reason: 'same-error', text: `Hit the same error ${fails} times` };
  if (w.cmdRuns >= CIRCLE_RUNS)
    return { reason: 'circles', text: `Ran the same command ${w.cmdRuns} times in a row` };
  if (status === 'working' && now - w.progressAt >= NO_PROGRESS_MS)
    return {
      reason: 'no-progress',
      text: `No progress for ${Math.floor((now - w.progressAt) / 60_000)} minutes`,
    };
  return null;
}
