/** Idle moments: an agent idle at its desk for a while takes a short break somewhere. Pure. */
import type { Agent } from '../../../src/shared/state';
import { quirkOf } from '../../../src/shared/personality';
import type { SpotKind } from './layout';
import type { Pose } from './targets';

/** Idle this long before the first break. */
export const IDLE_WANDER_MS = 45_000;
/** Each choice (stay or go somewhere) lasts this long. */
export const WANDER_SLOT_MS = 75_000;

const BREAKS: readonly { place: SpotKind; pose: Pose }[] = [
  { place: 'coffee', pose: 'coffee' },
  { place: 'window', pose: 'browse' },
  { place: 'bookshelf', pose: 'read' },
  { place: 'sofa', pose: 'rest' },
];

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * Where an idle agent spends this moment, or null to stay at the desk. Each agent and time
 * slot gets its own pick, so the room never loops in step; about half the time is desk time.
 */
export function idleWander(
  agent: Pick<Agent, 'id' | 'status' | 'updatedAt' | 'parentId'> & { project?: string },
  now: number,
  enabled: boolean,
): { place: SpotKind; pose: Pose } | null {
  if (!enabled || agent.status !== 'idle' || agent.parentId !== null) return null;
  const idle = now - agent.updatedAt;
  if (idle < IDLE_WANDER_MS) return null;
  const slot = Math.floor((idle - IDLE_WANDER_MS) / WANDER_SLOT_MS);
  const roll = hash(`${agent.id}:${slot}`) % 8;
  if (roll < 4) return null;
  // Half the breaks go to the worker's favourite spot (its quirk); the rest stay varied.
  const favourite = BREAKS.find((b) => b.place === quirkOf(agent.project ?? agent.id).favourite);
  if (roll < 6 && favourite) return favourite;
  return BREAKS[hash(`${agent.id}:${slot}:spot`) % BREAKS.length] ?? null;
}
