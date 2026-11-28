import type { Agent, RoomState } from '../../../src/shared/state';

/**
 * Rooms per project: a pure client-side view of the shared RoomState.
 * "All" is the whole office as the server sees it; a project room shows only that
 * project's agents, seated at desks 1..n among themselves. The boss desk is shared,
 * so every room keeps the full boss queue and shows askers from other rooms as guests.
 */

/** Project names are path base names, so they can never be "/". */
export const ALL_ROOMS = '/';

export interface RoomSummary {
  readonly id: string;
  readonly label: string;
  /** Agents in the room (not counting ones on their way out). */
  readonly count: number;
  /** Agents from this room waiting at the boss desk. */
  readonly waiting: number;
}

export interface RoomView {
  readonly room: string;
  readonly state: RoomState;
  /** Agents from other rooms that are only here because they wait in the boss queue. */
  readonly guests: ReadonlySet<string>;
}

const present = (state: RoomState): Agent[] =>
  Object.values(state.agents).filter((a) => a.status !== 'leaving');

const summarize = (id: string, label: string, agents: Agent[], queue: readonly string[]) => ({
  id,
  label,
  count: agents.length,
  waiting: agents.filter((a) => queue.includes(a.id)).length,
});

export function roomSummaries(state: RoomState): RoomSummary[] {
  const agents = present(state);
  const projects = [...new Set(agents.map((a) => a.project))].sort((a, b) => a.localeCompare(b));
  return [
    summarize(ALL_ROOMS, 'All', agents, state.bossQueue),
    ...projects.map((p) =>
      summarize(
        p,
        p,
        agents.filter((a) => a.project === p),
        state.bossQueue,
      ),
    ),
  ];
}

/** The selected room if it still has agents, otherwise All. */
export function resolveRoom(state: RoomState, selected: string): string {
  if (selected === ALL_ROOMS) return ALL_ROOMS;
  return present(state).some((a) => a.project === selected) ? selected : ALL_ROOMS;
}

/**
 * Desks 0..deskCount-1 for the given agents, first come first served. Agents keep a
 * desk they had before (so nobody shuffles when someone leaves); the rest get -1 (lounge).
 */
export function assignRoomDesks(
  agents: ReadonlyArray<Pick<Agent, 'id' | 'createdAt'>>,
  deskCount: number,
  previous: ReadonlyMap<string, number>,
): Map<string, number> {
  const ordered = [...agents].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const kept = new Map<string, number>();
  for (const a of ordered) {
    const desk = previous.get(a.id);
    const valid = desk !== undefined && desk >= 0 && desk < deskCount;
    if (valid && ![...kept.values()].includes(desk)) kept.set(a.id, desk);
  }
  const used = new Set(kept.values());
  const free = Array.from({ length: Math.max(0, deskCount) }, (_, i) => i).filter(
    (i) => !used.has(i),
  );
  const fresh = ordered.filter((a) => !kept.has(a.id));
  return new Map(
    ordered.map((a) => [a.id, kept.get(a.id) ?? free[fresh.indexOf(a)] ?? -1] as const),
  );
}

export function roomView(state: RoomState, room: string, previous?: RoomView): RoomView {
  if (room === ALL_ROOMS) return { room, state, guests: new Set() };
  const members = Object.values(state.agents).filter((a) => a.project === room);
  const prevDesks =
    previous?.room === room
      ? new Map(Object.values(previous.state.agents).map((a) => [a.id, a.deskIndex] as const))
      : new Map<string, number>();
  const desks = assignRoomDesks(members, state.deskCount, prevDesks);
  const guests = state.bossQueue.flatMap((id) => {
    const a = state.agents[id];
    return a && a.project !== room ? [a] : [];
  });
  const agents = Object.fromEntries([
    ...members.map((a) => [a.id, { ...a, deskIndex: desks.get(a.id) ?? -1 }] as const),
    ...guests.map((a) => [a.id, { ...a, deskIndex: -1 }] as const),
  ]);
  return { room, state: { ...state, agents }, guests: new Set(guests.map((a) => a.id)) };
}

/** The room's own agents, without guests from other rooms (for the tasks panel and whiteboard). */
export function roomMembers(view: RoomView): RoomState {
  if (view.guests.size === 0) return view.state;
  const agents = Object.fromEntries(
    Object.entries(view.state.agents).filter(([id]) => !view.guests.has(id)),
  );
  return { ...view.state, agents };
}
