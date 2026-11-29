/**
 * Today from the stored event history, for the clock, door and coffee machine cards: when work
 * started and stopped, how long agents were at it, who came in and who left. Pure.
 */
import { codeName, hideName } from '../../../src/shared/anonymize';
import type { RoomEvent } from '../../../src/shared/events';
import { createRoom, reduce, tick } from '../../../src/shared/reducer';
import type { RoomState } from '../../../src/shared/state';

export interface Visit {
  readonly name: string;
  /** The agent's project, so its name can be hidden later (never shown on its own). */
  readonly project: string;
  readonly at: number;
  /** A helper (subagent) rather than a main session. */
  readonly helper: boolean;
}

export interface DaySummary {
  readonly firstAt: number | null;
  readonly lastAt: number | null;
  /** Minutes in which an agent did something (prompt or tool), as milliseconds. */
  readonly activeMs: number;
  readonly arrivals: readonly Visit[];
  readonly departures: readonly Visit[];
  /** Context compactions: the agent's coffee break. */
  readonly coffeeBreaks: number;
}

const MINUTE_MS = 60_000;
const ACTIVE_KINDS = new Set(['prompt', 'tool_start', 'tool_end', 'tool_fail']);

const step = (state: RoomState, e: RoomEvent): RoomState => reduce(tick(state, e.at), e);

/** Who walked in and out, by watching agents appear in and leave the replayed room. */
function visits(events: readonly RoomEvent[]) {
  let state = createRoom();
  const arrivals: Visit[] = [];
  const departures: Visit[] = [];
  for (const e of events) {
    const next = step(state, e);
    for (const [id, a] of Object.entries(next.agents)) {
      const before = state.agents[id];
      const visit = { name: a.name, project: a.project, at: e.at, helper: a.parentId !== null };
      if (!before) arrivals.push(visit);
      if (a.status === 'leaving' && before?.status !== 'leaving') departures.push(visit);
    }
    state = next;
  }
  return { arrivals, departures };
}

/**
 * Events must be sorted by time (as /api/events returns them). Names are kept as they are, so
 * the summary can be cached once and shown with or without project names (see `namedDay`).
 */
export function daySummary(events: readonly RoomEvent[]): DaySummary {
  const minutes = new Set(
    events.filter((e) => ACTIVE_KINDS.has(e.kind)).map((e) => Math.floor(e.at / MINUTE_MS)),
  );
  return {
    firstAt: events[0]?.at ?? null,
    lastAt: events[events.length - 1]?.at ?? null,
    activeMs: minutes.size * MINUTE_MS,
    ...visits(events),
    coffeeBreaks: events.filter((e) => e.kind === 'compact').length,
  };
}

const hideVisit = (v: Visit): Visit => ({
  ...v,
  name: hideName(v.name, v.project),
  project: codeName(v.project),
});

/** The summary as this page may show it right now: with project names hidden when asked. */
export function namedDay(summary: DaySummary, hideNames: boolean): DaySummary {
  if (!hideNames) return summary;
  return {
    ...summary,
    arrivals: summary.arrivals.map(hideVisit),
    departures: summary.departures.map(hideVisit),
  };
}
