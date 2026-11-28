import { describe, expect, it } from 'vitest';
import { toRoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { flightMs, flightPoint } from '../web/src/scene/flight';
import { childrenOf, dottedSegments } from '../web/src/scene/links';
import { hooks, withSession } from './fixtures/hooks';

const build = (payloads: unknown[], state: RoomState = createRoom()): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, toRoomEvent(p, 1000 + i)!), state);

describe('flightPoint', () => {
  const from = { x: 100, y: 300 };
  const to = { x: 500, y: 300 };

  it('starts at the sender and lands on the recipient', () => {
    expect(flightPoint(from, to, 0)).toMatchObject({ x: 100, y: 300 });
    expect(flightPoint(from, to, 1)).toMatchObject({ x: 500, y: 300 });
  });

  it('arcs upward in the middle and snaps to whole pixels', () => {
    const mid = flightPoint(from, to, 0.5);
    expect(mid.x).toBe(300);
    expect(mid.y).toBeLessThan(300);
    expect(Number.isInteger(mid.y)).toBe(true);
  });

  it('clamps progress outside 0..1', () => {
    expect(flightPoint(from, to, -1)).toMatchObject({ x: 100, y: 300 });
    expect(flightPoint(from, to, 2)).toMatchObject({ x: 500, y: 300 });
  });

  it('points the nose along the direction of travel', () => {
    expect(Math.cos(flightPoint(from, to, 0.5).angle)).toBeGreaterThan(0.9);
    expect(Math.cos(flightPoint(to, from, 0.5).angle)).toBeLessThan(-0.9);
  });

  it('takes longer for longer trips, within bounds', () => {
    const short = flightMs(from, { x: 110, y: 300 });
    const long = flightMs(from, { x: 1000, y: 800 });
    expect(short).toBeGreaterThanOrEqual(600);
    expect(long).toBeLessThanOrEqual(2000);
    expect(long).toBeGreaterThan(short);
  });
});

describe('dottedSegments', () => {
  it('splits a line into dashes with gaps', () => {
    expect(dottedSegments({ x: 0, y: 0 }, { x: 20, y: 0 }, 4, 4)).toEqual([
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
      ],
      [
        { x: 8, y: 0 },
        { x: 12, y: 0 },
      ],
      [
        { x: 16, y: 0 },
        { x: 20, y: 0 },
      ],
    ]);
  });

  it('returns nothing for a zero-length line', () => {
    expect(dottedSegments({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual([]);
  });
});

describe('childrenOf', () => {
  it('lists the subagents of a main agent, not leaving ones', () => {
    const s = build([
      hooks.sessionStart,
      hooks.subStart,
      { ...hooks.subStart, agent_id: 'agent-a2' },
      { ...hooks.subStop, agent_id: 'agent-a2' },
      withSession(hooks.subStart, 'other'),
    ]);
    expect(childrenOf(s, 'sess-1')).toEqual(['sess-1:agent-a1']);
  });

  it('is empty for subagents and unknown ids', () => {
    const s = build([hooks.subStart]);
    expect(childrenOf(s, 'sess-1:agent-a1')).toEqual([]);
    expect(childrenOf(s, 'nobody')).toEqual([]);
  });
});
