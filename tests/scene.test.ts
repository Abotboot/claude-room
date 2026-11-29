import { describe, expect, it } from 'vitest';
import { LAYOUT, toTile, walkableGrid } from '../web/src/scene/layout';
import { findPath } from '../web/src/scene/pathfinding';
import { assignTargets, wantFor } from '../web/src/scene/targets';
import { toRoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import type { Agent, RoomState } from '../src/shared/state';
import { hooks, withSession } from './fixtures/hooks';

const grid = walkableGrid(LAYOUT);

describe('layout', () => {
  it('every chair, queue spot and named spot is reachable from the door', () => {
    const all = [
      ...LAYOUT.desks.map((d) => d.chair),
      ...LAYOUT.queue,
      ...Object.values(LAYOUT.spots).flat(),
    ];
    const door = toTile(LAYOUT.door);
    for (const pt of all) {
      const t = toTile(pt);
      expect(grid[t.y]?.[t.x], `cell for ${pt.x},${pt.y}`).toBe(true);
      expect(findPath(grid, door, t), `path to ${pt.x},${pt.y}`).not.toBeNull();
    }
  });

  it('blocks the wall and the furniture', () => {
    expect(grid[toTile({ x: 540, y: 60 }).y]?.[toTile({ x: 540, y: 60 }).x]).toBe(false);
    expect(grid[toTile({ x: 540, y: 220 }).y]?.[toTile({ x: 540, y: 220 }).x]).toBe(false);
    const desk = LAYOUT.desks[0]!.front;
    const t = toTile({ x: desk.x + 20, y: desk.y + 20 });
    expect(grid[t.y]?.[t.x]).toBe(false);
  });

  it('has six desks with screens inside the 1080x810 room', () => {
    expect(LAYOUT.desks).toHaveLength(6);
    for (const d of LAYOUT.desks) {
      expect(d.screen.x + d.screen.w).toBeLessThanOrEqual(LAYOUT.width);
      expect(d.front.y + d.front.h).toBeLessThanOrEqual(LAYOUT.height);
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
    [{ status: 'lounging' }, 'sofa', 'nap'],
    [{ status: 'idle' }, 'seat', 'sit-idle'],
    [{ activity: { kind: 'reading', label: '' } }, 'bookshelf', 'read'],
    [{ activity: { kind: 'searching', label: '' } }, 'bookshelf', 'read'],
    // Everyday commands are typed at the desk; the server rack is for running things.
    [{ activity: { kind: 'terminal', label: '' } }, 'seat', 'sit-type'],
    [
      {
        activity: { kind: 'terminal', label: '' },
        detail: { kind: 'bash', command: 'git status', description: null, truncated: false },
      },
      'seat',
      'sit-type',
    ],
    [
      {
        activity: { kind: 'terminal', label: '' },
        detail: { kind: 'bash', command: 'pnpm test', description: null, truncated: false },
      },
      'terminal',
      'terminal',
    ],
    [
      {
        activity: { kind: 'terminal', label: '' },
        detail: {
          kind: 'bash',
          command: 'cd app && npm install',
          description: null,
          truncated: false,
        },
      },
      'terminal',
      'terminal',
    ],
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
    expect(t.get('b')).toEqual({
      point: LAYOUT.queue[0],
      pose: 'ask',
      seated: false,
      urgent: true,
    });
    expect(t.get('sess-1')?.point).toEqual(LAYOUT.queue[1]);
  });

  it('puts working agents at their own desk', () => {
    const s = build([hooks.editStart]);
    expect(assignTargets(s, LAYOUT).get('sess-1')).toEqual({
      point: LAYOUT.desks[s.agents['sess-1']?.deskIndex ?? -1]?.chair,
      pose: 'sit-type',
      seated: true,
      urgent: false,
    });
  });

  it('never puts two readers on the same bookshelf spot', () => {
    const s = build([
      hooks.subTool,
      withSession(hooks.subTool, 'x'),
      withSession(hooks.subTool, 'y'),
    ]);
    const tiles = [...assignTargets(s, LAYOUT).values()].map((t) => `${t.point.x},${t.point.y}`);
    expect(new Set(tiles).size).toBe(3);
  });

  it('sends agents without a desk to the lounge', () => {
    const s = build([hooks.editStart], createRoom(0));
    expect(LAYOUT.spots.lounge).toContainEqual(assignTargets(s, LAYOUT).get('sess-1')?.point);
  });
});

describe('theme', async () => {
  const { autoTheme } = await import('../web/src/ui/theme');
  it('is night late and early, evening otherwise', () => {
    expect(autoTheme(new Date(2026, 0, 1, 22))).toBe('night');
    expect(autoTheme(new Date(2026, 0, 1, 3))).toBe('night');
    expect(autoTheme(new Date(2026, 0, 1, 14))).toBe('day');
    expect(autoTheme(new Date(2026, 0, 1, 18))).toBe('evening');
    expect(autoTheme(new Date(2026, 0, 1, 7))).toBe('morning');
  });
});
