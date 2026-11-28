import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { toLogEntry, type LogEntry } from '../src/shared/log';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { deskCard, RECENT_MAX } from '../web/src/ui/desk-card';
import { hooks } from './fixtures/hooks';

const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

function run(payloads: unknown[]): { state: RoomState; log: LogEntry[] } {
  let state = createRoom();
  const log: LogEntry[] = [];
  payloads.forEach((p, i) => {
    const e = ev(p, 1_000 * (i + 1));
    state = reduce(state, e);
    const entry = toLogEntry(e, state);
    if (entry) log.push(entry);
  });
  return { state, log };
}

describe('deskCard', () => {
  const { state, log } = run([hooks.sessionStart, hooks.prompt, hooks.editStart]);
  const desk = state.agents['sess-1']?.deskIndex ?? 0;

  it('shows who sits at the desk, what they are doing and their screen', () => {
    const card = deskCard(state, desk, log, false);
    expect(card.title).toBe(`Desk ${desk + 1}`);
    expect(card.agentId).toBe('sess-1');
    expect(card.who).toBe('shop');
    expect(card.doing).toMatch(/Editing/);
    expect(card.screen.lines.length).toBeGreaterThan(0);
  });

  it('lists that agent’s latest actions, newest first, capped', () => {
    const card = deskCard(state, desk, log, false);
    expect(card.recent.length).toBeGreaterThan(0);
    expect(card.recent.length).toBeLessThanOrEqual(RECENT_MAX);
    expect(card.recent[0]?.at).toBeGreaterThanOrEqual(card.recent.at(-1)?.at ?? 0);
  });

  it('hides the code in privacy mode', () => {
    const open = deskCard(state, desk, log, false);
    const hidden = deskCard(state, desk, log, true);
    expect(hidden.screen.lines.map((l) => l.text).join()).not.toBe(
      open.screen.lines.map((l) => l.text).join(),
    );
  });

  it('describes a free desk', () => {
    const card = deskCard(state, (desk + 1) % 6, log, false);
    expect(card.agentId).toBeNull();
    expect(card.who).toBe('Free desk');
    expect(card.recent).toEqual([]);
  });
});
