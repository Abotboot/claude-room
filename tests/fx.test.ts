import { describe, expect, it } from 'vitest';
import type { Agent, AgentEffect } from '../src/shared/state';
import {
  CONFETTI_COUNT,
  COURIER_MAX,
  ICONS,
  POP_MS,
  ROCKET_MS,
  SMOKE_COUNT,
  burst,
  canDispatchCourier,
  courierStop,
  freshEffects,
  iconPixels,
  iconPop,
  nextCourierPhase,
  parseFxPref,
  rocketAt,
  stepParticles,
} from '../web/src/scene/fx';

const agent = (id: string, effect: AgentEffect | null): Agent =>
  ({ id, effect }) as unknown as Agent;
const fx = (kind: AgentEffect['kind'], at: number, label: string | null = null): AgentEffect => ({
  kind,
  label,
  at,
});
const seq = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] as number;
};

describe('freshEffects', () => {
  it('fires effects newer than the last one seen per agent', () => {
    const first = freshEffects(new Map(), [agent('a', fx('commit', 10)), agent('b', null)], false);
    expect(first.fire).toEqual([{ agentId: 'a', effect: fx('commit', 10) }]);
    const again = freshEffects(first.seen, [agent('a', fx('commit', 10))], false);
    expect(again.fire).toEqual([]);
    const next = freshEffects(first.seen, [agent('a', fx('push', 20))], false);
    expect(next.fire.map((f) => f.effect.kind)).toEqual(['push']);
  });

  it('does not fire older effects (replay scrubbing back) and never mutates the seen map', () => {
    const seen = new Map([['a', 50]]);
    const r = freshEffects(seen, [agent('a', fx('commit', 10))], false);
    expect(r.fire).toEqual([]);
    expect(seen.get('a')).toBe(50);
  });

  it('only remembers on the first sync so a page load does not replay old celebrations', () => {
    const r = freshEffects(new Map(), [agent('a', fx('tests_pass', 10))], true);
    expect(r.fire).toEqual([]);
    expect(r.seen.get('a')).toBe(10);
  });

  it('forgets agents that left', () => {
    const r = freshEffects(new Map([['gone', 5]]), [], false);
    expect(r.seen.has('gone')).toBe(false);
  });
});

describe('particles', () => {
  it('confetti bursts upward in design colors and falls with gravity', () => {
    const ps = burst('confetti', { x: 100, y: 50 }, seq([0.1, 0.5, 0.9]));
    expect(ps).toHaveLength(CONFETTI_COUNT);
    expect(ps.every((p) => p.vy < 0 && p.x === 100 && p.y === 50)).toBe(true);
    const later = stepParticles(ps, 100);
    expect(later[0]!.vy).toBeGreaterThan(ps[0]!.vy);
    expect(later[0]!.age).toBe(100);
    expect(ps[0]!.age).toBe(0);
  });

  it('smoke rises slowly and is grey', () => {
    const ps = burst('smoke', { x: 0, y: 0 }, seq([0.5]));
    expect(ps).toHaveLength(SMOKE_COUNT);
    const later = stepParticles(ps, 200);
    expect(later[0]!.y).toBeLessThan(0);
    expect(later[0]!.size).toBeGreaterThan(ps[0]!.size);
  });

  it('drops particles at the end of their life', () => {
    const ps = burst('confetti', { x: 0, y: 0 }, seq([0.5]));
    expect(stepParticles(ps, 10_000)).toEqual([]);
  });
});

describe('icon pops and the rocket', () => {
  it('pops in, holds and fades out', () => {
    expect(iconPop(0)?.scale).toBeLessThan(1);
    expect(iconPop(POP_MS / 2)).toMatchObject({ scale: 1, alpha: 1 });
    expect(iconPop(POP_MS - 1)!.alpha).toBeLessThan(0.1);
    expect(iconPop(POP_MS)).toBeNull();
    expect(iconPop(-1)).toBeNull();
  });

  it('flies the rocket up and out of the window, then is gone', () => {
    const start = rocketAt(0)!;
    const mid = rocketAt(ROCKET_MS / 2)!;
    expect(mid.y).toBeLessThan(start.y);
    expect(mid.x).toBeGreaterThan(start.x);
    expect(rocketAt(ROCKET_MS)).toBeNull();
  });

  it('every icon is a rectangular pixel grid with known colors', () => {
    for (const icon of Object.values(ICONS)) {
      const w = icon.rows[0]!.length;
      expect(icon.rows.every((r) => r.length === w)).toBe(true);
      for (const px of iconPixels(icon)) expect(icon.colors[px.key]).toBeTypeOf('number');
    }
    expect(iconPixels({ rows: ['.a', 'a.'], colors: { a: 1 } })).toEqual([
      { x: 1, y: 0, key: 'a' },
      { x: 0, y: 1, key: 'a' },
    ]);
  });
});

describe('couriers', () => {
  it('allows one courier per agent and a few in the room at once', () => {
    expect(canDispatchCourier(new Set(), 'a')).toBe(true);
    expect(canDispatchCourier(new Set(['a']), 'a')).toBe(false);
    const full = new Set(Array.from({ length: COURIER_MAX }, (_, i) => `x${i}`));
    expect(canDispatchCourier(full, 'a')).toBe(false);
  });

  it('stops beside the agent, inside the room', () => {
    expect(courierStop({ x: 350, y: 418 }, 1080)).toEqual({ x: 316, y: 418 });
    expect(courierStop({ x: 20, y: 300 }, 1080)).toEqual({ x: 54, y: 300 });
  });

  it('walks in, drops off, walks back and fades', () => {
    expect(nextCourierPhase('in', { arrived: false, phaseMs: 9_000 })).toBe('in');
    expect(nextCourierPhase('in', { arrived: true, phaseMs: 0 })).toBe('drop');
    expect(nextCourierPhase('drop', { arrived: true, phaseMs: 10 })).toBe('drop');
    expect(nextCourierPhase('drop', { arrived: true, phaseMs: 5_000 })).toBe('out');
    expect(nextCourierPhase('out', { arrived: false, phaseMs: 10 })).toBe('out');
    expect(nextCourierPhase('out', { arrived: true, phaseMs: 10 })).toBe('fade');
    expect(nextCourierPhase('fade', { arrived: true, phaseMs: 10 })).toBe('fade');
  });
});

describe('parseFxPref', () => {
  it('is on unless the viewer turned it off', () => {
    expect(parseFxPref(null)).toBe(true);
    expect(parseFxPref('1')).toBe(true);
    expect(parseFxPref('0')).toBe(false);
    expect(parseFxPref('garbage')).toBe(true);
  });
});
