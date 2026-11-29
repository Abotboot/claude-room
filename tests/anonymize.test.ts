import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { toLogEntry } from '../src/shared/log';
import { createRoom, reduce } from '../src/shared/reducer';
import { anonymizeLog, anonymizeState, codeName } from '../src/shared/anonymize';
import { hooks, withSession } from './fixtures/hooks';

const ev = (payload: unknown, at = 1_000): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

describe('codeName', () => {
  it('is stable per project, never contains the name, and differs between projects', () => {
    expect(codeName('acme-client-portal')).toBe(codeName('acme-client-portal'));
    expect(codeName('acme-client-portal')).toMatch(/^Project \d{3}$/);
    expect(codeName('acme-client-portal')).not.toBe(codeName('shop-api'));
  });
});

describe('anonymizeState', () => {
  const s = [
    withSession(hooks.sessionStart, 'a', '/w/acme-portal'),
    withSession(hooks.sessionStart, 'b', '/w/acme-portal'),
    withSession(hooks.subStart, 'a', '/w/acme-portal'),
  ].reduce((acc, p) => reduce(acc, ev(p)), createRoom());

  it('replaces project names in projects, agent names and numbered names', () => {
    const out = anonymizeState(s);
    const text = JSON.stringify(out);
    expect(text).not.toContain('acme');
    const code = codeName('acme-portal');
    expect(out.agents.a?.project).toBe(code);
    expect(out.agents.a?.name).toBe(code);
    expect(out.agents.b?.name).toBe(`${code} #2`);
  });

  it('drops the thought, which is free text that can name the project', () => {
    const withThought = {
      ...s,
      agents: Object.fromEntries(
        Object.entries(s.agents).map(([id, a]) => [id, { ...a, thought: 'acme-portal is done' }]),
      ),
    };
    expect(JSON.stringify(anonymizeState(withThought))).not.toContain('acme');
  });

  it('keeps subagent type names (they are not project names) and the source untouched', () => {
    const before = JSON.stringify(s);
    const out = anonymizeState(s);
    expect(Object.values(out.agents).some((a) => a.name === 'code-reviewer')).toBe(true);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('anonymizeLog', () => {
  it('hides the project in log entries', () => {
    const state = reduce(createRoom(), ev(withSession(hooks.sessionStart, 'a', '/w/acme-portal')));
    const entry = toLogEntry(ev(withSession(hooks.sessionStart, 'a', '/w/acme-portal')), state);
    if (!entry) throw new Error('no entry');
    const [out] = anonymizeLog([entry]);
    expect(JSON.stringify(out)).not.toContain('acme');
  });
});
