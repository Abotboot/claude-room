import { describe, expect, it } from 'vitest';
import { DETAIL_CAP, MAX_EDITS, extractDetail } from '../src/shared/detail';
import { toRoomEvent } from '../src/shared/events';
import { MASK } from '../src/shared/redact';
import { createRoom, reduce } from '../src/shared/reducer';
import { hooks } from './fixtures/hooks';

// Fake secrets are assembled at runtime so secret scanners don't flag this file.
const KEY = ['sk-', 'proj-', 'Ab3dEf6hIj9kLm2nOp5qRs8t'].join('');

describe('extractDetail', () => {
  it('returns null for tools without a detail view', () => {
    expect(extractDetail('Read', { file_path: '/a.ts' })).toBeNull();
    expect(extractDetail('mcp__x__y', {})).toBeNull();
  });

  it('returns null for malformed input', () => {
    expect(extractDetail('Edit', null)).toBeNull();
    expect(extractDetail('Edit', 'nope')).toBeNull();
    expect(extractDetail('Edit', { file_path: 3 })).toBeNull();
    expect(extractDetail('Bash', {})).toBeNull();
    expect(extractDetail('Write', { file_path: '/a' })).toBeNull();
  });

  it('carries an Edit as file + one old/new pair', () => {
    expect(
      extractDetail('Edit', { file_path: '/p/a.ts', old_string: 'x = 1', new_string: 'x = 2' }),
    ).toEqual({
      kind: 'edit',
      file: '/p/a.ts',
      edits: [{ oldText: 'x = 1', newText: 'x = 2' }],
      truncated: false,
    });
  });

  it('carries MultiEdit edits, capped in count', () => {
    const edits = Array.from({ length: MAX_EDITS + 3 }, (_, i) => ({
      old_string: `a${i}`,
      new_string: `b${i}`,
    }));
    const d = extractDetail('MultiEdit', { file_path: '/p/a.ts', edits });
    expect(d?.kind).toBe('edit');
    if (d?.kind !== 'edit') return;
    expect(d.edits).toHaveLength(MAX_EDITS);
    expect(d.edits[0]).toEqual({ oldText: 'a0', newText: 'b0' });
    expect(d.truncated).toBe(true);
  });

  it('caps each side of an edit', () => {
    const big = 'x'.repeat(DETAIL_CAP * 3);
    const d = extractDetail('Edit', { file_path: '/a', old_string: big, new_string: 'y' });
    if (d?.kind !== 'edit') throw new Error('expected edit');
    expect(d.edits[0]?.oldText.length).toBe(DETAIL_CAP);
    expect(d.truncated).toBe(true);
  });

  it('carries the start of a Write', () => {
    const d = extractDetail('Write', { file_path: '/a.ts', content: 'const a = 1;\n' });
    expect(d).toEqual({
      kind: 'write',
      file: '/a.ts',
      content: 'const a = 1;\n',
      truncated: false,
    });
    const long = extractDetail('Write', { file_path: '/a.ts', content: 'y'.repeat(9000) });
    if (long?.kind !== 'write') throw new Error('expected write');
    expect(long.content.length).toBe(DETAIL_CAP);
    expect(long.truncated).toBe(true);
  });

  it('carries a Bash command and description', () => {
    expect(extractDetail('Bash', { command: 'npm test', description: 'Run tests' })).toEqual({
      kind: 'bash',
      command: 'npm test',
      description: 'Run tests',
      truncated: false,
    });
    expect(extractDetail('Bash', { command: 'ls' })).toMatchObject({ description: null });
  });

  it('redacts secrets everywhere', () => {
    const edit = extractDetail('Edit', {
      file_path: '/p/.env',
      old_string: `OPENAI_API_KEY=${KEY}`,
      new_string: 'OPENAI_API_KEY=',
    });
    expect(JSON.stringify(edit)).not.toContain('Ab3dEf');
    expect(JSON.stringify(edit)).toContain(MASK);
    const bash = extractDetail('Bash', { command: `curl -H "Authorization: Bearer ${KEY}"` });
    expect(JSON.stringify(bash)).not.toContain('Ab3dEf');
    const write = extractDetail('Write', { file_path: '/a', content: `token: ${KEY}\n` });
    expect(JSON.stringify(write)).not.toContain('Ab3dEf');
  });

  it('redacts before capping so a secret on the cap boundary is not half-leaked', () => {
    const pad = 'a'.repeat(DETAIL_CAP - 10);
    const d = extractDetail('Write', { file_path: '/a', content: `${pad} ${KEY}` });
    if (d?.kind !== 'write') throw new Error('expected write');
    expect(d.content).not.toMatch(/sk-proj/);
  });
});

describe('detail through events and state', () => {
  it('attaches detail to tool_start events only', () => {
    expect(toRoomEvent(hooks.editStart, 1)?.detail).toEqual({
      kind: 'edit',
      file: '/home/dev/shop/src/auth/auth.service.ts',
      edits: [{ oldText: 'a', newText: 'b' }],
      truncated: false,
    });
    expect(toRoomEvent(hooks.bashFail, 1)?.detail).toBeNull();
    expect(toRoomEvent(hooks.sessionStart, 1)?.detail).toBeNull();
  });

  it('attaches detail to permission requests so the boss can see the command', () => {
    expect(toRoomEvent(hooks.permission, 1)?.detail).toMatchObject({
      kind: 'bash',
      command: 'npm install left-pad',
    });
  });

  it('keeps the last detail on the agent across tools without one', () => {
    const at = (p: unknown, t: number) => {
      const e = toRoomEvent(p, t);
      if (!e) throw new Error('bad fixture');
      return e;
    };
    let s = reduce(createRoom(), at(hooks.sessionStart, 1));
    expect(s.agents['sess-1']?.detail).toBeNull();
    s = reduce(s, at(hooks.bashStart, 2));
    expect(s.agents['sess-1']?.detail).toMatchObject({ kind: 'bash', command: 'npm test' });
    s = reduce(s, at(hooks.subTool, 3));
    s = reduce(s, at({ ...hooks.subTool, agent_id: undefined }, 4));
    expect(s.agents['sess-1']?.detail).toMatchObject({ kind: 'bash' });
    s = reduce(s, at(hooks.editStart, 5));
    expect(s.agents['sess-1']?.detail?.kind).toBe('edit');
  });
});
