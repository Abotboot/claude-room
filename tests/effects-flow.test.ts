import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { toLogEntry } from '../src/shared/log';
import { privateState } from '../src/shared/privacy';
import { redactEvent } from '../src/shared/redact';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { parseStoredEvent } from '../src/shared/stored-event';
import { hooks } from './fixtures/hooks';

const ev = (payload: unknown, at = 1_000): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const run = (payloads: unknown[]): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, ev(p, 1_000 + i * 10)), createRoom());

const base = { session_id: 'sess-1', cwd: '/home/dev/shop' };
const bash = (hook: string, command: string) => ({
  ...base,
  hook_event_name: hook,
  tool_name: 'Bash',
  tool_input: { command },
});
const testsPass = bash('PostToolUse', 'npm test');
const testsFail = bash('PostToolUseFailure', 'npm test');
const mcpStart = {
  ...base,
  hook_event_name: 'PreToolUse',
  tool_name: 'mcp__claude_ai_Linear__list_issues',
  tool_input: {},
};

describe('events carry effects', () => {
  it('maps Bash results and MCP starts to effects', () => {
    expect(ev(testsPass).effect).toEqual({ kind: 'tests_pass', label: null });
    expect(ev(testsFail).effect).toEqual({ kind: 'tests_fail', label: null });
    expect(ev(bash('PreToolUse', 'npm test')).effect).toBeNull();
    expect(ev(mcpStart).effect).toEqual({ kind: 'courier', label: 'Linear' });
    expect(ev(hooks.prompt).effect).toBeNull();
    expect(ev(hooks.editEnd).effect).toBeNull();
  });
});

describe('reducer remembers the latest effect per agent', () => {
  it('stamps the effect with the event time and keeps it until the next one', () => {
    const s = run([hooks.sessionStart, bash('PreToolUse', 'npm test'), testsPass]);
    expect(s.agents['sess-1']?.effect).toEqual({ kind: 'tests_pass', label: null, at: 1_020 });
    const later = run([hooks.sessionStart, testsPass, hooks.editStart]);
    expect(later.agents['sess-1']?.effect).toEqual({ kind: 'tests_pass', label: null, at: 1_010 });
  });

  it('starts with no effect and records couriers and failures', () => {
    expect(run([hooks.sessionStart]).agents['sess-1']?.effect).toBeNull();
    expect(run([hooks.sessionStart, mcpStart]).agents['sess-1']?.effect?.kind).toBe('courier');
    const failed = run([hooks.sessionStart, testsFail]).agents['sess-1'];
    expect(failed?.effect?.kind).toBe('tests_fail');
    expect(failed?.status).toBe('error');
  });
});

describe('log', () => {
  it('logs celebrations that would otherwise be silent tool ends', () => {
    const state = run([hooks.sessionStart]);
    const text = (p: unknown) => toLogEntry(ev(p), state)?.text ?? null;
    expect(text(testsPass)).toBe('Tests passed');
    expect(text(bash('PostToolUse', 'git commit -m x'))).toBe('Committed');
    expect(text(bash('PostToolUse', 'git push'))).toBe('Pushed');
    expect(text(bash('PostToolUse', 'pnpm build'))).toBe('Build passed');
    expect(text(testsFail)).toBe('Failed: $ npm test');
    expect(text(bash('PostToolUse', 'ls'))).toBeNull();
    expect(text(bash('PostToolUseFailure', 'ls'))).toBe('Failed: $ ls');
  });
});

describe('privacy and redaction', () => {
  it('hides the courier label in privacy mode', () => {
    const s = run([hooks.sessionStart, mcpStart]);
    const p = privateState(s);
    expect(p.agents['sess-1']?.effect).toEqual({ kind: 'courier', label: null, at: 1_010 });
    expect(s.agents['sess-1']?.effect?.label).toBe('Linear');
  });

  it('redacts effect labels like every other string', () => {
    const e = {
      ...ev(mcpStart),
      effect: { kind: 'courier' as const, label: 'sk-abcdefghijklmnopqrstu' },
    };
    expect(redactEvent(e).effect?.label).toBe('***');
    expect(redactEvent(ev(testsPass)).effect).toEqual({ kind: 'tests_pass', label: null });
  });
});

describe('stored events', () => {
  it('round-trips effects and accepts old events without one', () => {
    const e = ev(mcpStart);
    expect(parseStoredEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
    const { effect: _drop, ...old } = ev(hooks.prompt);
    expect(parseStoredEvent(old)?.effect).toBeNull();
    expect(parseStoredEvent({ ...e, effect: { kind: 'fireworks', label: null } })).toBeNull();
  });

  it('round-trips notes and idle teammates, and accepts old events without a recipient', () => {
    const note = ev(hooks.sendMessage);
    expect(parseStoredEvent(JSON.parse(JSON.stringify(note)))).toEqual(note);
    const idle = ev({ ...base, hook_event_name: 'TeammateIdle', teammate_name: 'dev' });
    expect(parseStoredEvent(JSON.parse(JSON.stringify(idle)))).toEqual(idle);
    const { recipient: _drop, ...old } = ev(hooks.prompt);
    expect(parseStoredEvent(old)?.recipient).toBeNull();
  });
});
