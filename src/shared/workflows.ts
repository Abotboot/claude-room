/**
 * Workflow boards: when one main session runs many helper agents side by side (a fan-out), the
 * office puts up a board for that run. Folded from the hook events the office already gets
 * (SubagentStart / SubagentStop and helper tool events). Pure.
 */
import type { RoomEvent } from './events';

/** This many helpers busy, or started close together, under one session make a run. */
export const FANOUT_MIN = 3;
/** "Close together": started within this window. */
export const FANOUT_WINDOW_MS = 2 * 60_000;
/** A board stays up this long after its last helper finished. */
export const BOARD_LINGER_MS = 10 * 60_000;
/** A helper silent this long never finished: it counts as failed. */
export const HELPER_LOST_MS = 60 * 60_000;
/** How many finished helpers a board lists. */
export const BOARD_RECENT = 5;

export type HelperStatus = 'running' | 'done' | 'failed';

export interface WorkflowHelper {
  readonly agentId: string;
  readonly type: string;
  readonly startedAt: number;
  readonly lastAt: number;
  readonly endedAt: number | null;
  readonly status: HelperStatus;
  /**
   * Its latest tool call failed. A failed last probe (grep finding nothing) is normal, so this
   * only counts when the helper then stops with no final answer.
   */
  readonly lastFailed: boolean;
  /** The first line of its final answer, when the stop event had one (redacted upstream). */
  readonly result: string | null;
}

export interface WorkflowRun {
  readonly id: string;
  readonly sessionId: string;
  readonly project: string;
  readonly startedAt: number;
  readonly helpers: readonly WorkflowHelper[];
}

export interface WorkflowModel {
  readonly runs: readonly WorkflowRun[];
  /** Helpers not on a board (yet), per main session. */
  readonly waiting: Readonly<Record<string, readonly WorkflowHelper[]>>;
}

export interface BoardHelper {
  readonly type: string;
  readonly status: 'done' | 'failed';
  readonly result: string | null;
  readonly at: number;
}

/** What the office shows for one run. */
export interface WorkflowBoard {
  readonly id: string;
  readonly sessionId: string;
  readonly project: string;
  readonly startedAt: number;
  /** When the last helper finished; null while any still runs. */
  readonly endedAt: number | null;
  readonly done: number;
  readonly running: number;
  readonly failed: number;
  readonly total: number;
  /** The latest finished helpers, newest first. */
  readonly recent: readonly BoardHelper[];
}

export const emptyWorkflows = (): WorkflowModel => ({ runs: [], waiting: {} });

/** A helper's status at `now`: one silent for an hour is lost, so failed. */
export function helperStatus(h: WorkflowHelper, now: number): HelperStatus {
  return h.status === 'running' && now - h.lastAt >= HELPER_LOST_MS ? 'failed' : h.status;
}

/** When a finished helper ended; a lost one ended when it was given up on. */
const helperEnd = (h: WorkflowHelper): number => h.endedAt ?? h.lastAt + HELPER_LOST_MS;

/** When the run ended (its last helper finished), or null while one still runs. */
export function runEnd(run: WorkflowRun, now: number): number | null {
  if (run.helpers.some((h) => helperStatus(h, now) === 'running')) return null;
  return run.helpers.reduce((t, h) => Math.max(t, helperEnd(h)), run.startedAt);
}

/** Up on the wall: running, or ended less than 10 minutes ago. */
const isShown = (run: WorkflowRun, now: number): boolean => {
  const end = runEnd(run, now);
  return end === null || now - end < BOARD_LINGER_MS;
};

function newHelper(e: RoomEvent): WorkflowHelper {
  return {
    agentId: e.agentId ?? '',
    type: e.agentType ?? 'helper',
    startedAt: e.at,
    lastAt: e.at,
    endedAt: null,
    status: 'running',
    lastFailed: false,
    result: null,
  };
}

/** One helper event applied to that helper. Events after it finished change nothing. */
function stepHelper(h: WorkflowHelper, e: RoomEvent): WorkflowHelper {
  if (h.status !== 'running') return h;
  const type = h.type === 'helper' && e.agentType ? e.agentType : h.type;
  if (e.kind === 'subagent_stop')
    return {
      ...h,
      type,
      lastAt: e.at,
      endedAt: e.at,
      status: h.lastFailed && !e.message?.trim() ? 'failed' : 'done',
      result: e.message,
    };
  const lastFailed =
    e.kind === 'tool_fail'
      ? true
      : e.kind === 'tool_start' || e.kind === 'tool_end'
        ? false
        : h.lastFailed;
  return { ...h, type, lastAt: e.at, lastFailed };
}

const replaceAt = <T>(list: readonly T[], i: number, item: T): T[] =>
  list.map((x, k) => (k === i ? item : x));

/** The session's run that a new helper joins: still running, or ended under 10 minutes ago. */
function openRunIndex(m: WorkflowModel, sessionId: string, at: number): number {
  for (let i = m.runs.length - 1; i >= 0; i--) {
    const run = m.runs[i];
    if (run?.sessionId === sessionId) return isShown(run, at) ? i : -1;
  }
  return -1;
}

/** Waiting helpers that still count toward a fan-out at `at`. */
const stillCounts = (h: WorkflowHelper, at: number): boolean =>
  helperStatus(h, at) === 'running' || at - h.startedAt <= FANOUT_WINDOW_MS;

function withWaiting(
  m: WorkflowModel,
  sessionId: string,
  helpers: readonly WorkflowHelper[],
): WorkflowModel {
  const { [sessionId]: _old, ...rest } = m.waiting;
  return { ...m, waiting: helpers.length > 0 ? { ...rest, [sessionId]: helpers } : rest };
}

/** A helper the office has not seen yet: onto the open board, or waiting for a fan-out. */
function addHelper(m: WorkflowModel, e: RoomEvent): WorkflowModel {
  const helper = newHelper(e);
  const open = openRunIndex(m, e.sessionId, e.at);
  const run = m.runs[open];
  if (run)
    return { ...m, runs: replaceAt(m.runs, open, { ...run, helpers: [...run.helpers, helper] }) };
  const pool = [...(m.waiting[e.sessionId] ?? []).filter((h) => stillCounts(h, e.at)), helper];
  if (pool.length < FANOUT_MIN) return withWaiting(m, e.sessionId, pool);
  const startedAt = Math.min(...pool.map((h) => h.startedAt));
  const fresh: WorkflowRun = {
    id: `${e.sessionId}:${startedAt}`,
    sessionId: e.sessionId,
    project: e.project,
    startedAt,
    helpers: pool,
  };
  return { ...withWaiting(m, e.sessionId, []), runs: [...m.runs, fresh] };
}

/** Applies a helper's event to wherever that helper is: a run, the waiting pool, or new. */
function touchHelper(m: WorkflowModel, e: RoomEvent): WorkflowModel {
  const id = e.agentId;
  for (let i = m.runs.length - 1; i >= 0; i--) {
    const run = m.runs[i];
    const k = run?.sessionId === e.sessionId ? run.helpers.findIndex((h) => h.agentId === id) : -1;
    if (run && k >= 0) {
      const helpers = replaceAt(run.helpers, k, stepHelper(run.helpers[k] as WorkflowHelper, e));
      return { ...m, runs: replaceAt(m.runs, i, { ...run, helpers }) };
    }
  }
  const pool = m.waiting[e.sessionId] ?? [];
  const k = pool.findIndex((h) => h.agentId === id);
  if (k >= 0)
    return withWaiting(
      m,
      e.sessionId,
      replaceAt(pool, k, stepHelper(pool[k] as WorkflowHelper, e)),
    );
  // A stop for a helper never seen starting says nothing about a fan-out.
  return e.kind === 'subagent_stop' ? m : addHelper(m, e);
}

const failRunning = (h: WorkflowHelper, at: number): WorkflowHelper =>
  h.status === 'running' ? { ...h, status: 'failed', endedAt: at, lastAt: at } : h;

/** The main session went home: helpers still running never finished. */
function endSession(m: WorkflowModel, e: RoomEvent): WorkflowModel {
  const runs = m.runs.map((r) =>
    r.sessionId === e.sessionId ? { ...r, helpers: r.helpers.map((h) => failRunning(h, e.at)) } : r,
  );
  return withWaiting({ ...m, runs }, e.sessionId, []);
}

/** One hook event folded into the model. */
export function foldWorkflow(m: WorkflowModel, e: RoomEvent): WorkflowModel {
  if (e.agentId === null) return e.kind === 'session_end' ? endSession(m, e) : m;
  return touchHelper(m, e);
}

/** Drops boards that came down and helpers that no longer count (keeps memory small). */
export function pruneWorkflows(m: WorkflowModel, now: number): WorkflowModel {
  const runs = m.runs.filter((r) => isShown(r, now));
  const entries = Object.entries(m.waiting)
    .map(([s, list]) => [s, list.filter((h) => stillCounts(h, now))] as const)
    .filter(([, list]) => list.length > 0);
  const same =
    runs.length === m.runs.length &&
    entries.length === Object.keys(m.waiting).length &&
    entries.every(([s, list]) => list.length === m.waiting[s]?.length);
  return same ? m : { runs, waiting: Object.fromEntries(entries) };
}

function boardOf(run: WorkflowRun, now: number): WorkflowBoard {
  const status = run.helpers.map((h) => helperStatus(h, now));
  const count = (s: HelperStatus) => status.filter((x) => x === s).length;
  const recent = run.helpers
    .map((h, i) => ({ h, s: status[i] }))
    .filter((x): x is { h: WorkflowHelper; s: 'done' | 'failed' } => x.s !== 'running')
    .map(({ h, s }) => ({ type: h.type, status: s, result: h.result, at: helperEnd(h) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, BOARD_RECENT);
  return {
    id: run.id,
    sessionId: run.sessionId,
    project: run.project,
    startedAt: run.startedAt,
    endedAt: runEnd(run, now),
    done: count('done'),
    running: count('running'),
    failed: count('failed'),
    total: run.helpers.length,
    recent,
  };
}

/** The boards up now: running first, then newest. */
export function workflowBoards(m: WorkflowModel, now: number): WorkflowBoard[] {
  return m.runs
    .filter((r) => isShown(r, now))
    .map((r) => boardOf(r, now))
    .sort(
      (a, b) =>
        Number(a.endedAt !== null) - Number(b.endedAt !== null) || b.startedAt - a.startedAt,
    );
}

export interface WorkflowDay {
  readonly runs: number;
  readonly helpers: number;
}

/** How many helper runs a day of stored events had, and how many helpers they used. */
export function workflowDay(events: readonly RoomEvent[]): WorkflowDay {
  const m = events.reduce(foldWorkflow, emptyWorkflows());
  return { runs: m.runs.length, helpers: m.runs.reduce((n, r) => n + r.helpers.length, 0) };
}
