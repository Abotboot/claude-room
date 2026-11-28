import { describe, expect, it } from 'vitest';
import { toRoomEvent } from '../src/shared/events';
import { toLogEntry, type LogEntry } from '../src/shared/log';
import {
  PRIVATE_QUESTION,
  privateActivityLabel,
  privateLog,
  privateLogText,
  privateState,
} from '../src/shared/privacy';
import { createRoom, reduce } from '../src/shared/reducer';
import type { RoomState } from '../src/shared/state';
import { hooks } from './fixtures/hooks';

const play = (...payloads: unknown[]): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, toRoomEvent(p, i + 1)!), createRoom());

const entryOf = (payload: unknown): LogEntry => {
  const e = toRoomEvent(payload, 5)!;
  return toLogEntry(e, reduce(createRoom(), e))!;
};

describe('privateActivityLabel', () => {
  it.each([
    ['typing', 'Editing a file'],
    ['reading', 'Reading a file'],
    ['searching', 'Searching the code'],
    ['terminal', 'Running a command'],
    ['browsing', 'Browsing the web'],
    ['mcp', 'Using a tool'],
    ['delegating', 'Handing off work'],
    ['planning', 'Planning'],
    ['thinking', 'Thinking…'],
    ['resting', 'Taking a break'],
    ['other', 'Working'],
  ] as const)('%s -> %s', (kind, label) => {
    expect(privateActivityLabel(kind)).toBe(label);
  });
});

describe('privateState', () => {
  it('replaces activity labels and questions, keeps everything else', () => {
    const s = play(hooks.sessionStart, hooks.editStart);
    const p = privateState(s);
    const a = p.agents['sess-1']!;
    expect(a.activity).toEqual({ kind: 'typing', label: 'Editing a file', tool: 'Edit' });
    expect(a.name).toBe('shop');
    expect(s.agents['sess-1']!.activity?.label).toBe('Editing auth.service.ts');
  });

  it('replaces boss questions with a generic one', () => {
    const p = privateState(play(hooks.sessionStart, hooks.permission));
    expect(p.agents['sess-1']!.question).toBe(PRIVATE_QUESTION);
    expect(p.bossQueue).toEqual(['sess-1']);
  });

  it('hides todo text but keeps ids and statuses', () => {
    const s = play(hooks.sessionStart);
    const agent = s.agents['sess-1']!;
    const withTodos: RoomState = {
      ...s,
      agents: {
        'sess-1': {
          ...agent,
          todos: [
            { id: '1', text: 'Rotate prod secret', status: 'in_progress' },
            { id: '2', text: 'Email the client', status: 'pending' },
          ],
        },
      },
    };
    const p = privateState(withTodos).agents['sess-1']!;
    expect(p.todos).toEqual([
      { id: '1', text: 'Task 1', status: 'in_progress' },
      { id: '2', text: 'Task 2', status: 'pending' },
    ]);
    expect(withTodos.agents['sess-1']!.todos[0]?.text).toBe('Rotate prod secret');
  });

  it('drops the monitor code detail so nothing private reaches the screen', () => {
    const s = play(hooks.sessionStart, hooks.editStart);
    expect(s.agents['sess-1']!.detail).not.toBeNull();
    expect(privateState(s).agents['sess-1']!.detail).toBeNull();
    expect(
      privateState(play(hooks.sessionStart, hooks.permission)).agents['sess-1']!.detail,
    ).toBeNull();
  });

  it('leaves agents without activity or question alone', () => {
    const s = play(hooks.sessionStart);
    expect(privateState(s).agents['sess-1']).toEqual(s.agents['sess-1']);
  });
});

describe('privateLogText', () => {
  it.each([
    [hooks.editStart, 'Editing a file'],
    [hooks.bashStart, 'Running a command'],
    [hooks.bashFail, 'Failed: Running a command'],
    [hooks.permission, PRIVATE_QUESTION],
    [hooks.subStart, 'A helper joined'],
    [hooks.sessionStart, 'Arrived at the office'],
    [hooks.stop, 'Finished the task'],
  ])('%#', (payload, text) => {
    expect(privateLogText(entryOf(payload))).toBe(text);
  });

  it('falls back to a generic label for old entries without an activity kind', () => {
    const e = { ...entryOf(hooks.editStart), activityKind: null };
    expect(privateLogText(e)).toBe('Working');
  });

  it('privateLog maps every entry without mutating', () => {
    const entries = [entryOf(hooks.editStart), entryOf(hooks.stop)];
    const out = privateLog(entries);
    expect(out.map((e) => e.text)).toEqual(['Editing a file', 'Finished the task']);
    expect(entries[0]!.text).toBe('Editing auth.service.ts');
  });
});

describe('toLogEntry activity kind', () => {
  it('records the activity kind so the log can be shown privately', () => {
    expect(entryOf(hooks.editStart).activityKind).toBe('typing');
    expect(entryOf(hooks.stop).activityKind).toBeNull();
  });
});
