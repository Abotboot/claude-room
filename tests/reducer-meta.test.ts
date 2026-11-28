import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { applyMeta, createRoom, reduce } from '../src/shared/reducer';
import type { AgentMeta } from '../src/shared/transcript-meta';
import type { RoomState } from '../src/shared/state';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at = 1_000): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const meta: AgentMeta = {
  model: 'claude-opus-4-5',
  usage: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, contextTokens: 8 },
  todos: [{ content: 'Write tests', status: 'in_progress' }],
};

const room = (): RoomState => reduce(createRoom(), ev(hooks.sessionStart));

describe('applyMeta', () => {
  it('new agents start without meta', () => {
    expect(room().agents['sess-1']).toMatchObject({ model: null, usage: null, todos: [] });
  });

  it('stores model, usage and todos on the main agent of the session', () => {
    const s = applyMeta(room(), 'sess-1', meta);
    expect(s.agents['sess-1']).toMatchObject({
      model: meta.model,
      usage: meta.usage,
      todos: [{ id: 'Write tests', text: 'Write tests', status: 'in_progress' }],
    });
  });

  it('keeps hook-reported todos while the transcript has none yet', () => {
    const hooked = applyMeta(room(), 'sess-1', meta);
    const s = applyMeta(hooked, 'sess-1', { ...meta, todos: null });
    expect(s.agents['sess-1']?.todos).toEqual(hooked.agents['sess-1']?.todos);
  });

  it('clears the board when the transcript clears its list', () => {
    const hooked = applyMeta(room(), 'sess-1', meta);
    const s = applyMeta(hooked, 'sess-1', { ...meta, todos: [] });
    expect(s.agents['sess-1']?.todos).toEqual([]);
  });

  it('does not change updatedAt or status', () => {
    const before = room();
    const s = applyMeta(before, 'sess-1', meta);
    expect(s.agents['sess-1']?.updatedAt).toBe(before.agents['sess-1']?.updatedAt);
    expect(s.agents['sess-1']?.status).toBe(before.agents['sess-1']?.status);
  });

  it('is a no-op for unknown sessions and leaving agents', () => {
    const s = room();
    expect(applyMeta(s, 'nope', meta)).toBe(s);
    const left = reduce(s, ev(hooks.sessionEnd));
    expect(left.agents['sess-1']?.status).toBe('leaving');
    expect(applyMeta(left, 'sess-1', meta)).toBe(left);
  });

  it('only touches the main agent, not other sessions', () => {
    const two = reduce(room(), ev(withSession(hooks.sessionStart, 'sess-2')));
    const s = applyMeta(two, 'sess-1', meta);
    expect(s.agents['sess-2']).toBe(two.agents['sess-2']);
  });

  it('returns the same state when nothing changed', () => {
    const s = applyMeta(room(), 'sess-1', meta);
    expect(applyMeta(s, 'sess-1', { ...meta, todos: [...(meta.todos ?? [])] })).toBe(s);
  });

  it('does not mutate the input', () => {
    const before = room();
    const snapshot = JSON.stringify(before);
    applyMeta(before, 'sess-1', meta);
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('later hook events keep the meta', () => {
    const s = reduce(applyMeta(room(), 'sess-1', meta), ev(hooks.editStart, 2_000));
    expect(s.agents['sess-1']?.model).toBe('claude-opus-4-5');
  });
});
