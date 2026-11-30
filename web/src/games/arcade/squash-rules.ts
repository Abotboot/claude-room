/**
 * Bug Squash, the rules: bugs come down the screen in eight waves, heading for the desks along
 * the bottom. Click or tap one to squash it. Quick squashes in a row build a combo (up to ×5);
 * a miss or a bug that reaches the desks breaks it. Five bugs at the desks ends the game. Pure.
 */
import { ROUND_MS, speedOf, type Rand, type Sound, type Step } from './types';

export const SQUASH_W = 480;
export const SQUASH_H = 320;
/** Bugs that get this far down have reached the desks. */
export const DESK_LINE = 272;
export const WAVES = 8;
export const LIVES = 5;
/** How close a click must be to count (generous, for fingers). */
export const HIT_RADIUS = 22;
/** Squashes closer together than this keep the combo going. */
export const COMBO_MS = 1500;
export const MAX_COMBO = 5;
const POINTS = 10;
const WAVE_BREAK_MS = 2000;

export interface Crawler {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** Sideways drift, pixels a second (it bounces off the walls). */
  readonly vx: number;
}

export interface SquashState {
  /** 1 to WAVES. */
  readonly wave: number;
  readonly bugs: readonly Crawler[];
  /** Bugs still to come in this wave. */
  readonly toSpawn: number;
  /** Time until the next bug (or the next wave, between waves). */
  readonly spawnIn: number;
  readonly score: number;
  readonly combo: number;
  /** When the last squash was (elapsed time), for the combo. */
  readonly lastHit: number;
  readonly lives: number;
  readonly elapsed: number;
  readonly nextId: number;
  readonly squashed: number;
  readonly over: boolean;
}

export const waveSize = (wave: number): number => 4 + wave * 2;
export const spawnGap = (wave: number): number => Math.max(420, 950 - wave * 70);
/** Downward speed of a wave, pixels a second. */
export const waveSpeed = (wave: number, calm: boolean): number => (28 + wave * 8) * speedOf(calm);

export const newSquash = (): SquashState => ({
  wave: 1,
  bugs: [],
  toSpawn: waveSize(1),
  spawnIn: 600,
  score: 0,
  combo: 0,
  lastHit: -Infinity,
  lives: LIVES,
  elapsed: 0,
  nextId: 1,
  squashed: 0,
  over: false,
});

/** Squash the bug nearest the point, if one is close enough. */
export function hitSquash(s: SquashState, x: number, y: number): Step<SquashState> {
  if (s.over) return { s, sounds: [] };
  let best: Crawler | null = null;
  let bestD = HIT_RADIUS * HIT_RADIUS;
  for (const b of s.bugs) {
    const d = (b.x - x) ** 2 + (b.y - y) ** 2;
    if (d <= bestD) {
      best = b;
      bestD = d;
    }
  }
  if (!best) return { s: { ...s, combo: 0 }, sounds: [] };
  const combo = s.elapsed - s.lastHit <= COMBO_MS ? Math.min(MAX_COMBO, s.combo + 1) : 1;
  const hit = best;
  return {
    s: {
      ...s,
      bugs: s.bugs.filter((b) => b !== hit),
      score: s.score + POINTS * combo,
      combo,
      lastHit: s.elapsed,
      squashed: s.squashed + 1,
    },
    sounds: ['score'],
  };
}

function spawn(s: SquashState, dt: number, calm: boolean, rand: Rand): SquashState {
  const spawnIn = s.spawnIn - dt;
  if (spawnIn > 0) return { ...s, spawnIn };
  if (s.toSpawn === 0) {
    // Between waves: the next one starts once the floor is clear.
    if (s.bugs.length > 0) return { ...s, spawnIn: 0 };
    if (s.wave >= WAVES) return { ...s, over: true };
    const wave = s.wave + 1;
    return { ...s, wave, toSpawn: waveSize(wave), spawnIn: WAVE_BREAK_MS };
  }
  const bug: Crawler = {
    id: s.nextId,
    x: 24 + rand() * (SQUASH_W - 48),
    y: -8,
    vx: (rand() - 0.5) * 60,
  };
  return {
    ...s,
    bugs: [...s.bugs, bug],
    nextId: s.nextId + 1,
    toSpawn: s.toSpawn - 1,
    spawnIn: Math.round(spawnGap(s.wave) / speedOf(calm)),
  };
}

function crawl(b: Crawler, dt: number, speed: number): Crawler {
  const sec = dt / 1000;
  let x = b.x + b.vx * sec;
  let vx = b.vx;
  if (x < 12 || x > SQUASH_W - 12) {
    vx = -vx;
    x = Math.min(SQUASH_W - 12, Math.max(12, x));
  }
  return { ...b, x, vx, y: b.y + speed * sec };
}

/** Time passes: bugs come in and crawl down; those at the desks cost a life. */
export function stepSquash(
  s: SquashState,
  dt: number,
  calm: boolean,
  rand: Rand,
): Step<SquashState> {
  if (s.over) return { s, sounds: [] };
  const elapsed = s.elapsed + dt;
  if (elapsed >= ROUND_MS) return { s: { ...s, elapsed, over: true }, sounds: ['over'] };
  const speed = waveSpeed(s.wave, calm);
  const moved = s.bugs.map((b) => crawl(b, dt, speed));
  const reached = moved.filter((b) => b.y >= DESK_LINE).length;
  const lives = Math.max(0, s.lives - reached);
  const next = spawn(
    {
      ...s,
      elapsed,
      bugs: moved.filter((b) => b.y < DESK_LINE),
      lives,
      combo: reached > 0 ? 0 : s.combo,
    },
    dt,
    calm,
    rand,
  );
  const over = next.over || lives === 0;
  const sounds: Sound[] = [];
  if (reached > 0) sounds.push('hit');
  if (over) sounds.push('over');
  return { s: { ...next, over }, sounds };
}
