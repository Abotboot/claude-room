import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { LEAVE_MS } from '../src/shared/reducer';
import { replayStartAt, replayState } from '../src/shared/replay';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

describe('replayStartAt', () => {
  it('falls back to the window start when nothing was recorded', () => {
    expect(replayStartAt([], 500)).toBe(500);
  });

  it('starts at the first event that puts someone in the office', () => {
    const events = [ev(hooks.sessionStart, 1_000), ev(hooks.prompt, 2_000)];
    expect(replayStartAt(events, 0)).toBe(1_000);
    expect(Object.keys(replayState(events, 1_000).agents)).toHaveLength(1);
  });

  it('skips an old session that only leaves at the start of the window', () => {
    const events = [
      ev(hooks.sessionEnd, 1_000),
      ev(withSession(hooks.sessionStart, 'sess-2', '/home/dev/api'), 1_000 + LEAVE_MS + 60_000),
    ];
    const t = replayStartAt(events, 0);
    expect(t).toBe(1_000 + LEAVE_MS + 60_000);
    expect(replayState(events, t).agents['sess-2']).toBeDefined();
  });

  it('uses the first event when nobody ever stays', () => {
    expect(replayStartAt([ev(hooks.sessionEnd, 1_000)], 0)).toBe(1_000);
  });
});
