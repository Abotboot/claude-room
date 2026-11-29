import { describe, expect, it } from 'vitest';
import { toRoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import {
  ALL_ROOMS,
  assignRoomDesks,
  resolveRoom,
  roomSummaries,
  roomMembers,
  roomView,
} from '../web/src/scene/rooms';
import { hooks, withSession } from './fixtures/hooks';

const build = (payloads: unknown[], state: RoomState = createRoom()): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, toRoomEvent(p, 1000 + i)!), state);

const SHOP = '/home/dev/shop';
const BLOG = '/home/dev/blog';

/** shop: sess-1, s2 · blog: b1, b2 (b2 asks the boss). */
const mixed = () =>
  build([
    withSession(hooks.editStart, 'sess-1', SHOP),
    withSession(hooks.editStart, 'b1', BLOG),
    withSession(hooks.editStart, 's2', SHOP),
    withSession(hooks.editStart, 'b2', BLOG),
    withSession(hooks.permission, 'b2', BLOG),
  ]);

describe('roomSummaries', () => {
  it('lists All first, then one room per project with counts and waiting', () => {
    expect(roomSummaries(mixed())).toEqual([
      { id: ALL_ROOMS, label: 'All', count: 4, waiting: 1 },
      { id: 'blog', label: 'blog', count: 2, waiting: 1 },
      { id: 'shop', label: 'shop', count: 2, waiting: 0 },
    ]);
  });

  it('ignores agents that are leaving', () => {
    const s = build([withSession(hooks.sessionEnd, 'b1', BLOG)], mixed());
    expect(roomSummaries(s).find((r) => r.id === 'blog')?.count).toBe(1);
  });

  it('has only All for an empty office', () => {
    expect(roomSummaries(createRoom())).toEqual([
      { id: ALL_ROOMS, label: 'All', count: 0, waiting: 0 },
    ]);
  });
});

describe('resolveRoom', () => {
  it('keeps an existing room and falls back to All when it is gone', () => {
    const s = mixed();
    expect(resolveRoom(s, 'shop')).toBe('shop');
    expect(resolveRoom(s, 'gone')).toBe(ALL_ROOMS);
    expect(resolveRoom(s, ALL_ROOMS)).toBe(ALL_ROOMS);
  });
});

describe('assignRoomDesks', () => {
  const a = (id: string, createdAt: number) => ({ id, createdAt });

  it('gives desks 0..n-1 by arrival and the rest none', () => {
    const desks = assignRoomDesks([a('x', 3), a('y', 1), a('z', 2)], 2, new Map());
    expect(desks).toEqual(
      new Map([
        ['y', 0],
        ['z', 1],
        ['x', -1],
      ]),
    );
  });

  it('keeps previous desks so nobody shuffles when someone leaves', () => {
    const prev = new Map([
      ['y', 1],
      ['z', 0],
    ]);
    const desks = assignRoomDesks([a('z', 2), a('w', 5)], 3, prev);
    expect(desks.get('z')).toBe(0);
    expect(desks.get('w')).toBe(1);
  });

  it('ignores previous desks that are out of range or already taken', () => {
    const prev = new Map([
      ['x', 9],
      ['y', 0],
      ['z', 0],
    ]);
    const desks = assignRoomDesks([a('x', 1), a('y', 2), a('z', 3)], 6, prev);
    expect([...desks.values()].sort()).toEqual([0, 1, 2]);
    expect(desks.get('y')).toBe(0);
  });
});

describe('roomView', () => {
  it('returns the room state untouched for All', () => {
    const s = mixed();
    const v = roomView(s, ALL_ROOMS);
    expect(v.state).toBe(s);
    expect(v.guests.size).toBe(0);
    expect(v.room).toBe(ALL_ROOMS);
  });

  it("shows only the project's agents at desks 1..n among themselves", () => {
    const s = mixed();
    const before = JSON.stringify(s);
    const v = roomView(s, 'blog');
    expect(Object.keys(v.state.agents).sort()).toEqual(['b1', 'b2']);
    expect(v.state.agents.b1?.deskIndex).toBe(0);
    expect(v.state.agents.b2?.deskIndex).toBe(1);
    // the source state is not mutated
    expect(JSON.stringify(s)).toBe(before);
  });

  it('keeps the full boss queue and adds askers from other rooms as guests', () => {
    const s = build([withSession(hooks.permission, 'sess-1', SHOP)], mixed());
    const v = roomView(s, 'blog');
    expect(v.state.bossQueue).toEqual(['b2', 'sess-1']);
    expect(v.guests).toEqual(new Set(['sess-1']));
    expect(v.state.agents['sess-1']?.deskIndex).toBe(-1);
    expect(v.state.agents.s2).toBeUndefined();
  });

  it('sends overflow beyond the desks to the lounge', () => {
    const ids = ['a', 'b', 'c'];
    const s = build(
      ids.map((id) => withSession(hooks.editStart, id, SHOP)),
      createRoom(6),
    );
    const v = roomView({ ...s, deskCount: 2 }, 'shop');
    expect(ids.map((id) => v.state.agents[id]?.deskIndex)).toEqual([0, 1, -1]);
  });

  it('keeps desks stable across updates of the same room', () => {
    const s = mixed();
    const first = roomView(s, 'shop');
    const gone = {
      ...s,
      agents: Object.fromEntries(Object.entries(s.agents).filter(([id]) => id !== 'sess-1')),
    };
    const second = roomView(gone, 'shop', first);
    expect(first.state.agents.s2?.deskIndex).toBe(1);
    expect(second.state.agents.s2?.deskIndex).toBe(1);
  });

  it('does not carry desks over from a different room', () => {
    const s = mixed();
    const blog = roomView(s, 'blog');
    const shop = roomView(s, 'shop', blog);
    expect(shop.state.agents['sess-1']?.deskIndex).toBe(0);
    expect(shop.state.agents.s2?.deskIndex).toBe(1);
  });
});

describe('roomMembers', () => {
  it('drops guests so the tasks panel and whiteboard only show this room', () => {
    const view = roomView(mixed(), 'shop');
    const members = roomMembers(view);
    expect(Object.keys(members.agents).sort()).toEqual(['s2', 'sess-1']);
    expect(members.bossQueue).toEqual(view.state.bossQueue);
  });

  it('returns the same state when there are no guests', () => {
    const view = roomView(mixed(), ALL_ROOMS);
    expect(roomMembers(view)).toBe(view.state);
  });
});

describe('room choice', async () => {
  const { loadRoom, saveRoom, showRooms, tabText } = await import('../web/src/ui/room-choice');
  const memory = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };
  const broken = {
    getItem: (): string | null => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };

  it('remembers the selected room and defaults to All', () => {
    const store = memory();
    expect(loadRoom(store)).toBe(ALL_ROOMS);
    saveRoom(store, 'shop');
    expect(loadRoom(store)).toBe('shop');
  });

  it('survives blocked storage and rejects junk', () => {
    expect(loadRoom(broken)).toBe(ALL_ROOMS);
    expect(() => saveRoom(broken, 'shop')).not.toThrow();
    const store = memory();
    store.setItem('claude-room.room', 'x'.repeat(500));
    expect(loadRoom(store)).toBe(ALL_ROOMS);
  });

  it('shows room tabs only when there are two or more projects', () => {
    expect(showRooms(roomSummaries(mixed()))).toBe(true);
    expect(showRooms(roomSummaries(build([hooks.editStart])))).toBe(false);
  });

  it('labels a tab with its count', () => {
    expect(tabText({ id: 'shop', label: 'shop', count: 2, waiting: 0 })).toBe('shop · 2');
  });
});
