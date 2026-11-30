/**
 * Deploy Dash, the rules: a runner dashes through a server room. Jump over bugs, duck under
 * loose cables, grab green checks. It gets faster the longer you last; one hit ends the run,
 * and so does the three-minute bell. Score: distance, plus 50 for every check. Pure.
 */
import { overlaps, ROUND_MS, speedOf, type Box, type Rand, type Sound, type Step } from './types';

export const DASH_W = 480;
export const DASH_H = 320;
/** Where feet touch the floor. */
export const GROUND = 268;
export const RUNNER_X = 64;
const RUNNER_W = 20;
const STAND_H = 34;
const DUCK_H = 18;
const GRAVITY = 2200;
const JUMP_V = -760;
const START_SPEED = 220;
const MAX_SPEED = 540;
/** Speed added each second. */
const ACCEL = 10;
const CHECK_POINTS = 50;

export type ThingKind = 'bug' | 'cable' | 'check';

export interface Thing {
  readonly id: number;
  readonly kind: ThingKind;
  readonly box: Box;
}

export interface DashState {
  readonly elapsed: number;
  readonly distance: number;
  /** Pixels a second, before calm speed. */
  readonly speed: number;
  /** Height of the feet above the floor (0 on the ground). */
  readonly lift: number;
  readonly vy: number;
  readonly ducking: boolean;
  readonly things: readonly Thing[];
  readonly checks: number;
  /** Distance left until the next thing comes in. */
  readonly gap: number;
  readonly nextId: number;
  readonly over: boolean;
}

export interface DashInput {
  /** Pressed since the last step. */
  readonly jump: boolean;
  /** Held down now. */
  readonly duck: boolean;
}

export const newDash = (): DashState => ({
  elapsed: 0,
  distance: 0,
  speed: START_SPEED,
  lift: 0,
  vy: 0,
  ducking: false,
  things: [],
  checks: 0,
  gap: 320,
  nextId: 1,
  over: false,
});

export const dashScore = (s: DashState): number =>
  Math.floor(s.distance / 10) + s.checks * CHECK_POINTS;

/** The runner's box now (shorter while ducking on the ground). */
export function runnerBox(s: DashState): Box {
  const h = s.ducking && s.lift === 0 ? DUCK_H : STAND_H;
  return { x: RUNNER_X, y: GROUND - s.lift - h, w: RUNNER_W, h };
}

/** A new thing just off the right edge: a bug on the floor, a cable overhead or a check. */
export function makeThing(id: number, rand: Rand): Thing {
  const roll = rand();
  const x = DASH_W + 10;
  if (roll < 0.45) return { id, kind: 'bug', box: { x, y: GROUND - 18, w: 24, h: 18 } };
  if (roll < 0.75) return { id, kind: 'cable', box: { x, y: GROUND - 64, w: 34, h: 40 } };
  const high = rand() < 0.5;
  return { id, kind: 'check', box: { x, y: GROUND - (high ? 84 : 30), w: 16, h: 16 } };
}

/** Distance to the next thing: wider at speed, so there is always room to land. */
export const nextGap = (speed: number, rand: Rand): number =>
  Math.round(speed * 0.9 + 120 + rand() * 220);

function moveRunner(s: DashState, input: DashInput, dt: number): DashState {
  const sec = dt / 1000;
  let vy = s.vy;
  if (input.jump && s.lift === 0) vy = JUMP_V;
  let lift = s.lift - vy * sec;
  vy += GRAVITY * sec;
  if (lift <= 0) {
    lift = 0;
    vy = 0;
  }
  return { ...s, lift, vy, ducking: input.duck };
}

/** Time passes: the room scrolls, things come and go, and hits are checked. */
export function stepDash(
  s: DashState,
  dt: number,
  input: DashInput,
  calm: boolean,
  rand: Rand,
): Step<DashState> {
  if (s.over) return { s, sounds: [] };
  const elapsed = s.elapsed + dt;
  if (elapsed >= ROUND_MS) return { s: { ...s, elapsed, over: true }, sounds: ['over'] };
  const sounds: Sound[] = input.jump && s.lift === 0 ? ['move'] : [];
  const speed = Math.min(MAX_SPEED, s.speed + (ACCEL * dt) / 1000);
  const dx = (speed * speedOf(calm) * dt) / 1000;
  // Calm speed slows the whole run, jumps included: a jump still clears as much floor.
  const moved = moveRunner(s, input, dt * speedOf(calm));
  let things = moved.things
    .map((t) => ({ ...t, box: { ...t.box, x: t.box.x - dx } }))
    .filter((t) => t.box.x + t.box.w > -10);
  let gap = s.gap - dx;
  let nextId = s.nextId;
  if (gap <= 0) {
    things = [...things, makeThing(nextId++, rand)];
    gap = nextGap(speed, rand);
  }
  const me = runnerBox(moved);
  const touched = things.filter((t) => overlaps(me, t.box));
  const hit = touched.some((t) => t.kind !== 'check');
  const got = touched.filter((t) => t.kind === 'check').length;
  if (got > 0) sounds.push('score');
  if (hit) sounds.push('over');
  return {
    s: {
      ...moved,
      elapsed,
      speed,
      distance: s.distance + dx,
      things: things.filter((t) => t.kind !== 'check' || !touched.includes(t)),
      checks: s.checks + got,
      gap,
      nextId,
      over: hit,
    },
    sounds,
  };
}
