/**
 * The arcade pauses itself when an agent needs you: someone in the boss queue waiting for an
 * answer (an approval or a question). Names only; never what was asked. Pure.
 */
import type { RoomState } from '../../../../src/shared/state';

export interface Waiting {
  readonly id: string;
  readonly name: string;
  /** Changes with each new wait, so the same agent asking again pauses again. */
  readonly key: string;
  /** When this wait began. */
  readonly since: number;
}

/** Everyone waiting for you, in queue order. */
export function waitingAgents(state: RoomState | null): readonly Waiting[] {
  if (!state) return [];
  return state.bossQueue.flatMap((id) => {
    const a = state.agents[id];
    if (!a || a.waitingSince === null) return [];
    return [{ id, name: a.name, key: `${id}:${a.waitingSince}`, since: a.waitingSince }];
  });
}

/** The first agent waiting for you, in queue order, or null. */
export const waitingAgent = (state: RoomState | null): Waiting | null =>
  waitingAgents(state)[0] ?? null;

/** The agent who asked most recently (the later one in the queue on a tie), or null. */
export const newestWaiting = (list: readonly Waiting[]): Waiting | null =>
  list.reduce<Waiting | null>((n, w) => (n === null || w.since >= n.since ? w : n), null);

/** A wait not seen before: pause the game and say so. */
export const isNewWait = (w: Waiting | null, seen: ReadonlySet<string>): w is Waiting =>
  w !== null && !seen.has(w.key);

/** Every wait not seen before. */
export const newWaits = (list: readonly Waiting[], seen: ReadonlySet<string>): readonly Waiting[] =>
  list.filter((w) => isNewWait(w, seen));

/** Names the newest agent, and how many others are waiting too. */
export const bannerText = (w: Waiting, others = 0): string =>
  others > 0 ? `${w.name} needs you. +${others} more` : `${w.name} needs you.`;
