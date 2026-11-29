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

  it("shows the pull request of the agent's branch, never in privacy mode", () => {
    const pr = {
      repo: 'octo/shop',
      number: 12,
      title: 'Auth',
      branch: 'feat/auth',
      url: 'https://github.com/octo/shop/pull/12',
      draft: false,
      mine: true,
      checks: 'success' as const,
    };
    const asked: string[] = [];
    const prFor = (cwd: string) => (asked.push(cwd), pr);
    const card = deskCard(state, desk, log, false, Date.now(), prFor);
    expect(card.pr).toEqual({ text: 'Pull request #12: checks passed', url: pr.url });
    expect(asked).toEqual([state.agents['sess-1']?.cwd]);
    expect(deskCard(state, desk, log, true, Date.now(), prFor).pr).toBeNull();
    expect(deskCard(state, desk, log, false).pr).toBeNull();
  });

  it('describes a free desk', () => {
    const card = deskCard(state, (desk + 1) % 6, log, false);
    expect(card.agentId).toBeNull();
    expect(card.who).toBe('Free desk');
    expect(card.recent).toEqual([]);
  });
});

describe('deskCard in a project room', () => {
  it('uses the room’s own desk numbers, so the card shows that room’s agent', async () => {
    const { roomMembers, roomView } = await import('../web/src/scene/rooms');
    const { withSession } = await import('./fixtures/hooks');
    let state = createRoom();
    for (const [id, cwd] of [
      ['a1', '/w/alpha'],
      ['b1', '/w/beta'],
    ] as const)
      state = reduce(state, ev(withSession(hooks.sessionStart, id, cwd), 1_000));
    const room = roomMembers(roomView(state, 'beta'));
    const desk = room.agents.b1?.deskIndex ?? -1;
    expect(desk).toBeGreaterThanOrEqual(0);
    expect(deskCard(room, desk, [], false).agentId).toBe('b1');
  });
});

describe('deskCard resume command', () => {
  it('offers the resume command, but never in privacy mode', () => {
    const { state, log } = run([hooks.sessionStart, hooks.prompt]);
    const desk = state.agents['sess-1']?.deskIndex ?? 0;
    expect(deskCard(state, desk, log, false).resume).toBe(
      "cd '/home/dev/shop' && claude --resume sess-1",
    );
    expect(deskCard(state, desk, log, true).resume).toBeNull();
  });
});

describe('deskCard personality', () => {
  it("shows the worker's quirk and mood", async () => {
    const { quirkOf } = await import('../src/shared/personality');
    const { state, log } = run([hooks.sessionStart, hooks.prompt]);
    const desk = state.agents['sess-1']?.deskIndex ?? 0;
    const noon = new Date(2026, 10, 29, 12).getTime();
    expect(deskCard(state, desk, log, false, noon).personality).toBe(
      `${quirkOf('shop').label} · focused`,
    );
  });
});
