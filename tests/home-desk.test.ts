import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { createRoom, homeDesk, LEAVE_MS, reduce, tick } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at = 1_000): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const start = (s: RoomState, id: string, cwd: string, at = 1_000) =>
  reduce(s, ev(withSession(hooks.sessionStart, id, cwd), at));

describe('homeDesk', () => {
  it('is stable for a project and within the room', () => {
    expect(homeDesk('shop-api', 6)).toBe(homeDesk('shop-api', 6));
    for (const p of ['a', 'blog', 'shop-api', 'mobile-app', 'x'.repeat(200)]) {
      const d = homeDesk(p, 6);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(6);
    }
  });

  it('spreads different projects over the desks', () => {
    const projects = Array.from({ length: 60 }, (_, i) => `project-${i}`);
    expect(new Set(projects.map((p) => homeDesk(p, 6))).size).toBe(6);
  });
});

describe('a project sits at its own desk', () => {
  it('every session of a project starts at the same desk, even after others came and went', () => {
    const home = homeDesk('blog', 6);
    let s = start(createRoom(), 'b1', '/w/blog');
    expect(s.agents.b1?.deskIndex).toBe(home);
    s = reduce(s, ev(withSession(hooks.sessionEnd, 'b1', '/w/blog'), 2_000));
    s = tick(s, 2_000 + LEAVE_MS + 100);
    const other = ['other', 'misc', 'tools', 'docs'].find((p) => homeDesk(p, 6) !== home) ?? 'x';
    s = start(s, 'x1', `/w/${other}`, 9_000);
    s = start(s, 'b2', '/w/blog', 9_500);
    expect(s.agents.b2?.deskIndex).toBe(home);
  });

  it('takes the next free desk when its own is taken', () => {
    const home = homeDesk('shop', 6);
    const s = start(start(createRoom(), 'a', '/w/shop'), 'b', '/w/shop');
    expect(s.agents.a?.deskIndex).toBe(home);
    expect(s.agents.b?.deskIndex).toBe((home + 1) % 6);
  });

  it('still gives -1 when every desk is taken', () => {
    const s = [0, 1, 2].reduce((acc, i) => start(acc, `s${i}`, `/w/p${i}`), createRoom(2));
    expect(Object.values(s.agents).filter((a) => a.deskIndex === -1)).toHaveLength(1);
  });
});
