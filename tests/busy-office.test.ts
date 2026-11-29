import { describe, expect, it } from 'vitest';
import { LAYOUT, toTile, walkableGrid, type Point } from '../web/src/scene/layout';
import { findPath } from '../web/src/scene/pathfinding';
import { assignTargets } from '../web/src/scene/targets';
import { roomView } from '../web/src/scene/rooms';
import { toRoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';

const T0 = 1_000_000;
const TOOLS: Array<[string, Record<string, unknown>]> = [
  ['Edit', { file_path: '/w/a.ts', old_string: 'a', new_string: 'b' }],
  ['Bash', { command: 'pnpm test' }],
  ['Read', { file_path: '/w/b.ts' }],
  ['Grep', { pattern: 'x' }],
  ['WebSearch', { query: 'q' }],
];

/** `perProject` sessions in each project, every third one with a helper, all mid-tool. */
function busy(projects: Record<string, number>): RoomState {
  let s = createRoom();
  let n = 0;
  const send = (raw: Record<string, unknown>) => {
    const e = toRoomEvent(raw, T0 + n++);
    if (e) s = reduce(s, e);
  };
  for (const [project, count] of Object.entries(projects)) {
    for (let i = 0; i < count; i++) {
      const base = { session_id: `${project}-${i}`, cwd: `/work/${project}` };
      const [tool_name, tool_input] = TOOLS[i % TOOLS.length] as [string, unknown];
      send({ ...base, hook_event_name: 'SessionStart' });
      send({ ...base, hook_event_name: 'PreToolUse', tool_name, tool_input });
      if (i % 3 === 0) {
        const helper = { agent_id: `h${i}`, agent_type: 'Explore' };
        send({ ...base, ...helper, hook_event_name: 'SubagentStart' });
        send({
          ...base,
          ...helper,
          hook_event_name: 'PreToolUse',
          tool_name: 'Read',
          tool_input: {},
        });
      }
    }
  }
  return s;
}

const key = (p: Point) => `${p.x},${p.y}`;
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe('a busy office', () => {
  it('spreads 30+ agents over the floor instead of piling them on the door', () => {
    const s = busy({ shop: 14, api: 10 });
    expect(Object.keys(s.agents).length).toBeGreaterThanOrEqual(30);
    const targets = [...assignTargets(s, LAYOUT, T0, false).values()];
    const points = targets.map((t) => key(t.point));
    expect(new Set(points).size).toBe(points.length);
    expect(points).not.toContain(key(LAYOUT.door));
  });

  it('keeps each room (project) view spread out too', () => {
    const s = busy({ shop: 20, api: 12 });
    for (const room of ['shop', 'api']) {
      const view = roomView(s, room).state;
      const points = [...assignTargets(view, LAYOUT, T0, false).values()].map((t) => key(t.point));
      expect(new Set(points).size).toBe(points.length);
      expect(points).not.toContain(key(LAYOUT.door));
    }
  });

  it('only sends agents to the door once even the open floor is full', () => {
    const s = busy({ huge: 60 });
    const atDoor = [...assignTargets(s, LAYOUT, T0, false).values()].filter(
      (t) => key(t.point) === key(LAYOUT.door),
    );
    expect(atDoor.length).toBeGreaterThan(0);
  });
});

describe('the open floor', () => {
  const grid = walkableGrid(LAYOUT);
  const fixed = [
    ...LAYOUT.desks.map((d) => d.chair),
    ...LAYOUT.queue,
    ...Object.values(LAYOUT.spots).flat(),
    LAYOUT.door,
  ];

  it('is real floor, reachable from the door, never on furniture', () => {
    const door = toTile(LAYOUT.door);
    for (const pt of LAYOUT.crowd) {
      const inside = LAYOUT.blocked.some(
        (r) => pt.x >= r.x && pt.x < r.x + r.w && pt.y >= r.y && pt.y < r.y + r.h,
      );
      expect(inside, `${key(pt)} is on furniture`).toBe(false);
      expect(findPath(grid, door, toTile(pt)), `path to ${key(pt)}`).not.toBeNull();
    }
  });

  it('keeps people apart: from each other and from desks, queue and spots', () => {
    LAYOUT.crowd.forEach((a, i) => {
      for (const b of LAYOUT.crowd.slice(i + 1)) expect(near(a, b)).toBeGreaterThanOrEqual(55);
      for (const b of fixed)
        expect(near(a, b), `${key(a)} vs ${key(b)}`).toBeGreaterThanOrEqual(40);
    });
  });
});
