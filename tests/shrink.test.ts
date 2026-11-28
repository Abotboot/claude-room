import { describe, expect, it } from 'vitest';
import { permissionBody, shrinkPayload, MAX_FIELD, MAX_PERMISSION_BODY } from '../src/cli/shrink';

describe('shrinkPayload', () => {
  it('drops tool_response and cuts long tool_input strings', () => {
    const out = shrinkPayload({
      session_id: 's',
      tool_input: { content: 'x'.repeat(MAX_FIELD + 50), file_path: '/a.ts', nested: { y: 1 } },
      tool_response: { stdout: 'huge' },
    }) as Record<string, Record<string, unknown>>;
    expect(out.tool_response).toBeUndefined();
    expect((out.tool_input?.content as string).length).toBe(MAX_FIELD + 1);
    expect(out.tool_input?.file_path).toBe('/a.ts');
    expect(out.tool_input?.nested).toEqual({ y: 1 });
  });

  it('passes through non-objects', () => {
    expect(shrinkPayload('x')).toBe('x');
    expect(shrinkPayload({ session_id: 's' })).toEqual({ session_id: 's' });
  });
});

describe('permissionBody', () => {
  it('keeps the whole tool input so the server can see everything the boss approves', () => {
    const command = 'x'.repeat(5_000);
    const body = permissionBody({ session_id: 's', tool_input: { command }, tool_response: 'r' });
    expect(JSON.parse(body ?? '')).toEqual({ session_id: 's', tool_input: { command } });
  });

  it('returns null for payloads too big to send, so Claude asks in the terminal', () => {
    const huge = { session_id: 's', tool_input: { content: 'x'.repeat(MAX_PERMISSION_BODY) } };
    expect(permissionBody(huge)).toBeNull();
  });
});
