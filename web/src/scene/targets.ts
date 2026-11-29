import type { Agent, RoomState } from '../../../src/shared/state';
import type { Layout, Point, SpotKind } from './layout';
import { idleWander } from './wander';
import { commandKind, type CommandKind } from '../../../src/shared/celebrations';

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
  | 'nap'
  | 'coffee'
  | 'error'
  | 'leave'
  /** Standing next to the senior for a subagent hand-off. */
  | 'handoff';

export interface Target {
  readonly point: Point;
  /** Seated poses are drawn lower, behind the desk. */
  readonly seated: boolean;
  readonly pose: Pose;
  /** Urgent targets (boss, leaving) interrupt the current one right away. */
  readonly urgent: boolean;
}

type Want = { place: 'seat' | 'queue' | 'door' | SpotKind; pose: Pose };

/** Commands that run something (tests, builds, installs, git sync) are worth the walk. */
const RACK_KINDS: ReadonlySet<CommandKind> = new Set([
  'tests',
  'build',
  'install',
  'push',
  'pull',
  'merge',
]);

/**
 * Everyday shell commands (git status, ls, cd …) are typed at the desk; only commands that run
 * something send the agent to the server rack. With no command known (privacy), stay seated.
 */
function goesToRack(agent: Agent): boolean {
  if (agent.detail?.kind !== 'bash') return false;
  const kind = commandKind(agent.detail.command);
  return kind !== null && RACK_KINDS.has(kind);
}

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
    case 'lounging':
      return { place: 'sofa', pose: 'nap' };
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
      return goesToRack(agent)
        ? { place: 'terminal', pose: 'terminal' }
        : { place: 'seat', pose: 'sit-type' };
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

const pointKey = (t: Point) => `${t.x},${t.y}`;

/** Decide where every agent should stand, without two agents sharing a spot. */
/** `now` and `wander` drive idle breaks (coffee, window, …); wander=false keeps everyone put. */
export function assignTargets(
  state: RoomState,
  layout: Layout,
  now = Date.now(),
  wander = true,
): Map<string, Target> {
  const taken = new Set<string>();
  const result = new Map<string, Target>();
  const agents = Object.values(state.agents).sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );

  const pick = (spots: readonly Point[], fallback: Point): Point => {
    const free = spots.find((s) => !taken.has(pointKey(s)));
    return free ?? fallback;
  };

  /** No desk or spot left: the lounge, then the open floor, and only then the door. */
  const overflow = (): Point => pick(layout.spots.lounge, pick(layout.crowd, layout.door));

  // Seats and queue first: they are fixed per agent.
  const queuePoint = (a: Agent): Point => {
    const i = state.bossQueue.indexOf(a.id);
    return layout.queue[Math.max(0, i)] ?? layout.queue[layout.queue.length - 1] ?? layout.door;
  };

  for (const a of agents) {
    const want = idleWander(a, now, wander) ?? wantFor(a);
    const desk = layout.desks[a.deskIndex];
    let point: Point;
    if (want.place === 'door') point = layout.door;
    else if (want.place === 'queue') point = queuePoint(a);
    else if (want.place === 'seat') point = desk ? desk.chair : overflow();
    else point = pick(layout.spots[want.place], overflow());
    if (want.place !== 'door') taken.add(pointKey(point));
    result.set(a.id, {
      point,
      pose: want.pose,
      seated: want.place === 'seat' && !!desk && want.pose.startsWith('sit'),
      urgent: want.place === 'queue' || want.place === 'door',
    });
  }
  return result;
}
