import type { Agent, RoomState } from '../../../src/shared/state';
import { noticeFor, waitKey } from './notify';

export interface Toast {
  readonly agentId: string;
  readonly key: string;
  readonly text: string;
}

/**
 * Which agents just started waiting for the boss. `seen` is null before the first state,
 * so waits that already existed when the page opened don't pop up all at once.
 */
export function newWaits(
  seen: ReadonlySet<string> | null,
  state: RoomState,
  privacy: boolean,
): { toasts: readonly Toast[]; seen: ReadonlySet<string> } {
  const waiting = state.bossQueue
    .map((id) => state.agents[id])
    .filter((a): a is Agent => a !== undefined && a.waitingSince !== null);
  const keys = new Set(waiting.map((a) => waitKey(a)));
  if (seen === null) return { toasts: [], seen: keys };
  const toasts = waiting
    .filter((a) => !seen.has(waitKey(a)))
    .map((a) => ({ agentId: a.id, key: waitKey(a), text: noticeFor(a, privacy).body }));
  return { toasts, seen: keys };
}
