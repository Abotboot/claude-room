import { describe, expect, it } from 'vitest';
import { toRoomEvent } from '../src/shared/events';
import { toLogEntry, type LogEntry } from '../src/shared/log';
import { PRIVATE_QUESTION } from '../src/shared/privacy';
import { createRoom, reduce } from '../src/shared/reducer';
import { emptyConfig } from '../src/shared/config';
import type { RoomState } from '../src/shared/state';
import { forPhone } from '../src/server/phone-feed';
import { hooks } from './fixtures/hooks';

const roomWithQuestion = (): { state: RoomState; entry: LogEntry } => {
  let state = createRoom();
  let entry: LogEntry | null = null;
  for (const raw of [hooks.sessionStart, hooks.permission]) {
    const e = toRoomEvent(raw, 1_000);
    if (!e) throw new Error('bad fixture');
    state = reduce(state, e);
    entry = toLogEntry(e, state) ?? entry;
  }
  if (!entry) throw new Error('no log entry');
  return { state, entry };
};

describe('phone feed', () => {
  it('redacts state updates', () => {
    const { state } = roomWithQuestion();
    const out = forPhone({ type: 'state', state });
    expect(out.type === 'state' && out.state.agents['sess-1']?.question).toBe(PRIVATE_QUESTION);
    // The original is untouched.
    expect(state.agents['sess-1']?.question).not.toBe(PRIVATE_QUESTION);
  });

  it('redacts log entries', () => {
    const { entry } = roomWithQuestion();
    expect(entry.text).toContain('left-pad');
    const out = forPhone({ type: 'event', entry });
    expect(out.type === 'event' && out.entry.text).not.toContain('left-pad');
  });

  it('redacts the hello snapshot', () => {
    const { state, entry } = roomWithQuestion();
    const out = forPhone({
      type: 'hello',
      state,
      log: [entry],
      config: emptyConfig(),
      approvals: [],
    });
    expect(out.type === 'hello' && out.log[0]?.text).not.toContain('left-pad');
  });

  it('never sends pending approvals to a phone', () => {
    const { state } = roomWithQuestion();
    const item = {
      id: 'a'.repeat(32),
      nonce: 'b'.repeat(32),
      agentId: 'sess-1',
      tool: 'Bash',
      detail: 'rm -rf build',
      truncated: false,
      createdAt: 1,
    };
    const hello = forPhone({
      type: 'hello',
      state,
      log: [],
      config: emptyConfig(),
      approvals: [item],
    });
    expect(hello.type === 'hello' && hello.approvals).toEqual([]);
    const update = forPhone({ type: 'approvals', items: [item] });
    expect(update.type === 'approvals' && update.items).toEqual([]);
  });

  it('passes config through without the daily budget', () => {
    const msg = { type: 'config' as const, config: emptyConfig() };
    expect(forPhone(msg)).toEqual(msg);
    const budgeted = { type: 'config' as const, config: { ...emptyConfig(), dailyBudgetUsd: 5 } };
    expect(forPhone(budgeted)).toEqual(msg);
    const hello = forPhone({
      type: 'hello',
      state: createRoom(),
      log: [],
      config: budgeted.config,
      approvals: [],
    });
    expect(hello.type === 'hello' && hello.config).toEqual(emptyConfig());
  });
});
