import { describe, expect, it } from 'vitest';
import {
  MAX_ENTRIES,
  MAX_ERROR,
  MAX_TEXT,
  emptyConversation,
  errorLine,
  feedConversation,
} from '../src/shared/conversation';
import { assistantLine } from './fixtures/transcript';

const user = (content: unknown, extra: object = {}) =>
  JSON.stringify({
    type: 'user',
    isSidechain: false,
    timestamp: '2026-01-01T00:00:05.000Z',
    message: { role: 'user', content },
    ...extra,
  });
const feed = (lines: string[]) => feedConversation(emptyConversation(), lines).entries;

describe('conversation', () => {
  it('reads your prompts, Claude replies and tools with how they ended', () => {
    const entries = feed([
      user('fix the login bug'),
      assistantLine({
        content: [
          { type: 'thinking', thinking: 'hidden reasoning' },
          { type: 'text', text: 'Looking at the login code.' },
          { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/w/src/auth.ts' } },
          { type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test' } },
        ],
      }),
      user([
        { type: 'tool_result', tool_use_id: 't1', content: 'file text' },
        { type: 'tool_result', tool_use_id: 't2', content: 'FAIL', is_error: true },
      ]),
    ]);
    expect(entries.map(({ at: _at, ...e }) => e)).toEqual([
      { kind: 'you', text: 'fix the login bug' },
      { kind: 'claude', text: 'Looking at the login code.' },
      { kind: 'tool', id: 't1', label: 'Reading auth.ts', status: 'ok' },
      { kind: 'tool', id: 't2', label: '$ npm test', status: 'fail', error: 'FAIL' },
    ]);
    expect(entries[0]?.at).toBe(Date.parse('2026-01-01T00:00:05.000Z'));
  });

  it('a tool without a result yet is still running', () => {
    const entries = feed([
      assistantLine({
        content: [{ type: 'tool_use', id: 't9', name: 'Bash', input: { command: 'make' } }],
      }),
    ]);
    expect(entries[0]).toMatchObject({ kind: 'tool', status: 'running' });
  });

  it('skips side chains, meta lines and command wrappers', () => {
    expect(
      feed([
        user('caveat', { isMeta: true }),
        user('<command-name>/clear</command-name>'),
        assistantLine({ sidechain: true, content: [{ type: 'text', text: 'subagent talk' }] }),
        'not json',
      ]),
    ).toEqual([]);
  });

  it('masks secrets and keeps long messages bounded', () => {
    const key = `ghp_${'a'.repeat(36)}`;
    const [e] = feed([user(`use ${key} ${'x'.repeat(MAX_TEXT * 2)}`)]);
    expect(e?.kind === 'you' && e.text).not.toContain(key);
    expect(e?.kind === 'you' && e.text.length).toBeLessThanOrEqual(MAX_TEXT + 1);
  });

  it('keeps only the latest entries', () => {
    const lines = Array.from({ length: MAX_ENTRIES + 20 }, (_, i) => user(`prompt ${i}`));
    const entries = feed(lines);
    expect(entries).toHaveLength(MAX_ENTRIES);
    expect(entries.at(-1)).toMatchObject({ text: `prompt ${MAX_ENTRIES + 19}` });
  });

  it('never mutates the previous conversation', () => {
    const a = feedConversation(emptyConversation(), [
      assistantLine({
        content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }],
      }),
    ]);
    const before = JSON.stringify(a);
    feedConversation(a, [user([{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }])]);
    expect(JSON.stringify(a)).toBe(before);
  });
});

describe('error line of a failed tool', () => {
  it('takes the first line, and the reason after a bare exit code', () => {
    expect(errorLine('Error: Cannot find module x\n    at foo')).toBe(
      'Error: Cannot find module x',
    );
    expect(errorLine('Exit code 1\n\nnpm ERR! missing script: build\nmore')).toBe(
      'Exit code 1 · npm ERR! missing script: build',
    );
    expect(errorLine('<tool_use_error>File has not been read yet.</tool_use_error>')).toBe(
      'File has not been read yet.',
    );
    expect(errorLine([{ type: 'text', text: '\n  permission denied\n' }])).toBe(
      'permission denied',
    );
  });

  it('masks secrets, stays short, and is absent when there is nothing to say', () => {
    expect(errorLine('auth failed for sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123')).not.toContain(
      'abcdefghijklmnop',
    );
    expect(errorLine('x'.repeat(500))?.length).toBe(MAX_ERROR + 1);
    expect(errorLine('')).toBeNull();
    expect(errorLine({ odd: true })).toBeNull();
  });

  it('is kept only on failed tools', () => {
    const entries = feedConversation(emptyConversation(), [
      assistantLine({
        content: [
          { type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'ok' } },
          { type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'quiet fail' } },
        ],
      }),
      user([
        { type: 'tool_result', tool_use_id: 'a', content: 'all good' },
        { type: 'tool_result', tool_use_id: 'b', content: '', is_error: true },
      ]),
    ]).entries;
    expect(entries[0]).not.toHaveProperty('error');
    expect(entries[1]).toMatchObject({ status: 'fail' });
    expect(entries[1]).not.toHaveProperty('error');
  });
});
