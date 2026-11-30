import type { Agent, AgentEffect } from '../../../src/shared/state';
import type { Point } from './layout';
import { C } from './palette';

/**
 * Pure logic behind the celebration layer and the MCP couriers: which effects are new,
 * particle motion, icon pop timing and the courier's walk phases. Nothing here touches Pixi.
 */

// ---------- which effects are new ----------

export interface FiredEffect {
  readonly agentId: string;
  readonly effect: AgentEffect;
}

/**
 * Effects newer than the last one seen for each agent. On the first sync everything is only
 * remembered, so opening the page does not replay old celebrations. Returns a new seen map.
 */
export function freshEffects(
  seen: ReadonlyMap<string, number>,
  agents: readonly Agent[],
  firstSync: boolean,
): { fire: FiredEffect[]; seen: Map<string, number> } {
  const fire: FiredEffect[] = [];
  const next = new Map<string, number>();
  for (const a of agents) {
    const last = seen.get(a.id);
    const e = a.effect;
    if (!e) {
      if (last !== undefined) next.set(a.id, last);
      continue;
    }
    const isNew = last === undefined || e.at > last;
    if (isNew && !firstSync) fire.push({ agentId: a.id, effect: e });
    next.set(a.id, Math.max(e.at, last ?? e.at));
  }
  return { fire, seen: next };
}

// ---------- particles ----------

export interface Particle {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly size: number;
  readonly color: number;
  readonly age: number;
  readonly life: number;
  /** px/s² downward; negative floats up. */
  readonly gravity: number;
  /** Size growth in px/s (smoke puffs swell). */
  readonly grow: number;
}

/** Small on purpose: a pleasant pop, not a storm. */
export const CONFETTI_COUNT = 18;
export const SMOKE_COUNT = 7;
const CONFETTI_COLORS = [C.ask, C.ok, C.warn, C.cream] as const;
export const SMOKE_COLOR = 0x8a8580;

type Rng = () => number;
const pick = <T>(list: readonly T[], r: number): T =>
  list[Math.min(list.length - 1, Math.floor(r * list.length))] as T;

export function burst(
  kind: 'confetti' | 'smoke',
  origin: Point,
  rng: Rng = Math.random,
): Particle[] {
  if (kind === 'confetti')
    return Array.from({ length: CONFETTI_COUNT }, () => ({
      x: origin.x,
      y: origin.y,
      vx: (rng() - 0.5) * 220,
      vy: -140 - rng() * 140,
      size: rng() < 0.5 ? 4 : 2,
      color: pick(CONFETTI_COLORS, rng()),
      age: 0,
      life: 1_100 + rng() * 400,
      gravity: 420,
      grow: 0,
    }));
  return Array.from({ length: SMOKE_COUNT }, () => ({
    x: origin.x + (rng() - 0.5) * 16,
    y: origin.y,
    vx: (rng() - 0.5) * 24,
    vy: -30 - rng() * 30,
    size: 6,
    color: SMOKE_COLOR,
    age: 0,
    life: 1_200 + rng() * 500,
    gravity: -10,
    grow: 8,
  }));
}

/** Advance every particle; dead ones are dropped. Returns new objects. */
export function stepParticles(ps: readonly Particle[], dtMs: number): Particle[] {
  const s = dtMs / 1000;
  return ps
    .map((p) => {
      const vy = p.vy + p.gravity * s;
      return {
        ...p,
        x: p.x + p.vx * s,
        y: p.y + vy * s,
        vy,
        size: p.size + p.grow * s,
        age: p.age + dtMs,
      };
    })
    .filter((p) => p.age < p.life);
}

/** Fade over the last third of a particle's life. */
export const particleAlpha = (p: Particle): number =>
  Math.max(0, Math.min(1, ((p.life - p.age) / p.life) * 3));

// ---------- icon pops and the rocket ----------

export const POP_MS = 1_600;
const POP_IN_MS = 180;
const POP_OUT_MS = 400;

/** Scale, alpha and lift of a popping icon at `ageMs`, or null when it is over. */
export function iconPop(ageMs: number): { scale: number; alpha: number; lift: number } | null {
  if (ageMs < 0 || ageMs >= POP_MS) return null;
  const lift = Math.round((ageMs / POP_MS) * 12);
  if (ageMs < POP_IN_MS) return { scale: 0.4 + 0.6 * (ageMs / POP_IN_MS), alpha: 1, lift };
  const left = POP_MS - ageMs;
  return { scale: 1, alpha: left < POP_OUT_MS ? left / POP_OUT_MS : 1, lift };
}

export const ROCKET_MS = 1_800;
/** Launch from the sill of the big window and fly up and right into the evening sky. */
const ROCKET_FROM: Point = { x: 720, y: 104 };
const ROCKET_TO: Point = { x: 860, y: 22 };

export function rocketAt(ageMs: number): { x: number; y: number; alpha: number } | null {
  if (ageMs < 0 || ageMs >= ROCKET_MS) return null;
  const t = ageMs / ROCKET_MS;
  const ease = t * t;
  return {
    x: Math.round(ROCKET_FROM.x + (ROCKET_TO.x - ROCKET_FROM.x) * ease),
    y: Math.round(ROCKET_FROM.y + (ROCKET_TO.y - ROCKET_FROM.y) * ease),
    alpha: t > 0.8 ? (1 - t) / 0.2 : 1,
  };
}

// ---------- pixel icons ----------

export interface PixelIcon {
  /** One string per row; '.' is transparent, any other char is a key into colors. */
  readonly rows: readonly string[];
  readonly colors: Readonly<Record<string, number>>;
}

const BELL_GOLD = 0xe8b65a;
const SKIN = 0xe8b48a;

export type IconName = 'bell' | 'thumb' | 'rocket' | 'trophy';

export const ICONS: Readonly<Record<IconName, PixelIcon>> = {
  bell: {
    rows: [
      '...kk...',
      '..kggk..',
      '.kgggyk.',
      '.kgggyk.',
      '.kgggyk.',
      'kggggyyk',
      'kkkkkkkk',
      '...kk...',
    ],
    colors: { k: C.ink, g: BELL_GOLD, y: C.warn },
  },
  thumb: {
    rows: [
      '...kk...',
      '..kssk..',
      '..kssk..',
      'kkkssskk',
      'kgkssssk',
      'kgkssssk',
      'kgkssssk',
      'kkkkkkkk',
    ],
    colors: { k: C.ink, s: SKIN, g: C.ok },
  },
  trophy: {
    rows: [
      'kkkkkkkk',
      'kgggggyk',
      'kgggggyk',
      '.kgggyk.',
      '..kgyk..',
      '...kk...',
      '..kggk..',
      '.kkkkkk.',
    ],
    colors: { k: C.ink, g: BELL_GOLD, y: C.warn },
  },
  rocket: {
    rows: ['..kk..', '.kcck.', '.kcbk.', '.kcck.', 'kakcka', 'ka..ak', '..ff..', '..f...'],
    colors: { k: C.ink, c: C.cream, b: 0x7fa6d6, a: C.ask, f: C.warn },
  },
};

export function iconPixels(icon: PixelIcon): Array<{ x: number; y: number; key: string }> {
  return icon.rows.flatMap((row, y) =>
    [...row].flatMap((key, x) => (key === '.' ? [] : [{ x, y, key }])),
  );
}

// ---------- couriers ----------

/** At most this many couriers in the room at once; one per agent. */
export const COURIER_MAX = 4;
export const DROP_MS = 1_400;

const COURIER_SIDE_PX = 34;
const ROOM_EDGE_PX = 24;

/** Where a courier stands to hand over the package: beside the agent, never off the floor. */
export function courierStop(agent: Point, roomWidth: number): Point {
  const left = agent.x - COURIER_SIDE_PX;
  const x = left >= ROOM_EDGE_PX ? left : agent.x + COURIER_SIDE_PX;
  return { x: Math.min(x, roomWidth - ROOM_EDGE_PX), y: agent.y };
}

export type CourierPhase = 'in' | 'drop' | 'out' | 'fade';

export const canDispatchCourier = (active: ReadonlySet<string>, agentId: string): boolean =>
  !active.has(agentId) && active.size < COURIER_MAX;

export function nextCourierPhase(
  phase: CourierPhase,
  s: { arrived: boolean; phaseMs: number },
): CourierPhase {
  switch (phase) {
    case 'in':
      return s.arrived ? 'drop' : 'in';
    case 'drop':
      return s.phaseMs >= DROP_MS ? 'out' : 'drop';
    case 'out':
      return s.arrived ? 'fade' : 'out';
    default:
      return 'fade';
  }
}

// ---------- toggle ----------

export const FX_KEY = 'claude-room.fx';

/** Celebrations are on unless the viewer switched them off. Storage content is untrusted. */
export const parseFxPref = (raw: string | null): boolean => raw !== '0';

/** Deliveries waiting for an agent's current courier to leave. */
export const COURIER_QUEUE_MAX = 3;

/** Adds a delivery to an agent's queue; a repeat of the last one merges, the queue stays short. */
export function queueDelivery(queue: readonly string[], label: string): string[] {
  if (queue[queue.length - 1] === label || queue.length >= COURIER_QUEUE_MAX) return [...queue];
  return [...queue, label];
}

/** "linear ×4" when one courier carries several calls to the same service. */
export const packageLabel = (label: string, count: number): string =>
  count > 1 ? `${label} ×${count}` : label;
