import { describe, expect, it } from 'vitest';
import type { Agent } from '../src/shared/state';
import { IDLE_WANDER_MS, WANDER_SLOT_MS, idleWander } from '../web/src/scene/wander';

const agent = (over: Partial<Agent> = {}): Agent =>
  ({ id: 'a1', status: 'idle', updatedAt: 0, parentId: null, ...over }) as Agent;

describe('idleWander', () => {
  it('stays at the desk while recently active', () => {
    expect(idleWander(agent(), IDLE_WANDER_MS - 1, true)).toBeNull();
  });

  it('only idle main agents wander, and never in focus mode', () => {
    const late = IDLE_WANDER_MS * 10;
    expect(idleWander(agent({ status: 'working' }), late, true)).toBeNull();
    expect(idleWander(agent({ status: 'asking' }), late, true)).toBeNull();
    expect(idleWander(agent({ parentId: 'p' }), late, true)).toBeNull();
    const anyMove = Array.from({ length: 50 }, (_, i) =>
      idleWander(agent(), late + i * WANDER_SLOT_MS, false),
    );
    expect(anyMove.every((w) => w === null)).toBe(true);
  });

  it('mixes desk time with coffee, window, bookshelf and sofa visits', () => {
    const picks = Array.from({ length: 400 }, (_, i) =>
      idleWander(agent({ id: `a${i % 7}` }), IDLE_WANDER_MS + i * WANDER_SLOT_MS, true),
    );
    const places = new Set(picks.map((w) => w?.place ?? 'desk'));
    expect(places).toEqual(new Set(['desk', 'coffee', 'window', 'bookshelf', 'sofa']));
    const atDesk = picks.filter((w) => w === null).length / picks.length;
    expect(atDesk).toBeGreaterThan(0.35);
    expect(atDesk).toBeLessThan(0.65);
  });

  it('keeps a choice for the whole slot, so agents do not jitter', () => {
    const t = IDLE_WANDER_MS + 5 * WANDER_SLOT_MS;
    expect(idleWander(agent(), t + 1, true)).toEqual(
      idleWander(agent(), t + WANDER_SLOT_MS - 1, true),
    );
  });
});

describe('quirks', () => {
  it('a worker takes most of its breaks at its favourite spot', async () => {
    const { quirkOf } = await import('../src/shared/personality');
    const project = 'shop-api';
    const fav = quirkOf(project).favourite;
    const picks = Array.from({ length: 400 }, (_, i) =>
      idleWander({ ...agent(), project }, IDLE_WANDER_MS + i * WANDER_SLOT_MS, true),
    ).filter((w) => w !== null);
    const share = picks.filter((w) => w?.place === fav).length / picks.length;
    expect(share).toBeGreaterThan(0.5);
  });
});
