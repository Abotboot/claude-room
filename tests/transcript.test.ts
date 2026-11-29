import { describe, expect, it } from 'vitest';
import { parseTranscriptLine, MAX_TODOS, MAX_TODO_TEXT } from '../src/shared/transcript';
import {
  assistantLine,
  summaryLine,
  taskCreateUse,
  taskUpdateUse,
  todoWriteUse,
  userLine,
} from './fixtures/transcript';

describe('parseTranscriptLine', () => {
  it('reads model, message id and usage from an assistant line', () => {
    const info = parseTranscriptLine(
      assistantLine({
        id: 'msg_a',
        model: 'claude-opus-4-5',
        input: 3,
        output: 7,
        cacheRead: 11,
        cacheWrite: 13,
      }),
    );
    expect(info).toEqual({
      model: 'claude-opus-4-5',
      messageId: 'msg_a',
      usage: { input: 3, output: 7, cacheRead: 11, cacheWrite: 13 },
      todos: null,
      taskOps: [],
      thought: 'hello',
    });
  });

  it('returns null for lines without useful info', () => {
    expect(parseTranscriptLine(userLine)).toBeNull();
    expect(parseTranscriptLine(summaryLine)).toBeNull();
    expect(parseTranscriptLine('')).toBeNull();
    expect(parseTranscriptLine('   ')).toBeNull();
  });

  it('never throws on garbage', () => {
    for (const bad of [
      '{',
      'null',
      '42',
      '"assistant"',
      '[]',
      '{"type":"assistant"}',
      '{"type":"assistant","message":null}',
      '{"type":"assistant","message":{"content":5,"usage":"x"}}',
    ]) {
      expect(() => parseTranscriptLine(bad)).not.toThrow();
    }
    expect(parseTranscriptLine('{"type":"assistant","message":{"content":5}}')).toBeNull();
  });

  it('ignores sidechain (subagent) lines', () => {
    expect(parseTranscriptLine(assistantLine({ sidechain: true }))).toBeNull();
  });

  it('ignores synthetic or odd model names', () => {
    expect(parseTranscriptLine(assistantLine({ model: '<synthetic>' }))?.model).toBeNull();
    expect(parseTranscriptLine(assistantLine({ model: 'x'.repeat(500) }))?.model).toBeNull();
  });

  it('keeps a 1M-context suffix on the model id', () => {
    const line = assistantLine({ model: 'claude-opus-4-6[1m]' });
    expect(parseTranscriptLine(line)?.model).toBe('claude-opus-4-6[1m]');
    expect(parseTranscriptLine(assistantLine({ model: 'a[<b>]' }))?.model).toBeNull();
  });

  it('treats missing or negative usage numbers as 0', () => {
    const line = JSON.stringify({
      type: 'assistant',
      message: { model: 'm', id: 'i', usage: { input_tokens: -5, output_tokens: 'many' } },
    });
    expect(parseTranscriptLine(line)?.usage).toEqual({
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    });
  });

  it('extracts TodoWrite todos', () => {
    const info = parseTranscriptLine(
      assistantLine({
        content: [
          { type: 'text', text: 'planning' },
          todoWriteUse([
            { content: 'Write tests', status: 'completed', activeForm: 'Writing tests' },
            { content: 'Implement', status: 'in_progress', activeForm: 'Implementing' },
            { content: 'Ship', status: 'pending' },
          ]),
        ],
      }),
    );
    expect(info?.todos).toEqual([
      { content: 'Write tests', status: 'completed' },
      { content: 'Implement', status: 'in_progress' },
      { content: 'Ship', status: 'pending' },
    ]);
  });

  it('drops malformed todos, unknown statuses become pending, caps size', () => {
    const many = Array.from({ length: MAX_TODOS + 10 }, (_, i) => ({
      content: `t${i}`,
      status: 'pending',
    }));
    const info = parseTranscriptLine(
      assistantLine({
        content: [
          todoWriteUse([
            null,
            5,
            { status: 'completed' },
            { content: 'x'.repeat(999), status: 'weird' },
            ...many,
          ]),
        ],
      }),
    );
    expect(info?.todos).toHaveLength(MAX_TODOS);
    expect(info?.todos?.[0]).toEqual({
      content: `${'x'.repeat(MAX_TODO_TEXT - 1)}…`,
      status: 'pending',
    });
  });

  it('a TodoWrite with a non-array todos is ignored', () => {
    const info = parseTranscriptLine(assistantLine({ content: [todoWriteUse('nope')] }));
    expect(info?.todos).toBeNull();
  });

  it('an empty TodoWrite clears the list', () => {
    const info = parseTranscriptLine(assistantLine({ content: [todoWriteUse([])] }));
    expect(info?.todos).toEqual([]);
  });

  it('extracts TaskCreate and TaskUpdate operations', () => {
    const info = parseTranscriptLine(
      assistantLine({
        content: [
          taskCreateUse('Build parser'),
          taskUpdateUse('1', { status: 'in_progress' }),
          taskUpdateUse('2', { subject: 'Renamed', status: 'deleted' }),
          taskUpdateUse('', { status: 'completed' }),
          { type: 'tool_use', name: 'TaskCreate', input: { subject: 7 } },
          { type: 'tool_use', name: 'Bash', input: { command: 'ls' } },
        ],
      }),
    );
    expect(info?.taskOps).toEqual([
      { op: 'create', subject: 'Build parser' },
      { op: 'update', taskId: '1', status: 'in_progress', subject: null },
      { op: 'update', taskId: '2', status: 'deleted', subject: 'Renamed' },
    ]);
  });
});
