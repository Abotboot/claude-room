import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import { compactSummary, formatWaited } from '../web/src/ui/compact';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const state = [
  ev(hooks.sessionStart, 1_000),
  ev(withSession(hooks.sessionStart, 'sess-2', '/home/dev/blog'), 1_000),
  ev(withSession(hooks.prompt, 'sess-2', '/home/dev/blog'), 2_000),
  ev(hooks.permission, 10_000),
].reduce(reduce, createRoom());

describe('compactSummary', () => {
  it('counts who works and lists the boss queue in order with waiting time', () => {
    const s = compactSummary(state, false, 40_000);
    expect(s.working).toBe(1);
    expect(s.waiting).toBe(1);
    expect(s.queue).toEqual([
      { id: 'sess-1', name: 'shop', question: expect.stringContaining('Can I'), waited: '30s' },
    ]);
  });

  it('hides questions in privacy mode', () => {
    expect(compactSummary(state, true, 40_000).queue[0]?.question).toBe('');
  });

  it('is calm when nobody waits', () => {
    const s = compactSummary(createRoom(), false, 0);
    expect(s).toEqual({ working: 0, waiting: 0, queue: [] });
  });
});

describe('formatWaited', () => {
  it('shows seconds, then minutes', () => {
    expect(formatWaited(5_400)).toBe('5s');
    expect(formatWaited(125_000)).toBe('2m 05s');
  });
});
