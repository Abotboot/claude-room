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
}

/** The first agent waiting for you, in queue order, or null. */
export function waitingAgent(state: RoomState | null): Waiting | null {
  if (!state) return null;
  for (const id of state.bossQueue) {
    const a = state.agents[id];
    if (a && a.waitingSince !== null) return { id, name: a.name, key: `${id}:${a.waitingSince}` };
  }
  return null;
}

/** A wait not seen before: pause the game and say so. */
export const isNewWait = (w: Waiting | null, seen: ReadonlySet<string>): w is Waiting =>
  w !== null && !seen.has(w.key);

export const bannerText = (w: Waiting): string => `${w.name} needs you.`;
