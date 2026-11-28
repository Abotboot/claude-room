import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { applyMeta, createRoom, reduce } from '../src/shared/reducer';
import { parseStoredEvent } from '../src/shared/stored-event';
import { safeModelId } from '../src/shared/models';
import { hooks } from './fixtures/hooks';

const ev = (payload: unknown, at = 1_000): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const started = (model: unknown) => reduce(createRoom(), ev({ ...hooks.sessionStart, model }));

describe('model from the SessionStart hook', () => {
  it('reads a valid model id on session start only', () => {
    expect(ev({ ...hooks.sessionStart, model: 'claude-sonnet-5-5' }).model).toBe(
      'claude-sonnet-5-5',
    );
    expect(ev({ ...hooks.bashStart, model: 'claude-sonnet-5-5' }).model).toBeNull();
  });

  it('rejects junk model values', () => {
    expect(ev({ ...hooks.sessionStart, model: '<script>' }).model).toBeNull();
    expect(ev({ ...hooks.sessionStart, model: 42 }).model).toBeNull();
    expect(ev({ ...hooks.sessionStart, model: 'x'.repeat(101) }).model).toBeNull();
    expect(ev(hooks.sessionStart).model).toBeNull();
  });

  it('gives the new main agent its hat before the transcript is read', () => {
    expect(started('claude-opus-5-5').agents['sess-1']?.model).toBe('claude-opus-5-5');
  });

  it('fills a missing model when an existing session restarts', () => {
    const s = reduce(started(undefined), ev({ ...hooks.sessionStart, model: 'claude-haiku-5-5' }));
    expect(s.agents['sess-1']?.model).toBe('claude-haiku-5-5');
  });

  it('keeps the hook model when the transcript has none, and lets the transcript win', () => {
    const usage = { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, contextTokens: 2 };
    const s = started('claude-opus-5-5');
    expect(applyMeta(s, 'sess-1', { model: null, usage, todos: [] }).agents['sess-1']?.model).toBe(
      'claude-opus-5-5',
    );
    const t = applyMeta(s, 'sess-1', { model: 'claude-sonnet-5-5', usage, todos: [] });
    expect(t.agents['sess-1']?.model).toBe('claude-sonnet-5-5');
  });

  it('loads stored events from before this field existed', () => {
    const e = ev({ ...hooks.sessionStart, model: 'claude-opus-5-5' });
    const { model: _drop, ...old } = e;
    expect(parseStoredEvent(old)?.model).toBeNull();
    expect(parseStoredEvent(e)?.model).toBe('claude-opus-5-5');
  });

  it('safeModelId accepts the 1M variant suffix', () => {
    expect(safeModelId('claude-opus-5-5[1m]')).toBe('claude-opus-5-5[1m]');
    expect(safeModelId('')).toBeNull();
  });
});
