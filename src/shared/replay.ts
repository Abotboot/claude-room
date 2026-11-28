import type { RoomEvent } from './events';
import { toLogEntry, type LogEntry } from './log';
import { createRoom, reduce, tick } from './reducer';
import type { RoomState } from './state';

/**
 * Replay: the same pure reducer the live server uses, folded over stored events.
 * Events must be sorted by time (the event store returns them that way).
 */

/** Live step: the server runs tick() on a timer and reduce() per event. */
const step = (state: RoomState, e: RoomEvent): RoomState => reduce(tick(state, e.at), e);

export interface ReplayCursor {
  readonly state: RoomState;
  /** Number of events already applied. */
  readonly index: number;
  readonly at: number;
}

export const startReplay = (deskCount?: number): ReplayCursor => ({
  state: createRoom(deskCount),
  index: 0,
  at: Number.NEGATIVE_INFINITY,
});

/** Moves the cursor to time t. Forward is incremental; backward starts over. */
export function advanceReplay(
  cursor: ReplayCursor,
  events: readonly RoomEvent[],
  t: number,
): ReplayCursor {
  const from = t < cursor.at ? startReplay(cursor.state.deskCount) : cursor;
  let state = from.state;
  let index = from.index;
  for (; index < events.length; index++) {
    const e = events[index] as RoomEvent;
    if (e.at > t) break;
    state = step(state, e);
  }
  // Time-based cleanup only once something happened, so an empty room stays pristine.
  return { state: index > 0 ? tick(state, t) : state, index, at: t };
}

/** Room state at time t, built from scratch. */
export const replayState = (events: readonly RoomEvent[], t: number, deskCount?: number) =>
  advanceReplay(startReplay(deskCount), events, t).state;

export type MarkerKind = 'boss' | 'error' | 'commit';

export interface Marker {
  readonly at: number;
  readonly kind: MarkerKind;
  readonly label: string;
}

const COMMIT = /\bcommit/i;

function markerOf(e: RoomEvent): Marker | null {
  if (e.kind === 'needs_boss') return { at: e.at, kind: 'boss', label: e.message ?? 'Boss visit' };
  if (e.kind === 'tool_fail')
    return { at: e.at, kind: 'error', label: `Failed: ${e.activity?.label ?? 'a step'}` };
  if (e.kind === 'tool_start' && e.activity?.kind === 'terminal' && COMMIT.test(e.activity.label))
    return { at: e.at, kind: 'commit', label: e.activity.label };
  return null;
}

/** Timeline markers: boss visits, errors and commits. */
export const markersOf = (events: readonly RoomEvent[]): Marker[] =>
  events.flatMap((e) => {
    const m = markerOf(e);
    return m ? [m] : [];
  });

/** Activity log as it looked at time t (oldest first, at most `limit` entries). */
export function logUntil(events: readonly RoomEvent[], t: number, limit: number): LogEntry[] {
  const out: LogEntry[] = [];
  let state = createRoom();
  for (const e of events) {
    if (e.at > t) break;
    state = step(state, e);
    const entry = toLogEntry(e, state);
    if (entry) out.push(entry);
  }
  return out.slice(-limit);
}

const someoneIn = (s: RoomState): boolean =>
  Object.values(s.agents).some((a) => a.status !== 'leaving');

/**
 * Where replay opens: the first event after which someone is in the office, so it never
 * opens on an empty room. Falls back to the first event, or `from` when nothing was stored.
 */
export function replayStartAt(events: readonly RoomEvent[], from: number): number {
  let cursor = startReplay();
  for (const e of events) {
    cursor = advanceReplay(cursor, events, e.at);
    if (someoneIn(cursor.state)) return e.at;
  }
  return events[0]?.at ?? from;
}
