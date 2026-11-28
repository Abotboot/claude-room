import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { inputDigest, toolCallKey } from '../src/server/tool-key';
import { hooks } from './fixtures/hooks';

describe('toolCallKey', () => {
  it('is the same for the permission request and the tool that finished', () => {
    const done = { ...hooks.permission, hook_event_name: 'PostToolUse', tool_response: {} };
    expect(toolCallKey(hooks.permission)).toMatch(/^[a-f0-9]{64}$/);
    expect(toolCallKey(done)).toBe(toolCallKey(hooks.permission));
  });

  it('differs for another input or another tool', () => {
    const other = { ...hooks.permission, tool_input: { command: 'rm -rf dist' } };
    const read = { ...hooks.permission, tool_name: 'Read' };
    expect(toolCallKey(other)).not.toBe(toolCallKey(hooks.permission));
    expect(toolCallKey(read)).not.toBe(toolCallKey(hooks.permission));
  });

  it('is null for payloads without a tool', () => {
    expect(toolCallKey(hooks.sessionStart)).toBeNull();
    expect(toolCallKey('nope')).toBeNull();
    expect(toolCallKey(null)).toBeNull();
  });
});

describe('inputDigest', () => {
  it('hashes the exact tool input JSON and gives its length', () => {
    const d = inputDigest({ command: 'ls' });
    expect(d.inputSha256).toBe(createHash('sha256').update('{"command":"ls"}').digest('hex'));
    expect(d.inputLength).toBe(16);
    expect(inputDigest(undefined).inputLength).toBe(4);
  });

  it('copes with input JSON cannot encode', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(inputDigest(cyclic)).toEqual({ inputSha256: '', inputLength: 0 });
  });
});
