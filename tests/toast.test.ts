import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { newWaits } from '../web/src/ui/toast-plan';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const run = (events: RoomEvent[]): RoomState => events.reduce(reduce, createRoom());

describe('newWaits', () => {
  const base = run([ev(hooks.sessionStart, 1), ev(withSession(hooks.sessionStart, 'sess-2'), 2)]);
  const asking = reduce(base, ev(hooks.permission, 3));

  it('lists agents that just joined the boss queue, with a toast line', () => {
    const r = newWaits(new Set(), asking, false);
    expect(r.toasts).toHaveLength(1);
    expect(r.toasts[0]).toMatchObject({ agentId: 'sess-1' });
    expect(r.toasts[0]?.text).toContain('needs you');
  });

  it('shows each wait once', () => {
    const first = newWaits(new Set(), asking, false);
    expect(newWaits(first.seen, asking, false).toasts).toHaveLength(0);
  });

  it('hides the question in privacy mode', () => {
    const r = newWaits(new Set(), asking, true);
    expect(r.toasts[0]?.text).toBe('shop needs you at the boss queue');
  });

  it('forgets waits that ended, so a new ask toasts again', () => {
    const first = newWaits(new Set(), asking, false);
    const answered = reduce(asking, ev(hooks.editEnd, 4));
    const cleared = newWaits(first.seen, answered, false);
    expect(cleared.seen.size).toBe(0);
    const again = reduce(answered, ev(hooks.permission, 5));
    expect(newWaits(cleared.seen, again, false).toasts).toHaveLength(1);
  });

  it('does not toast waits that were already there on first load', () => {
    expect(newWaits(null, asking, false).toasts).toHaveLength(0);
  });
});

describe('newStuck', () => {
  const stuckAgent = (id: string, reason: 'same-error' | 'edit-loop', text: string) =>
    ({ id, name: id, status: 'working', stuck: { reason, text } }) as never;

  it('toasts once when an agent starts looking stuck, and again for a new reason', async () => {
    const { newStuck } = await import('../web/src/ui/toast-plan');
    const room = (agents: unknown[]) =>
      ({
        agents: Object.fromEntries((agents as { id: string }[]).map((a) => [a.id, a])),
        bossQueue: [],
        deskCount: 6,
      }) as never;
    const a = stuckAgent('shop', 'same-error', 'Hit the same error 3 times');
    const first = newStuck(new Set(), room([a]));
    expect(first.toasts).toEqual([
      {
        agentId: 'shop',
        key: 'shop:same-error',
        text: 'shop looks stuck: Hit the same error 3 times',
      },
    ]);
    expect(newStuck(first.seen, room([a])).toasts).toEqual([]);
    const b = stuckAgent(
      'shop',
      'edit-loop',
      'Edited a.ts 6 times in 5 minutes, with failures in between',
    );
    expect(newStuck(first.seen, room([b])).toasts).toHaveLength(1);
    expect(newStuck(null, room([a])).toasts).toEqual([]); // already stuck on page load: quiet
  });
});
