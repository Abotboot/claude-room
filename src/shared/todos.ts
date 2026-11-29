import { z } from 'zod';
import { truncate } from './labels';
import { redactSecrets } from './redact';
import type { Agent, RoomState } from './state';

/** Todo lists come from the agent's own TodoWrite / TaskCreate / TaskUpdate tool calls. */
export type TodoStatus = 'pending' | 'in_progress' | 'completed';

export interface Todo {
  readonly id: string;
  readonly text: string;
  readonly status: TodoStatus;
}

export type TodoChange =
  | { readonly op: 'replace'; readonly todos: readonly Todo[] }
  | { readonly op: 'create'; readonly text: string }
  | {
      readonly op: 'update';
      readonly id: string;
      readonly status?: TodoStatus | 'deleted';
      readonly text?: string;
    };

export type Column = 'todo' | 'doing' | 'done';
export type Columns = Readonly<Record<Column, readonly Todo[]>>;

export const MAX_TODOS = 30;
export const MAX_TODO_TEXT = 80;

const Status = z.enum(['pending', 'in_progress', 'completed']);
const Text = z.string().min(1).max(10_000);

const TodoItem = z.object({
  content: Text,
  status: Status,
  id: z.union([z.string().min(1).max(200), z.number()]).optional(),
});
const TodoWriteInput = z.object({ todos: z.array(z.unknown()).max(1_000) });
const TaskCreateInput = z.object({ subject: Text });
const TaskUpdateInput = z.object({
  taskId: z.union([z.string().min(1).max(200), z.number()]),
  status: z.union([Status, z.literal('deleted')]).optional(),
  subject: Text.optional(),
});

const clip = (text: string) => truncate(text, MAX_TODO_TEXT);
/** Todo text comes straight from tool input: secrets are masked before it is cut. */
const clean = (text: string) => clip(redactSecrets(text));

function fromTodoWrite(input: unknown): TodoChange | null {
  const parsed = TodoWriteInput.safeParse(input);
  if (!parsed.success) return null;
  const todos = parsed.data.todos.flatMap((raw): Todo[] => {
    const item = TodoItem.safeParse(raw);
    if (!item.success) return [];
    const { content, status, id } = item.data;
    return [
      { id: id === undefined ? clean(content) : clip(String(id)), text: clean(content), status },
    ];
  });
  return { op: 'replace', todos: todos.slice(0, MAX_TODOS) };
}

function fromTaskCreate(input: unknown): TodoChange | null {
  const parsed = TaskCreateInput.safeParse(input);
  return parsed.success ? { op: 'create', text: clean(parsed.data.subject) } : null;
}

function fromTaskUpdate(input: unknown): TodoChange | null {
  const parsed = TaskUpdateInput.safeParse(input);
  if (!parsed.success) return null;
  const { taskId, status, subject } = parsed.data;
  return {
    op: 'update',
    id: clip(String(taskId)),
    ...(status ? { status } : {}),
    ...(subject ? { text: clean(subject) } : {}),
  };
}

const READERS: Record<string, (input: unknown) => TodoChange | null> = {
  TodoWrite: fromTodoWrite,
  TaskCreate: fromTaskCreate,
  TaskUpdate: fromTaskUpdate,
};

/** Turn a tool call into a todo-list change. Input is untrusted: validated and capped. */
export function todoChangeFor(tool: string, input: unknown): TodoChange | null {
  return READERS[tool]?.(input) ?? null;
}

/** Transcript todo items (id only for Task tools) as board todos. */
export function todosFromMeta(
  items: readonly { readonly id?: string; readonly content: string; readonly status: TodoStatus }[],
): readonly Todo[] {
  return items.slice(0, MAX_TODOS).map(({ id, content, status }) => ({
    id: clip(id ?? content),
    text: clip(content),
    status,
  }));
}

const nextId = (todos: readonly Todo[]): string =>
  String(todos.reduce((max, t) => Math.max(max, Number(t.id) || 0), 0) + 1);

export function applyTodoChange(todos: readonly Todo[], change: TodoChange): readonly Todo[] {
  switch (change.op) {
    case 'replace':
      return change.todos;
    case 'create':
      if (todos.length >= MAX_TODOS) return todos;
      return [...todos, { id: nextId(todos), text: change.text, status: 'pending' }];
    case 'update': {
      if (!todos.some((t) => t.id === change.id)) return todos;
      if (change.status === 'deleted') return todos.filter((t) => t.id !== change.id);
      const { status, text } = change;
      return todos.map((t) =>
        t.id === change.id ? { ...t, ...(status ? { status } : {}), ...(text ? { text } : {}) } : t,
      );
    }
  }
}

const COLUMN_OF: Record<TodoStatus, Column> = {
  pending: 'todo',
  in_progress: 'doing',
  completed: 'done',
};

export const columnOf = (status: TodoStatus): Column => COLUMN_OF[status];

export function toColumns(todos: readonly Todo[]): Columns {
  const by = (col: Column) => todos.filter((t) => COLUMN_OF[t.status] === col);
  return { todo: by('todo'), doing: by('doing'), done: by('done') };
}

/** Ids of cards present before and after that changed column (these get a move animation). */
export function columnMoves(prev: readonly Todo[], next: readonly Todo[]): string[] {
  const before = new Map(prev.map((t) => [t.id, COLUMN_OF[t.status]]));
  return next
    .filter((t) => {
      const was = before.get(t.id);
      return was !== undefined && was !== COLUMN_OF[t.status];
    })
    .map((t) => t.id);
}

/** The agent whose list goes on the whiteboard: most recently active one with todos. */
export function boardAgent(state: RoomState): Agent | null {
  let best: Agent | null = null;
  for (const a of Object.values(state.agents)) {
    if (a.status === 'leaving' || a.todos.length === 0) continue;
    if (!best || a.updatedAt > best.updatedAt) best = a;
  }
  return best;
}

/** How many tasks moved into Done between two lists (new or already-done ones don't count). */
export function newlyDone(prev: readonly Todo[], next: readonly Todo[]): number {
  const before = new Map(prev.map((t) => [t.id, t.status]));
  return next.filter((t) => {
    const was = before.get(t.id);
    return t.status === 'completed' && was !== undefined && was !== 'completed';
  }).length;
}
