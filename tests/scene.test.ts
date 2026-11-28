import { describe, expect, it } from 'vitest';
import { LAYOUT, walkableGrid } from '../web/src/scene/layout';
import { findPath } from '../web/src/scene/pathfinding';
import { assignTargets, wantFor } from '../web/src/scene/targets';
import { toRoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import type { Agent, RoomState } from '../src/shared/state';
import { hooks, withSession } from './fixtures/hooks';

const grid = walkableGrid(LAYOUT);

describe('layout', () => {
  it('every spot, seat, queue tile and the door are walkable and reachable from the door', () => {
    const all = [
      ...LAYOUT.desks.map((d) => d.seat),
      ...LAYOUT.queue,
      ...Object.values(LAYOUT.spots).flat(),
    ];
    for (const t of all) {
      expect(grid[t.y]?.[t.x], `tile ${t.x},${t.y}`).toBe(true);
      expect(findPath(grid, LAYOUT.door, t), `path to ${t.x},${t.y}`).not.toBeNull();
    }
  });
});

describe('findPath', () => {
  const tiny = [
    [true, true, true],
    [false, false, true],
    [true, true, true],
  ];
  it('goes around walls', () => {
    expect(findPath(tiny, { x: 0, y: 0 }, { x: 0, y: 2 })).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 1, y: 2 },
      { x: 0, y: 2 },
    ]);
  });
  it('returns [] when already there and null when blocked', () => {
    expect(findPath(tiny, { x: 0, y: 0 }, { x: 0, y: 0 })).toEqual([]);
    expect(findPath(tiny, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeNull();
    expect(findPath([[true, false, true]], { x: 0, y: 0 }, { x: 2, y: 0 })).toBeNull();
  });
});

const build = (payloads: unknown[], state: RoomState = createRoom()): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, toRoomEvent(p, 1000 + i)!), state);

describe('wantFor', () => {
  const agent = (patch: Partial<Agent>): Agent =>
    ({ status: 'working', activity: null, ...patch }) as Agent;
  it.each([
    [{ status: 'leaving' }, 'door', 'leave'],
    [{ status: 'asking' }, 'queue', 'ask'],
    [{ status: 'error' }, 'seat', 'error'],
    [{ status: 'done' }, 'sofa', 'rest'],
    [{ status: 'break' }, 'coffee', 'coffee'],
    [{ status: 'idle' }, 'seat', 'sit-idle'],
    [{ activity: { kind: 'reading', label: '' } }, 'bookshelf', 'read'],
    [{ activity: { kind: 'searching', label: '' } }, 'bookshelf', 'read'],
    [{ activity: { kind: 'terminal', label: '' } }, 'terminal', 'terminal'],
    [{ activity: { kind: 'browsing', label: '' } }, 'window', 'browse'],
    [{ activity: { kind: 'planning', label: '' } }, 'whiteboard', 'plan'],
    [{ activity: { kind: 'thinking', label: '' } }, 'seat', 'sit-think'],
    [{ activity: { kind: 'typing', label: '' } }, 'seat', 'sit-type'],
  ] as const)('%o → %s/%s', (patch, place, pose) => {
    expect(wantFor(agent(patch as Partial<Agent>))).toEqual({ place, pose });
  });
});

describe('assignTargets', () => {
  it('sends askers to the boss queue in order and marks them urgent', () => {
    const s = build([
      hooks.sessionStart,
      withSession(hooks.sessionStart, 'b'),
      withSession(hooks.permission, 'b'),
      hooks.permission,
    ]);
    const t = assignTargets(s, LAYOUT);
    expect(t.get('b')).toEqual({ tile: LAYOUT.queue[0], pose: 'ask', urgent: true });
    expect(t.get('sess-1')?.tile).toEqual(LAYOUT.queue[1]);
  });

  it('puts working agents at their own desk', () => {
    const s = build([hooks.editStart]);
    expect(assignTargets(s, LAYOUT).get('sess-1')).toEqual({
      tile: LAYOUT.desks[0]?.seat,
      pose: 'sit-type',
      urgent: false,
    });
  });

  it('never puts two readers on the same bookshelf spot', () => {
    const s = build([
      hooks.subTool,
      withSession(hooks.subTool, 'x'),
      withSession(hooks.subTool, 'y'),
    ]);
    const tiles = [...assignTargets(s, LAYOUT).values()].map((t) => `${t.tile.x},${t.tile.y}`);
    expect(new Set(tiles).size).toBe(3);
  });

  it('sends agents without a desk to the lounge', () => {
    const s = build([hooks.editStart], createRoom(0));
    expect(LAYOUT.spots.lounge).toContainEqual(assignTargets(s, LAYOUT).get('sess-1')?.tile);
  });
});
