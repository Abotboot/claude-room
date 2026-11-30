/**
 * Day stats wall: pure numbers for one day of stored room events (see /api/events).
 * Events must be sorted by time, as the event store returns them.
 */
import type { RoomEvent } from './events';
import { createRoom, reduce, tick } from './reducer';
import type { RoomState } from './state';
import { workflowDay, type WorkflowDay } from './workflows';

export interface BossStats {
  /** Times an agent walked to the boss desk (a repeat ask while waiting is the same visit). */
  readonly visits: number;
  /** Visits that ended with the agent going back to work (or leaving). */
  readonly answered: number;
  readonly avgWaitMs: number | null;
  readonly longestWaitMs: number | null;
}

export interface BusiestAgent {
  readonly name: string;
  readonly project: string;
  readonly tools: number;
}

export interface DayStats {
  readonly events: number;
  readonly toolCalls: number;
  /** Distinct files edited or written successfully (by project folder and file name). */
  readonly filesChanged: number;
  readonly tests: { readonly pass: number; readonly fail: number };
  readonly commits: number;
  readonly pushes: number;
  readonly boss: BossStats;
  readonly busiest: BusiestAgent | null;
  /** Tool calls per local hour, 24 cells. */
  readonly hourly: readonly number[];
  /** Helper runs (workflow boards) and the helpers they used. */
  readonly workflows: WorkflowDay;
}

export const HOURS = 24;
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
/** Labels look like "Editing auth.ts" / "Writing a.md"; "… a file" means no path was given. */
const FILE_LABEL = /^(?:Editing|Writing) (.+)$/;

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Key of the file a successful edit touched, or null. Stored events keep only the file's
 * name (no full path), so the key is the project folder plus that name.
 */
export function changedFileKey(e: RoomEvent): string | null {
  const tool = e.activity?.tool;
  if (e.kind !== 'tool_end' || !tool || !EDIT_TOOLS.has(tool)) return null;
  const name = FILE_LABEL.exec(e.activity?.label ?? '')?.[1];
  return name && name !== 'a file' ? `${e.cwd}\u0000${name}` : null;
}

const agentKey = (e: RoomEvent): string =>
  e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId;

/** Same step the live server and replay use: time cleanup, then the event. */
const step = (state: RoomState, e: RoomEvent): RoomState => reduce(tick(state, e.at), e);

interface Waits {
  readonly visits: number;
  readonly done: readonly number[];
}

/** Boss waits that started or ended between two room states, at time `at`. */
function trackWaits(w: Waits, prev: RoomState, next: RoomState, at: number): Waits {
  const ended = prev.bossQueue.flatMap((id) => {
    const before = prev.agents[id];
    const after = next.agents[id];
    // An agent dropped by the time-based cleanup was abandoned, not answered.
    if (!after || after.waitingSince !== null || before?.waitingSince == null) return [];
    return [at - before.waitingSince];
  });
  const started = next.bossQueue.filter((id) => !prev.bossQueue.includes(id)).length;
  return { visits: w.visits + started, done: [...w.done, ...ended] };
}

function bossStats(w: Waits): BossStats {
  const answered = w.done.length;
  const total = w.done.reduce((a, b) => a + b, 0);
  return {
    visits: w.visits,
    answered,
    avgWaitMs: answered ? total / answered : null,
    longestWaitMs: answered ? Math.max(...w.done) : null,
  };
}

function busiestOf(
  tools: ReadonlyMap<string, number>,
  names: ReadonlyMap<string, { name: string; project: string }>,
): BusiestAgent | null {
  let best: BusiestAgent | null = null;
  for (const [id, n] of tools) {
    const who = names.get(id);
    if (who && (!best || n > best.tools)) best = { ...who, tools: n };
  }
  return best;
}

const effectCount = (events: readonly RoomEvent[], kind: string): number =>
  events.filter((e) => e.effect?.kind === kind).length;

export function dayStats(events: readonly RoomEvent[]): DayStats {
  let state = createRoom();
  let waits: Waits = { visits: 0, done: [] };
  const files = new Set<string>();
  const tools = new Map<string, number>();
  const names = new Map<string, { name: string; project: string }>();
  const hourly = Array.from({ length: HOURS }, () => 0);

  for (const e of events) {
    const next = step(state, e);
    waits = trackWaits(waits, state, next, e.at);
    state = next;
    const file = changedFileKey(e);
    if (file) files.add(file);
    if (e.kind !== 'tool_start') continue;
    const id = agentKey(e);
    tools.set(id, (tools.get(id) ?? 0) + 1);
    const agent = state.agents[id];
    if (agent && !names.has(id)) names.set(id, { name: agent.name, project: agent.project });
    const hour = new Date(e.at).getHours();
    hourly[hour] = (hourly[hour] ?? 0) + 1;
  }

  return {
    events: events.length,
    toolCalls: events.filter((e) => e.kind === 'tool_start').length,
    filesChanged: files.size,
    tests: { pass: effectCount(events, 'tests_pass'), fail: effectCount(events, 'tests_fail') },
    commits: effectCount(events, 'commit'),
    pushes: effectCount(events, 'push'),
    boss: bossStats(waits),
    busiest: busiestOf(tools, names),
    hourly,
    workflows: workflowDay(events),
  };
}

/** Heatmap shade 0..4 for an hour's count, relative to the busiest hour. */
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Short duration for a stat tile: 42s, 1m 05s, 1h 02m. */
export function formatWait(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '–';
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${pad(s % 60)}s`;
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}
