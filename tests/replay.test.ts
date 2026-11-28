import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { createRoom, reduce, tick, LEAVE_MS } from '../src/shared/reducer';
import { advanceReplay, logUntil, markersOf, replayState, startReplay } from '../src/shared/replay';
import { parseStoredEvent, withoutDetail } from '../src/shared/stored-event';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const story: RoomEvent[] = [
  ev(hooks.sessionStart, 1_000),
  ev(hooks.prompt, 2_000),
  ev(hooks.editStart, 3_000),
  ev(hooks.permission, 4_000),
  ev(hooks.editEnd, 5_000),
  ev(hooks.bashFail, 6_000),
  ev(
    {
      ...hooks.bashStart,
      tool_input: { command: 'git commit -m "fix: login"' },
    },
    7_000,
  ),
  ev(withSession(hooks.sessionStart, 'sess-2', '/home/dev/api'), 7_500),
  ev(hooks.stop, 8_000),
];

describe('replayState', () => {
  it('matches folding the same reducer over the events', () => {
    const live = story.reduce((s, e) => reduce(s, e), createRoom());
    expect(replayState(story, 8_000)).toEqual(live);
  });

  it('only applies events up to the given time', () => {
    const s = replayState(story, 4_500);
    expect(s.bossQueue).toEqual(['sess-1']);
    expect(s.agents['sess-2']).toBeUndefined();
  });

  it('applies time-based cleanup at the replay time', () => {
    const leaving = [ev(hooks.sessionStart, 1_000), ev(hooks.sessionEnd, 2_000)];
    expect(replayState(leaving, 2_500).agents['sess-1']?.status).toBe('leaving');
    expect(replayState(leaving, 2_000 + LEAVE_MS + 1).agents['sess-1']).toBeUndefined();
    expect(replayState(leaving, 2_000 + LEAVE_MS + 1)).toEqual(
      tick(reduce(reduce(createRoom(), leaving[0]!), leaving[1]!), 2_000 + LEAVE_MS + 1),
    );
  });

  it('returns an empty room before the first event', () => {
    expect(replayState(story, 0)).toEqual(createRoom());
  });
});

describe('advanceReplay', () => {
  it('steps forward incrementally to the same state as a full replay', () => {
    let cursor = startReplay();
    for (const t of [1_500, 3_500, 6_200, 9_000]) {
      cursor = advanceReplay(cursor, story, t);
      expect(cursor.state).toEqual(replayState(story, t));
    }
    expect(cursor.index).toBe(story.length);
  });

  it('seeking backwards recomputes from the start', () => {
    const far = advanceReplay(startReplay(), story, 9_000);
    const back = advanceReplay(far, story, 3_500);
    expect(back.state).toEqual(replayState(story, 3_500));
    expect(back.at).toBe(3_500);
  });

  it('does not mutate the previous cursor', () => {
    const a = advanceReplay(startReplay(), story, 2_000);
    const snapshot = JSON.stringify(a);
    advanceReplay(a, story, 9_000);
    expect(JSON.stringify(a)).toBe(snapshot);
  });
});

describe('markersOf', () => {
  it('marks boss visits, errors and commits', () => {
    expect(markersOf(story)).toEqual([
      { at: 4_000, kind: 'boss', label: 'Can I run: $ npm install left-pad?' },
      { at: 6_000, kind: 'error', label: 'Failed: $ npm test' },
      { at: 7_000, kind: 'commit', label: '$ git commit -m "fix: login"' },
    ]);
  });

  it('detects commits from the Bash description too', () => {
    const e = ev(
      { ...hooks.bashStart, tool_input: { command: 'x', description: 'Commit the fix' } },
      1,
    );
    expect(markersOf([e])).toEqual([{ at: 1, kind: 'commit', label: 'Commit the fix' }]);
  });

  it('ignores commit-like text outside the terminal', () => {
    const e = ev({ ...hooks.editStart, tool_input: { file_path: '/x/commit.ts' } }, 1);
    expect(markersOf([e])).toEqual([]);
  });
});

describe('logUntil', () => {
  it('builds the activity log up to a time, newest last, capped', () => {
    const all = logUntil(story, 9_000, 100);
    expect(all.map((l) => l.text)[0]).toBe('Arrived at the office');
    expect(all.every((l) => l.at <= 9_000)).toBe(true);
    const capped = logUntil(story, 9_000, 2);
    expect(capped).toHaveLength(2);
    expect(capped[1]?.text).toBe('Finished the task');
    expect(logUntil(story, 1_500, 10)).toHaveLength(1);
  });
});

describe('parseStoredEvent', () => {
  it('accepts a real room event', () => {
    expect(parseStoredEvent(story[2])).toEqual(withoutDetail(story[2]!));
  });

  it('rejects malformed or oversized data', () => {
    expect(parseStoredEvent(null)).toBeNull();
    expect(parseStoredEvent({ ...story[0], kind: 'boom' })).toBeNull();
    expect(parseStoredEvent({ ...story[0], at: 'soon' })).toBeNull();
    expect(parseStoredEvent({ ...story[0], message: 'x'.repeat(20_000) })).toBeNull();
    expect(parseStoredEvent({ ...story[2], activity: { kind: 'typing', label: 5 } })).toBeNull();
  });

  it('round-trips todo changes so replay redraws the whiteboard', () => {
    const write = ev(
      {
        ...hooks.bashStart,
        tool_name: 'TodoWrite',
        tool_input: { todos: [{ content: 'Ship', status: 'pending' }] },
      },
      9_000,
    );
    expect(write.todos).not.toBeNull();
    expect(parseStoredEvent(write)).toEqual(write);
    const update = ev(
      {
        ...hooks.bashStart,
        tool_name: 'TaskUpdate',
        tool_input: { taskId: '1', status: 'completed' },
      },
      9_100,
    );
    expect(parseStoredEvent(update)).toEqual(update);
  });

  it('reads older stored events without todos as no todo change', () => {
    const { todos: _drop, ...old } = story[2]!;
    expect(parseStoredEvent(old)).toEqual({ ...withoutDetail(story[2]!), todos: null });
  });

  it('rejects oversized todo lists', () => {
    const todos = {
      op: 'replace',
      todos: Array.from({ length: 500 }, (_, i) => ({ id: `${i}`, text: 'x', status: 'pending' })),
    };
    expect(parseStoredEvent({ ...story[2], todos })).toBeNull();
  });
});
