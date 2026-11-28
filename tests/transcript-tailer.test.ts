import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createTranscriptTailer,
  splitLines,
  type TranscriptTailer,
} from '../src/server/transcript-tailer';
import type { AgentMeta } from '../src/shared/transcript-meta';
import { assistantLine, todoWriteUse } from './fixtures/transcript';

const tmp = (prefix: string) => mkdtempSync(join(tmpdir(), prefix));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Setup {
  root: string;
  file: string;
  calls: Array<[string, AgentMeta]>;
  tailer: TranscriptTailer;
}

let current: TranscriptTailer | null = null;
afterEach(() => {
  current?.close();
  current = null;
});

function setup(
  opts: { debounceMs?: number; initialBytes?: number; maxFiles?: number } = {},
): Setup {
  const root = tmp('claude-room-projects-');
  mkdirSync(join(root, '-home-dev-shop'));
  const file = join(root, '-home-dev-shop', 'sess-1.jsonl');
  const calls: Array<[string, AgentMeta]> = [];
  const tailer = createTranscriptTailer({
    root,
    debounceMs: opts.debounceMs ?? 0,
    initialBytes: opts.initialBytes,
    maxFiles: opts.maxFiles,
    onMeta: (id, meta) => calls.push([id, meta]),
  });
  current = tailer;
  return { root, file, calls, tailer };
}

const line = (id: string, input: number) =>
  `${assistantLine({ id, input, output: 0, cacheRead: 0, cacheWrite: 0 })}\n`;

describe('splitLines', () => {
  it('returns complete lines and keeps the unfinished rest', () => {
    expect(splitLines('', 'a\nb\nc')).toEqual({ lines: ['a', 'b'], rest: 'c' });
    expect(splitLines('x', 'y\n')).toEqual({ lines: ['xy'], rest: '' });
    expect(splitLines('', '')).toEqual({ lines: [], rest: '' });
    expect(splitLines('', 'a\r\n\nb\n')).toEqual({ lines: ['a', 'b'], rest: '' });
  });
});

describe('transcript tailer', () => {
  it('reads a transcript and reports meta for the session', async () => {
    const { file, calls, tailer } = setup();
    writeFileSync(file, line('a', 5));
    tailer.notify('sess-1', file);
    await tailer.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toBe('sess-1');
    expect(calls[0]?.[1].usage?.input).toBe(5);
  });

  it('reads only new bytes on later notifies', async () => {
    const { file, calls, tailer } = setup();
    writeFileSync(file, line('a', 5));
    tailer.notify('sess-1', file);
    await tailer.flush();
    const first = tailer.offsetOf(file);
    appendFileSync(file, line('b', 7));
    tailer.notify('sess-1', file);
    await tailer.flush();
    expect(tailer.offsetOf(file)).toBeGreaterThan(first);
    expect(calls.at(-1)?.[1].usage?.input).toBe(12);
  });

  it('waits for a line to be complete', async () => {
    const { file, calls, tailer } = setup();
    const full = line('a', 5);
    writeFileSync(file, full.slice(0, 40));
    tailer.notify('sess-1', file);
    await tailer.flush();
    expect(calls).toHaveLength(0);
    appendFileSync(file, full.slice(40));
    tailer.notify('sess-1', file);
    await tailer.flush();
    expect(calls).toHaveLength(1);
  });

  it('does not report when nothing changed', async () => {
    const { file, calls, tailer } = setup();
    writeFileSync(file, line('a', 5));
    tailer.notify('sess-1', file);
    await tailer.flush();
    tailer.notify('sess-1', file);
    await tailer.flush();
    expect(calls).toHaveLength(1);
  });

  it('starts over when the file shrinks', async () => {
    const { file, calls, tailer } = setup();
    writeFileSync(file, line('a', 5) + line('b', 6));
    tailer.notify('sess-1', file);
    await tailer.flush();
    truncateSync(file, 0);
    appendFileSync(file, line('c', 1));
    tailer.notify('sess-1', file);
    await tailer.flush();
    expect(calls.at(-1)?.[1].usage?.input).toBe(1);
  });

  it('only reads the tail of a big file the first time', async () => {
    const { file, calls, tailer } = setup({ initialBytes: 600 });
    const old = Array.from({ length: 20 }, (_, i) => line(`old${i}`, 1000)).join('');
    writeFileSync(file, old + line('new', 3));
    tailer.notify('sess-1', file);
    await tailer.flush();
    const usage = calls.at(-1)?.[1].usage;
    expect(usage?.input).toBeLessThan(3 + 1000 * 20);
    expect(calls.at(-1)?.[1].todos).toEqual([]);
  });

  it('picks up todos', async () => {
    const { file, calls, tailer } = setup();
    writeFileSync(
      file,
      `${assistantLine({ content: [todoWriteUse([{ content: 'x', status: 'pending' }])] })}\n`,
    );
    tailer.notify('sess-1', file);
    await tailer.flush();
    expect(calls[0]?.[1].todos).toEqual([{ content: 'x', status: 'pending' }]);
  });

  it('ignores paths outside the projects root', async () => {
    const { root, calls, tailer } = setup();
    const outside = join(tmp('claude-room-outside-'), 'evil.jsonl');
    writeFileSync(outside, line('a', 5));
    const sneaky = join(root, '-home-dev-shop', 'link.jsonl');
    symlinkSync(outside, sneaky);
    const notJsonl = join(root, '-home-dev-shop', 'x.txt');
    writeFileSync(notJsonl, line('a', 5));
    for (const p of [
      outside,
      join(root, '..', 'evil.jsonl'),
      `${root}/-home-dev-shop/../../${outside}`,
      sneaky,
      notJsonl,
      'relative.jsonl',
      join(root, 'missing.jsonl'),
      root,
      '',
    ]) {
      tailer.notify('sess-1', p);
    }
    await tailer.flush();
    expect(calls).toHaveLength(0);
  });

  it('ignores everything when the root does not exist', async () => {
    const calls: unknown[] = [];
    const tailer = createTranscriptTailer({
      root: join(tmpdir(), 'claude-room-nope-does-not-exist'),
      debounceMs: 0,
      onMeta: (...a) => calls.push(a),
    });
    current = tailer;
    tailer.notify('s', join(tmpdir(), 'claude-room-nope-does-not-exist', 'a', 'b.jsonl'));
    await tailer.flush();
    expect(calls).toHaveLength(0);
  });

  it('debounces bursts of notifies into one read', async () => {
    const { file, calls, tailer } = setup({ debounceMs: 30 });
    writeFileSync(file, line('a', 5));
    tailer.notify('sess-1', file);
    appendFileSync(file, line('b', 1));
    tailer.notify('sess-1', file);
    tailer.notify('sess-1', file);
    expect(calls).toHaveLength(0);
    await sleep(120);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1].usage?.input).toBe(6);
  });

  it('forgets the oldest file beyond maxFiles', async () => {
    const { root, tailer } = setup({ maxFiles: 1 });
    const a = join(root, '-home-dev-shop', 'a.jsonl');
    const b = join(root, '-home-dev-shop', 'b.jsonl');
    writeFileSync(a, line('a', 1));
    writeFileSync(b, line('b', 1));
    tailer.notify('sa', a);
    await tailer.flush();
    tailer.notify('sb', b);
    await tailer.flush();
    expect(tailer.offsetOf(a)).toBe(0);
    expect(tailer.offsetOf(b)).toBeGreaterThan(0);
  });

  it('stops scheduling after close', async () => {
    const { file, calls, tailer } = setup({ debounceMs: 5 });
    writeFileSync(file, line('a', 5));
    tailer.close();
    tailer.notify('sess-1', file);
    await sleep(30);
    await tailer.flush();
    expect(calls).toHaveLength(0);
  });
});
