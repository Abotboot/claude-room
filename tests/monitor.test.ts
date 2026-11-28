import { describe, expect, it } from 'vitest';
import { diffLines, MAX_DIFF_LINES } from '../web/src/monitor/diff';
import { tokenizeLine } from '../web/src/monitor/highlight';
import { screenLines } from '../web/src/monitor/screen';
import { typingSchedule, visibleAt } from '../web/src/monitor/typing';

describe('diffLines', () => {
  it('marks unchanged, removed and added lines in order', () => {
    expect(diffLines('a\nb\nc', 'a\nB\nc')).toEqual([
      { op: 'same', text: 'a' },
      { op: 'del', text: 'b' },
      { op: 'add', text: 'B' },
      { op: 'same', text: 'c' },
    ]);
  });

  it('handles pure insertions and deletions', () => {
    expect(diffLines('', 'x\ny')).toEqual([
      { op: 'add', text: 'x' },
      { op: 'add', text: 'y' },
    ]);
    expect(diffLines('x\ny', '')).toEqual([
      { op: 'del', text: 'x' },
      { op: 'del', text: 'y' },
    ]);
    expect(diffLines('', '')).toEqual([]);
  });

  it('keeps the longest common run of lines', () => {
    const out = diffLines('one\ntwo\nthree\nfour', 'zero\none\ntwo\nfour');
    expect(out.filter((l) => l.op === 'same').map((l) => l.text)).toEqual(['one', 'two', 'four']);
    expect(out.filter((l) => l.op === 'add').map((l) => l.text)).toEqual(['zero']);
    expect(out.filter((l) => l.op === 'del').map((l) => l.text)).toEqual(['three']);
  });

  it('falls back to remove-all/add-all past the line cap instead of an O(n*m) table', () => {
    const many = Array.from({ length: MAX_DIFF_LINES + 5 }, (_, i) => `l${i}`).join('\n');
    const out = diffLines(many, 'x');
    expect(out.filter((l) => l.op === 'del')).toHaveLength(MAX_DIFF_LINES + 5);
    expect(out[out.length - 1]).toEqual({ op: 'add', text: 'x' });
  });

  it('normalizes CRLF', () => {
    expect(diffLines('a\r\nb', 'a\nb')).toEqual([
      { op: 'same', text: 'a' },
      { op: 'same', text: 'b' },
    ]);
  });
});

describe('typingSchedule / visibleAt', () => {
  it('starts each line after the previous one is typed', () => {
    const plan = typingSchedule([3, 0, 2], { msPerChar: 10, lineGapMs: 5, maxTotalMs: 10_000 });
    expect(plan.starts).toEqual([0, 35, 40]);
    expect(plan.totalMs).toBe(60);
    expect(plan.msPerChar).toBe(10);
  });

  it('speeds up so long text still finishes within the max time', () => {
    const plan = typingSchedule([1000, 1000], { msPerChar: 10, lineGapMs: 0, maxTotalMs: 2000 });
    expect(plan.totalMs).toBeLessThanOrEqual(2000);
    expect(plan.msPerChar).toBeCloseTo(1);
  });

  it('handles nothing to type', () => {
    const plan = typingSchedule([]);
    expect(plan.totalMs).toBe(0);
    expect(visibleAt(plan, [], 0)).toEqual({ line: 0, chars: 0, done: true });
  });

  it('reports the line and characters visible at a time', () => {
    const lens = [3, 2];
    const plan = typingSchedule(lens, { msPerChar: 10, lineGapMs: 0, maxTotalMs: 10_000 });
    expect(visibleAt(plan, lens, 0)).toEqual({ line: 0, chars: 0, done: false });
    expect(visibleAt(plan, lens, 15)).toEqual({ line: 0, chars: 1, done: false });
    expect(visibleAt(plan, lens, 30)).toEqual({ line: 1, chars: 0, done: false });
    expect(visibleAt(plan, lens, 45)).toEqual({ line: 1, chars: 1, done: false });
    expect(visibleAt(plan, lens, 50)).toEqual({ line: 2, chars: 0, done: true });
    expect(visibleAt(plan, lens, 9999)).toEqual({ line: 2, chars: 0, done: true });
  });

  it('shows everything at once with Infinity time (reduced motion)', () => {
    const plan = typingSchedule([5, 5]);
    expect(visibleAt(plan, [5, 5], Infinity).done).toBe(true);
  });
});

describe('tokenizeLine', () => {
  const kinds = (line: string) => tokenizeLine(line).map((t) => [t.kind, t.text]);

  it('rejoins to the original line', () => {
    const line = `  const x = "a b" + 42; // hi`;
    expect(
      tokenizeLine(line)
        .map((t) => t.text)
        .join(''),
    ).toBe(line);
  });

  it('colors keywords, strings, numbers and comments', () => {
    expect(kinds(`const x = 'hi' + 4.5 // note`)).toEqual([
      ['kw', 'const'],
      ['plain', ' x = '],
      ['str', `'hi'`],
      ['plain', ' + '],
      ['num', '4.5'],
      ['plain', ' '],
      ['com', '// note'],
    ]);
  });

  it('treats # lines as comments and leaves unknown words plain', () => {
    expect(kinds('# setup')).toEqual([['com', '# setup']]);
    expect(kinds('foo bar')).toEqual([['plain', 'foo bar']]);
    expect(kinds('')).toEqual([]);
  });

  it('does not color numbers inside identifiers', () => {
    expect(kinds('a1 b2')).toEqual([['plain', 'a1 b2']]);
  });
});

describe('screenLines', () => {
  it('turns an edit into diff lines with a header', () => {
    const out = screenLines({
      kind: 'edit',
      file: '/p/src/a.ts',
      edits: [{ oldText: 'a', newText: 'b' }],
      truncated: false,
    });
    expect(out.title).toBe('a.ts');
    expect(out.subtitle).toBe('/p/src/a.ts');
    expect(out.lines).toEqual([
      { op: 'del', text: 'a' },
      { op: 'add', text: 'b' },
    ]);
  });

  it('separates multiple edits and flags truncation', () => {
    const out = screenLines({
      kind: 'edit',
      file: '/a',
      edits: [
        { oldText: 'a', newText: 'b' },
        { oldText: 'c', newText: 'c' },
      ],
      truncated: true,
    });
    expect(out.lines.map((l) => l.op)).toEqual(['del', 'add', 'gap', 'same', 'note']);
  });

  it('shows a written file as code lines', () => {
    const out = screenLines({
      kind: 'write',
      file: '/x/b.py',
      content: 'x = 1\ny',
      truncated: false,
    });
    expect(out.title).toBe('b.py');
    expect(out.lines).toEqual([
      { op: 'code', text: 'x = 1' },
      { op: 'code', text: 'y' },
    ]);
  });

  it('shows a command with a prompt', () => {
    const out = screenLines({
      kind: 'bash',
      command: 'npm test\nnpm run lint',
      description: 'Run checks',
      truncated: false,
    });
    expect(out.title).toBe('Run checks');
    expect(out.lines).toEqual([
      { op: 'cmd', text: '$ npm test' },
      { op: 'cmd', text: '  npm run lint' },
    ]);
    const plain = screenLines({ kind: 'bash', command: 'ls', description: null, truncated: false });
    expect(plain.title).toBe('Terminal');
  });
});
