import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown } from '../web/src/ui/markdown';

describe('markdown (what Claude writes in replies)', () => {
  it('reads bold, italics, inline code and links as plain text', () => {
    expect(parseInline('Run `pnpm test`, **then** *ship* [docs](https://x.dev) _now_.')).toEqual([
      { t: 'text', text: 'Run ' },
      { t: 'code', text: 'pnpm test' },
      { t: 'text', text: ', ' },
      { t: 'bold', text: 'then' },
      { t: 'text', text: ' ' },
      { t: 'italic', text: 'ship' },
      { t: 'text', text: ' ' },
      { t: 'text', text: 'docs' },
      { t: 'text', text: ' ' },
      { t: 'italic', text: 'now' },
      { t: 'text', text: '.' },
    ]);
  });

  it('leaves snake_case, lone stars and maths alone', () => {
    expect(parseInline('use snake_case_name here')).toEqual([
      { t: 'text', text: 'use snake_case_name here' },
    ]);
    expect(parseInline('2 * 3 * 4')).toEqual([{ t: 'text', text: '2 * 3 * 4' }]);
  });

  it('splits a reply into headings, paragraphs, lists, code, quotes and tables', () => {
    const text = [
      '## Summary',
      'First line',
      'second line',
      '',
      '- one',
      '- **two**',
      '',
      '1. first',
      '2) second',
      '',
      '```ts',
      'const a = 1;',
      '',
      'const b = 2;',
      '```',
      '> quoted',
      '| a | b |',
      '|---|---|',
      '| 1 | 2 |',
      '---',
      'end',
    ].join('\n');
    expect(parseMarkdown(text).map((b) => b.kind)).toEqual([
      'heading',
      'p',
      'list',
      'list',
      'code',
      'quote',
      'table',
      'p',
    ]);
    const [h, p, ul, ol, code, , table] = parseMarkdown(text);
    expect(h).toMatchObject({ level: 2, inline: [{ t: 'text', text: 'Summary' }] });
    expect(p).toMatchObject({ inline: [{ t: 'text', text: 'First line\nsecond line' }] });
    expect(ul).toMatchObject({ ordered: false, items: [[{ text: 'one' }], [{ t: 'bold' }]] });
    expect(ol).toMatchObject({ ordered: true });
    expect(code).toEqual({ kind: 'code', text: 'const a = 1;\n\nconst b = 2;' });
    expect(table).toEqual({
      kind: 'table',
      rows: [
        [[{ t: 'text', text: 'a' }], [{ t: 'text', text: 'b' }]],
        [[{ t: 'text', text: '1' }], [{ t: 'text', text: '2' }]],
      ],
    });
  });

  it('reads table cells with formatting and escaped pipes', () => {
    expect(parseMarkdown('| **x** | a \\| b |\n|:--|--:|\n| `c` | d |')).toEqual([
      {
        kind: 'table',
        rows: [
          [[{ t: 'bold', text: 'x' }], [{ t: 'text', text: 'a | b' }]],
          [[{ t: 'code', text: 'c' }], [{ t: 'text', text: 'd' }]],
        ],
      },
    ]);
  });

  it('keeps a code block that was cut before its closing fence', () => {
    expect(parseMarkdown('```\nline 1\nline 2')).toEqual([
      { kind: 'code', text: 'line 1\nline 2' },
    ]);
  });

  it('shows HTML-looking text as text', () => {
    expect(parseMarkdown('<img src=x onerror=alert(1)>')).toEqual([
      { kind: 'p', inline: [{ t: 'text', text: '<img src=x onerror=alert(1)>' }] },
    ]);
  });
});

describe('conversation rows: folding and search', () => {
  it('folds long messages by size or line count', async () => {
    const { isLong, FOLD_CHARS, FOLD_LINES, rowKey } =
      await import('../web/src/ui/conversation-rows');
    expect(isLong('short')).toBe(false);
    expect(isLong('x'.repeat(FOLD_CHARS + 1))).toBe(true);
    expect(isLong('a\n'.repeat(FOLD_LINES + 1))).toBe(true);
    expect(rowKey('claude', 5, 'abc')).toBe(rowKey('claude', 5, 'xyz'));
    expect(rowKey('claude', 5, 'abc')).not.toBe(rowKey('you', 5, 'abc'));
  });

  it('searches messages, tool labels and error lines', async () => {
    const { matches } = await import('../web/src/ui/conversation-rows');
    const fail = {
      kind: 'tool',
      at: 1,
      id: 't',
      label: '$ npm test',
      status: 'fail',
      error: 'Missing script',
    } as const;
    expect(matches(fail, 'missing')).toBe(true);
    expect(matches(fail, 'npm')).toBe(true);
    expect(matches({ kind: 'claude', at: 1, text: 'All Good' }, 'good')).toBe(true);
    expect(matches({ id: 'x', at: 1, text: 'from the page', status: 'waiting' }, 'page')).toBe(
      true,
    );
    expect(matches({ kind: 'you', at: 1, text: 'hi' }, 'nope')).toBe(false);
    expect(matches({ kind: 'you', at: 1, text: 'hi' }, '')).toBe(true);
  });
});
