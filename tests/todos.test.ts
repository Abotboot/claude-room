import { describe, expect, it } from 'vitest';
import { createRoom, reduce } from '../src/shared/reducer';
import type { Agent, RoomState } from '../src/shared/state';
import {
  MAX_TODOS,
  MAX_TODO_TEXT,
  applyTodoChange,
  boardAgent,
  columnMoves,
  todoChangeFor,
  todosFromMeta,
  toColumns,
  type Todo,
} from '../src/shared/todos';
import { toRoomEvent } from '../src/shared/events';
import { hooks, withSession } from './fixtures/hooks';

const todo = (id: string, status: Todo['status'], text = id): Todo => ({ id, text, status });

describe('todoChangeFor', () => {
  it('reads a TodoWrite list and keys items by their text', () => {
    const change = todoChangeFor('TodoWrite', {
      todos: [
        { content: 'Write tests', status: 'completed', activeForm: 'Writing tests' },
        { content: 'Fix bug', status: 'in_progress', activeForm: 'Fixing bug' },
        { content: 'Ship', status: 'pending', activeForm: 'Shipping' },
      ],
    });
    expect(change).toEqual({
      op: 'replace',
      todos: [
        todo('Write tests', 'completed'),
        todo('Fix bug', 'in_progress'),
        todo('Ship', 'pending'),
      ],
    });
  });

  it('prefers an explicit id and skips malformed items', () => {
    const change = todoChangeFor('TodoWrite', {
      todos: [
        { id: '7', content: 'Ok', status: 'pending' },
        { content: '', status: 'pending' },
        { content: 'Bad status', status: 'maybe' },
        'nope',
        null,
      ],
    });
    expect(change).toEqual({ op: 'replace', todos: [todo('7', 'pending', 'Ok')] });
  });

  it('caps the number of items and the text length', () => {
    const many = Array.from({ length: MAX_TODOS + 10 }, (_, i) => ({
      content: `task ${i} ${'x'.repeat(200)}`,
      status: 'pending',
    }));
    const change = todoChangeFor('TodoWrite', { todos: many });
    expect(change?.op).toBe('replace');
    if (change?.op !== 'replace') return;
    expect(change.todos).toHaveLength(MAX_TODOS);
    expect(change.todos[0]?.text.length).toBeLessThanOrEqual(MAX_TODO_TEXT);
    expect(change.todos[0]?.id.length).toBeLessThanOrEqual(MAX_TODO_TEXT);
  });

  it('returns null for unrelated tools and junk input', () => {
    expect(todoChangeFor('Edit', { todos: [] })).toBeNull();
    expect(todoChangeFor('TodoWrite', null)).toBeNull();
    expect(todoChangeFor('TodoWrite', { todos: 'x' })).toBeNull();
    expect(todoChangeFor('TaskCreate', { subject: '' })).toBeNull();
    expect(todoChangeFor('TaskUpdate', { status: 'completed' })).toBeNull();
    expect(todoChangeFor('TaskUpdate', { taskId: '1', status: 'weird' })).toBeNull();
  });

  it('reads TaskCreate and TaskUpdate', () => {
    expect(todoChangeFor('TaskCreate', { subject: 'Plan', description: 'd' })).toEqual({
      op: 'create',
      text: 'Plan',
    });
    expect(todoChangeFor('TaskUpdate', { taskId: '2', status: 'in_progress' })).toEqual({
      op: 'update',
      id: '2',
      status: 'in_progress',
    });
    expect(todoChangeFor('TaskUpdate', { taskId: '2', subject: 'Renamed' })).toEqual({
      op: 'update',
      id: '2',
      text: 'Renamed',
    });
  });
});

describe('applyTodoChange', () => {
  it('replaces the whole list', () => {
    const before = [todo('a', 'pending')];
    const next = [todo('b', 'completed')];
    expect(applyTodoChange(before, { op: 'replace', todos: next })).toEqual(next);
  });

  it('creates tasks with the next numeric id, without mutating', () => {
    const before: readonly Todo[] = [todo('1', 'pending', 'one')];
    const after = applyTodoChange(before, { op: 'create', text: 'two' });
    expect(after).toEqual([todo('1', 'pending', 'one'), todo('2', 'pending', 'two')]);
    expect(before).toHaveLength(1);
    expect(applyTodoChange([], { op: 'create', text: 'first' })).toEqual([
      todo('1', 'pending', 'first'),
    ]);
  });

  it('ignores creates past the cap', () => {
    const full = Array.from({ length: MAX_TODOS }, (_, i) => todo(String(i + 1), 'pending'));
    expect(applyTodoChange(full, { op: 'create', text: 'more' })).toBe(full);
  });

  it('updates status and text, deletes, and ignores unknown ids', () => {
    const list = [todo('1', 'pending', 'one'), todo('2', 'pending', 'two')];
    expect(applyTodoChange(list, { op: 'update', id: '2', status: 'completed' })).toEqual([
      todo('1', 'pending', 'one'),
      todo('2', 'completed', 'two'),
    ]);
    expect(applyTodoChange(list, { op: 'update', id: '1', text: 'uno' })[0]?.text).toBe('uno');
    expect(applyTodoChange(list, { op: 'update', id: '1', status: 'deleted' })).toEqual([
      todo('2', 'pending', 'two'),
    ]);
    expect(applyTodoChange(list, { op: 'update', id: '9', status: 'completed' })).toBe(list);
  });
});

describe('toColumns', () => {
  it('sorts todos into To do / Doing / Done, keeping order', () => {
    const cols = toColumns([
      todo('a', 'completed'),
      todo('b', 'pending'),
      todo('c', 'in_progress'),
      todo('d', 'pending'),
    ]);
    expect(cols.todo.map((t) => t.id)).toEqual(['b', 'd']);
    expect(cols.doing.map((t) => t.id)).toEqual(['c']);
    expect(cols.done.map((t) => t.id)).toEqual(['a']);
  });

  it('gives empty columns for no todos', () => {
    expect(toColumns([])).toEqual({ todo: [], doing: [], done: [] });
  });
});

describe('columnMoves', () => {
  it('lists ids that changed column', () => {
    const prev = [todo('a', 'pending'), todo('b', 'in_progress'), todo('c', 'pending')];
    const next = [todo('a', 'in_progress'), todo('b', 'completed'), todo('c', 'pending')];
    expect(columnMoves(prev, next)).toEqual(['a', 'b']);
  });

  it('does not count new or removed cards as moves', () => {
    expect(columnMoves([todo('a', 'pending')], [todo('b', 'completed')])).toEqual([]);
  });
});

const run = (payloads: unknown[], state: RoomState = createRoom()): RoomState =>
  payloads.reduce<RoomState>((s, p, i) => reduce(s, toRoomEvent(p, 1000 + i)!), state);

const todoWrite = (session: string, todos: unknown[]) => ({
  ...withSession(hooks.editStart, session),
  tool_name: 'TodoWrite',
  tool_input: { todos },
});

describe('todos in the room state', () => {
  it('new agents start with no todos', () => {
    expect(run([hooks.sessionStart]).agents['sess-1']?.todos).toEqual([]);
  });

  it('TodoWrite sets the agent todos and keeps them across other tools', () => {
    const s = run([
      todoWrite('sess-1', [{ content: 'A', status: 'in_progress' }]),
      hooks.editStart,
      hooks.editEnd,
    ]);
    expect(s.agents['sess-1']?.todos).toEqual([todo('A', 'in_progress')]);
  });

  it('TaskCreate then TaskUpdate builds the list', () => {
    const base = withSession(hooks.editStart, 'sess-1');
    const s = run([
      { ...base, tool_name: 'TaskCreate', tool_input: { subject: 'One' } },
      { ...base, tool_name: 'TaskCreate', tool_input: { subject: 'Two' } },
      { ...base, tool_name: 'TaskUpdate', tool_input: { taskId: '1', status: 'completed' } },
    ]);
    expect(s.agents['sess-1']?.todos).toEqual([
      todo('1', 'completed', 'One'),
      todo('2', 'pending', 'Two'),
    ]);
  });
});

describe('boardAgent', () => {
  const agent = (
    id: string,
    updatedAt: number,
    todos: Todo[],
    status: Agent['status'] = 'working',
  ) => ({ id, updatedAt, todos, status }) as unknown as Agent;
  const room = (...agents: Agent[]): RoomState => ({
    ...createRoom(),
    agents: Object.fromEntries(agents.map((a) => [a.id, a])),
  });

  it('picks the most recently active agent that has todos', () => {
    const s = room(
      agent('a', 10, [todo('x', 'pending')]),
      agent('b', 30, []),
      agent('c', 20, [todo('y', 'pending')]),
    );
    expect(boardAgent(s)?.id).toBe('c');
  });

  it('skips leaving agents and returns null when nobody has todos', () => {
    expect(boardAgent(room(agent('a', 10, [todo('x', 'pending')], 'leaving')))).toBeNull();
    expect(boardAgent(room(agent('a', 10, [])))).toBeNull();
  });
});

describe('todosFromMeta', () => {
  it('turns transcript items into board todos, keeping task ids and clipping text', () => {
    const long = 'x'.repeat(MAX_TODO_TEXT + 20);
    const out = todosFromMeta([
      { id: '7', content: 'Write tests', status: 'in_progress' },
      { content: long, status: 'pending' },
    ]);
    expect(out[0]).toEqual({ id: '7', text: 'Write tests', status: 'in_progress' });
    expect(out[1]?.text.length).toBeLessThanOrEqual(MAX_TODO_TEXT);
    expect(out[1]?.id).toBe(out[1]?.text);
  });

  it('caps the list at MAX_TODOS', () => {
    const many = Array.from({ length: MAX_TODOS + 5 }, (_, i) => ({
      content: `t${i}`,
      status: 'pending' as const,
    }));
    expect(todosFromMeta(many)).toHaveLength(MAX_TODOS);
  });
});

describe('todo text from hooks is masked', () => {
  // Assembled at runtime so secret scanners don't flag this file.
  const KEY = ['sk-', 'proj-', 'Ab3dEf6hIj9kLm2nOp5qRs8t'].join('');

  it('masks secrets in TodoWrite, TaskCreate and TaskUpdate text before cutting it', () => {
    const write = todoChangeFor('TodoWrite', {
      todos: [{ content: `rotate ${KEY}`, status: 'pending', activeForm: 'x' }],
    });
    expect(JSON.stringify(write)).not.toContain(KEY);
    expect(write).toMatchObject({ op: 'replace', todos: [{ text: 'rotate ***' }] });
    const create = todoChangeFor('TaskCreate', { subject: `use ${KEY}`, description: 'd' });
    expect(create).toEqual({ op: 'create', text: 'use ***' });
    const update = todoChangeFor('TaskUpdate', { taskId: '1', subject: `TOKEN=${KEY}` });
    expect(update).toEqual({ op: 'update', id: '1', text: 'TOKEN=***' });
  });
});
