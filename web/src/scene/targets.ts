import type { Agent, RoomState } from '../../../src/shared/state';
import type { Layout, SpotKind, Tile } from './layout';

export type Pose =
  | 'sit-type'
  | 'sit-think'
  | 'sit-idle'
  | 'read'
  | 'terminal'
  | 'browse'
  | 'plan'
  | 'ask'
  | 'rest'
  | 'coffee'
  | 'error'
  | 'leave';

export interface Target {
  readonly tile: Tile;
  readonly pose: Pose;
  /** Urgent targets (boss, leaving) interrupt the current one right away. */
  readonly urgent: boolean;
}

type Want = { place: 'seat' | 'queue' | 'door' | SpotKind; pose: Pose };

export function wantFor(agent: Agent): Want {
  switch (agent.status) {
    case 'leaving':
      return { place: 'door', pose: 'leave' };
    case 'asking':
      return { place: 'queue', pose: 'ask' };
    case 'error':
      return { place: 'seat', pose: 'error' };
    case 'done':
      return { place: 'sofa', pose: 'rest' };
    case 'break':
      return { place: 'coffee', pose: 'coffee' };
    case 'idle':
      return { place: 'seat', pose: 'sit-idle' };
    case 'working':
      break;
  }
  switch (agent.activity?.kind) {
    case 'reading':
    case 'searching':
      return { place: 'bookshelf', pose: 'read' };
    case 'terminal':
      return { place: 'terminal', pose: 'terminal' };
    case 'browsing':
      return { place: 'window', pose: 'browse' };
    case 'planning':
      return { place: 'whiteboard', pose: 'plan' };
    case 'thinking':
      return { place: 'seat', pose: 'sit-think' };
    default:
      return { place: 'seat', pose: 'sit-type' };
  }
}

const tileKey = (t: Tile) => `${t.x},${t.y}`;

/** Decide where every agent should stand, without two agents sharing a spot. */
export function assignTargets(state: RoomState, layout: Layout): Map<string, Target> {
  const taken = new Set<string>();
  const result = new Map<string, Target>();
  const agents = Object.values(state.agents).sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );

  const pick = (spots: readonly Tile[], fallback: Tile): Tile => {
    const free = spots.find((s) => !taken.has(tileKey(s)));
    return free ?? fallback;
  };

  // Seats and queue first: they are fixed per agent.
  const queueTile = (a: Agent): Tile => {
    const i = state.bossQueue.indexOf(a.id);
    return layout.queue[Math.max(0, i)] ?? layout.queue[layout.queue.length - 1] ?? layout.door;
  };

  for (const a of agents) {
    const want = wantFor(a);
    let tile: Tile;
    if (want.place === 'door') tile = layout.door;
    else if (want.place === 'queue') tile = queueTile(a);
    else if (want.place === 'seat') {
      const desk = layout.desks[a.deskIndex];
      tile = desk ? desk.seat : pick(layout.spots.lounge, layout.door);
    } else tile = pick(layout.spots[want.place], pick(layout.spots.lounge, layout.door));
    if (want.place !== 'door') taken.add(tileKey(tile));
    result.set(a.id, {
      tile,
      pose: want.pose,
      urgent: want.place === 'queue' || want.place === 'door',
    });
  }
  return result;
}
