import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { noteFor } from '../src/shared/notes';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at = 1_000): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const run = (payloads: unknown[], state: RoomState = createRoom()): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, ev(p, 1_000 + i)), state);

describe('noteFor', () => {
  it('ignores events that are not notes', () => {
    const s = run([hooks.editStart]);
    expect(noteFor(ev(hooks.editStart), s)).toBeNull();
    expect(noteFor(ev(hooks.stop), s)).toBeNull();
  });

  it('flies to the door when the recipient is not in the room', () => {
    const s = run([hooks.sendMessage]);
    expect(noteFor(ev(hooks.sendMessage, 7), s)).toEqual({
      fromId: 'sess-1',
      toId: null,
      recipient: 'researcher',
      at: 7,
    });
  });

  it('finds a subagent of the same session by name', () => {
    const s = run([hooks.subStart, hooks.taskStart]);
    expect(noteFor(ev(hooks.taskStart), s)?.toId).toBe('sess-1:agent-a1');
  });

  it('finds a teammate in another session by name, case-insensitively', () => {
    const lead = run([hooks.prompt]);
    const s = run([withSession(hooks.prompt, 'mate-1', '/home/dev/researcher')], lead);
    const send = { ...hooks.sendMessage, tool_input: { recipient: 'Researcher' } };
    expect(noteFor(ev(send), s)?.toId).toBe('mate-1');
  });

  it('prefers a match in the same session over another session', () => {
    const s = run([
      withSession({ ...hooks.subStart, agent_type: 'researcher' }, 'other'),
      { ...hooks.subStart, agent_type: 'researcher' },
    ]);
    expect(noteFor(ev(hooks.sendMessage), s)?.toId).toBe('sess-1:agent-a1');
  });

  it('never sends a note to itself or to someone leaving', () => {
    const self = run([withSession(hooks.prompt, 'sess-1', '/home/dev/researcher')]);
    expect(noteFor(ev(hooks.sendMessage), self)?.toId).toBeNull();
    const leaving = run([{ ...hooks.subStart, agent_type: 'researcher' }, hooks.subStop]);
    expect(noteFor(ev(hooks.sendMessage), leaving)?.toId).toBeNull();
  });

  it('sends broadcasts to the door', () => {
    const s = run([withSession(hooks.prompt, 'mate-1', '/home/dev/researcher')]);
    const b = { ...hooks.sendMessage, tool_input: { type: 'broadcast' } };
    expect(noteFor(ev(b), s)?.toId).toBeNull();
  });
});
