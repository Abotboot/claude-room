import { describe, expect, it } from 'vitest';
import {
  dashScore,
  GROUND,
  makeThing,
  newDash,
  nextGap,
  RUNNER_X,
  runnerBox,
  stepDash,
  type DashState,
  type Thing,
} from '../web/src/games/arcade/dash-rules';
import {
  COMBO_MS,
  DESK_LINE,
  hitSquash,
  LIVES,
  MAX_COMBO,
  newSquash,
  spawnGap,
  stepSquash,
  WAVES,
  waveSize,
  waveSpeed,
  type SquashState,
} from '../web/src/games/arcade/squash-rules';
import { overlaps, ROUND_MS, speedOf } from '../web/src/games/arcade/types';

const fixed = (v: number) => () => v;
const idle = { jump: false, duck: false };

const at = (kind: Thing['kind'], x: number, roll: number): Thing => ({
  ...makeThing(1, fixed(roll)),
  kind,
  box: { ...makeThing(1, fixed(roll)).box, x },
});

describe('deploy dash rules', () => {
  it('overlaps only boxes that really cross', () => {
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(true);
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
  });

  it('makes bugs, cables and checks from a roll', () => {
    expect(makeThing(1, fixed(0.1)).kind).toBe('bug');
    expect(makeThing(1, fixed(0.6)).kind).toBe('cable');
    expect(makeThing(1, fixed(0.9)).kind).toBe('check');
    expect(nextGap(400, fixed(0))).toBeGreaterThan(nextGap(200, fixed(0)));
  });

  it('jumps, falls back to the floor and ducks lower', () => {
    const up = stepDash(newDash(), 16, { jump: true, duck: false }, false, fixed(0.5));
    expect(up.s.lift).toBeGreaterThan(0);
    expect(up.sounds).toContain('move');
    let s = up.s;
    for (let i = 0; i < 100; i++) s = stepDash(s, 16, idle, false, fixed(0.99)).s;
    expect(s.lift).toBe(0);
    const ducked = { ...newDash(), ducking: true };
    expect(runnerBox(ducked).h).toBeLessThan(runnerBox(newDash()).h);
  });

  it('a bug on the floor ends the run unless you jump it', () => {
    const s: DashState = { ...newDash(), things: [at('bug', RUNNER_X + 4, 0.1)], gap: 999 };
    const hit = stepDash(s, 1, idle, false, fixed(0.5));
    expect(hit.s.over).toBe(true);
    expect(hit.sounds).toContain('over');
    expect(stepDash(hit.s, 16, idle, false, fixed(0.5)).s).toBe(hit.s);
    const high = { ...s, lift: 60, vy: -100 };
    expect(stepDash(high, 1, idle, false, fixed(0.5)).s.over).toBe(false);
  });

  it('ducking clears a cable; standing does not', () => {
    const s: DashState = { ...newDash(), things: [at('cable', RUNNER_X, 0.6)], gap: 999 };
    expect(stepDash(s, 1, idle, false, fixed(0.5)).s.over).toBe(true);
    expect(stepDash(s, 1, { jump: false, duck: true }, false, fixed(0.5)).s.over).toBe(false);
  });

  it('collects checks for points, scrolls and brings new things in', () => {
    const check: Thing = {
      id: 9,
      kind: 'check',
      box: { x: RUNNER_X, y: GROUND - 30, w: 16, h: 16 },
    };
    const got = stepDash({ ...newDash(), things: [check], gap: 999 }, 1, idle, false, fixed(0.5));
    expect(got.s.checks).toBe(1);
    expect(got.s.things).toHaveLength(0);
    expect(got.sounds).toContain('score');
    expect(dashScore(got.s)).toBeGreaterThanOrEqual(50);
    const soon = stepDash({ ...newDash(), gap: 1 }, 16, idle, false, fixed(0.99));
    expect(soon.s.things).toHaveLength(1);
    expect(soon.s.distance).toBeGreaterThan(0);
    const calm = stepDash(newDash(), 100, idle, true, fixed(0.99)).s.distance;
    expect(calm).toBeLessThan(stepDash(newDash(), 100, idle, false, fixed(0.99)).s.distance);
  });

  it('calm speed slows the jump too, so a jump clears as much floor as at full speed', () => {
    const run = (calm: boolean) => {
      let s = stepDash(newDash(), 16, { jump: true, duck: false }, calm, fixed(0.99)).s;
      while (s.lift > 0) s = stepDash({ ...s, gap: 999 }, 16, idle, calm, fixed(0.99)).s;
      return { distance: s.distance, time: s.elapsed };
    };
    const full = run(false);
    const calm = run(true);
    expect(calm.time).toBeGreaterThan(full.time);
    expect(Math.abs(calm.distance - full.distance)).toBeLessThan(full.distance * 0.1);
  });

  it('stops at the three minute bell', () => {
    const r = stepDash({ ...newDash(), elapsed: ROUND_MS }, 1, idle, false, fixed(0.5));
    expect(r.s.over).toBe(true);
  });
});

describe('bug squash rules', () => {
  it('sizes waves, speeds them up and slows them for calm speed', () => {
    expect(waveSize(2)).toBeGreaterThan(waveSize(1));
    expect(spawnGap(8)).toBeLessThan(spawnGap(1));
    expect(waveSpeed(3, true)).toBeCloseTo(waveSpeed(3, false) * speedOf(true));
  });

  it('squashes the nearest bug and builds a combo', () => {
    const s: SquashState = {
      ...newSquash(),
      bugs: [
        { id: 1, x: 100, y: 100, vx: 0 },
        { id: 2, x: 110, y: 100, vx: 0 },
      ],
    };
    const one = hitSquash(s, 108, 100);
    expect(one.s.bugs.map((b) => b.id)).toEqual([1]);
    expect(one.s.combo).toBe(1);
    expect(one.s.score).toBe(10);
    const two = hitSquash(one.s, 100, 100);
    expect(two.s.combo).toBe(2);
    expect(two.s.score).toBe(30);
    const miss = hitSquash(two.s, 400, 10);
    expect(miss.s.combo).toBe(0);
    expect(miss.sounds).toEqual([]);
    const capped = hitSquash({ ...s, combo: MAX_COMBO, lastHit: 0 }, 100, 100);
    expect(capped.s.combo).toBe(MAX_COMBO);
    const slow = hitSquash({ ...s, combo: 3, lastHit: 0, elapsed: COMBO_MS + 1 }, 100, 100);
    expect(slow.s.combo).toBe(1);
  });

  it('bugs that reach the desks cost a life and break the combo', () => {
    const s: SquashState = {
      ...newSquash(),
      combo: 3,
      bugs: [{ id: 1, x: 100, y: DESK_LINE - 0.1, vx: 0 }],
    };
    const r = stepSquash(s, 100, false, fixed(0.5));
    expect(r.s.lives).toBe(LIVES - 1);
    expect(r.s.combo).toBe(0);
    expect(r.sounds).toEqual(['hit']);
    const last = stepSquash({ ...s, lives: 1 }, 100, false, fixed(0.5));
    expect(last.s.over).toBe(true);
    expect(last.sounds).toEqual(['hit', 'over']);
    expect(hitSquash(last.s, 0, 0).s).toBe(last.s);
  });

  it('brings bugs in, then the next wave once the floor is clear, and ends after the last', () => {
    let s = newSquash();
    s = stepSquash(s, 700, false, fixed(0.5)).s;
    expect(s.bugs).toHaveLength(1);
    const between: SquashState = { ...s, bugs: [], toSpawn: 0, spawnIn: 0 };
    const next = stepSquash(between, 1, false, fixed(0.5)).s;
    expect(next.wave).toBe(2);
    expect(next.toSpawn).toBe(waveSize(2));
    const waiting = stepSquash({ ...between, bugs: s.bugs }, 1, false, fixed(0.5)).s;
    expect(waiting.wave).toBe(1);
    const done = stepSquash({ ...between, wave: WAVES }, 1, false, fixed(0.5));
    expect(done.s.over).toBe(true);
    const bell = stepSquash({ ...s, elapsed: ROUND_MS }, 1, false, fixed(0.5));
    expect(bell.s.over).toBe(true);
    expect(stepSquash(bell.s, 1, false, fixed(0.5)).s).toBe(bell.s);
  });

  it('bugs bounce off the side walls', () => {
    const s: SquashState = {
      ...newSquash(),
      spawnIn: 9999,
      bugs: [{ id: 1, x: 13, y: 0, vx: -100 }],
    };
    const r = stepSquash(s, 100, false, fixed(0.5));
    expect(r.s.bugs[0]?.vx).toBe(100);
    expect(r.s.bugs[0]?.x).toBe(12);
  });
});
