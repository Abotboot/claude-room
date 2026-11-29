import { describe, expect, it } from 'vitest';
import { parseTranscriptLine } from '../src/shared/transcript';
import {
  applyTranscriptLine,
  emptyTranscript,
  metaOf,
  type TranscriptAcc,
} from '../src/shared/transcript-meta';
import { MAX_TODOS } from '../src/shared/transcript';
import {
  assistantLine,
  taskCreateUse,
  taskUpdateUse,
  todoWriteUse,
  userLine,
} from './fixtures/transcript';

const feed = (lines: string[], acc: TranscriptAcc = emptyTranscript()): TranscriptAcc =>
  lines.reduce((a, l) => applyTranscriptLine(a, parseTranscriptLine(l)), acc);

describe('transcript accumulator', () => {
  it('starts empty', () => {
    expect(metaOf(emptyTranscript())).toEqual({
      model: null,
      usage: null,
      todos: null,
      thought: null,
    });
  });

  it('ignores null infos', () => {
    const acc = emptyTranscript();
    expect(applyTranscriptLine(acc, null)).toBe(acc);
    expect(feed([userLine], acc)).toBe(acc);
  });

  it('keeps the latest model and sums usage; context comes from the latest message', () => {
    const acc = feed([
      assistantLine({
        id: 'a',
        model: 'claude-sonnet-4-6',
        input: 1,
        output: 2,
        cacheRead: 3,
        cacheWrite: 4,
      }),
      assistantLine({
        id: 'b',
        model: 'claude-opus-4-5',
        input: 10,
        output: 20,
        cacheRead: 30,
        cacheWrite: 40,
      }),
    ]);
    expect(metaOf(acc)).toEqual({
      model: 'claude-opus-4-5',
      usage: { input: 11, output: 22, cacheRead: 33, cacheWrite: 44, contextTokens: 80 },
      todos: null,
      thought: 'hello',
    });
  });

  it('counts a message split over several lines once (last copy wins)', () => {
    const acc = feed([
      assistantLine({ id: 'a', input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }),
      assistantLine({ id: 'a', input: 1, output: 9, cacheRead: 3, cacheWrite: 4 }),
    ]);
    expect(metaOf(acc).usage).toMatchObject({ input: 1, output: 9, cacheRead: 3, cacheWrite: 4 });
  });

  it('keeps the model when a later line has none', () => {
    const acc = feed([
      assistantLine({ id: 'a', model: 'claude-haiku-4-5' }),
      assistantLine({ id: 'b', model: '<synthetic>' }),
    ]);
    expect(metaOf(acc).model).toBe('claude-haiku-4-5');
  });

  it('TodoWrite replaces the whole list', () => {
    const acc = feed([
      assistantLine({ id: 'a', content: [todoWriteUse([{ content: 'one', status: 'pending' }])] }),
      assistantLine({
        id: 'b',
        content: [todoWriteUse([{ content: 'two', status: 'completed' }])],
      }),
    ]);
    expect(metaOf(acc).todos).toEqual([{ content: 'two', status: 'completed' }]);
  });

  it('an emptied TodoWrite list is a real clear, not "no list yet"', () => {
    const acc = feed([
      assistantLine({ id: 'a', content: [todoWriteUse([{ content: 'one', status: 'pending' }])] }),
      assistantLine({ id: 'b', content: [todoWriteUse([])] }),
    ]);
    expect(metaOf(acc).todos).toEqual([]);
  });

  it('TaskCreate appends with sequential ids and TaskUpdate edits or deletes', () => {
    const acc = feed([
      assistantLine({
        id: 'a',
        content: [taskCreateUse('first'), taskCreateUse('second'), taskCreateUse('third')],
      }),
      assistantLine({
        id: 'b',
        content: [
          taskUpdateUse('1', { status: 'completed' }),
          taskUpdateUse('2', { status: 'in_progress', subject: 'second!' }),
          taskUpdateUse('3', { status: 'deleted' }),
          taskUpdateUse('99', { status: 'completed' }),
        ],
      }),
    ]);
    expect(metaOf(acc).todos).toEqual([
      { id: '1', content: 'first', status: 'completed' },
      { id: '2', content: 'second!', status: 'in_progress' },
    ]);
  });

  it('caps task lists', () => {
    const creates = Array.from({ length: MAX_TODOS + 5 }, (_, i) => taskCreateUse(`t${i}`));
    const acc = feed([assistantLine({ content: creates })]);
    expect(metaOf(acc).todos).toHaveLength(MAX_TODOS);
  });

  it('never mutates the previous accumulator', () => {
    const a = feed([assistantLine({ id: 'a', content: [taskCreateUse('x')] })]);
    const snapshot = JSON.stringify(a);
    feed([assistantLine({ id: 'b', content: [taskUpdateUse('1', { status: 'completed' })] })], a);
    expect(JSON.stringify(a)).toBe(snapshot);
  });
});
