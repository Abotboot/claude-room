import { describe, expect, it } from 'vitest';
import { toolCallKey } from '../src/server/tool-key';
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
