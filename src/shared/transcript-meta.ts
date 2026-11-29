/**
 * Pure, immutable fold of parsed transcript lines into per-agent meta:
 * latest model, token usage (totals + current context size) and todo list.
 */
import {
  MAX_TODOS,
  type TaskOp,
  type TodoItem,
  type TokenCounts,
  type TranscriptLineInfo,
} from './transcript';

export interface AgentUsage extends TokenCounts {
  /** Tokens in the context window at the latest assistant message. */
  readonly contextTokens: number;
}

export interface AgentMeta {
  readonly model: string | null;
  readonly usage: AgentUsage | null;
  /** null: the transcript has no list yet. [] means the agent really cleared it. */
  readonly todos: readonly TodoItem[] | null;
  /** The agent's latest short text ("what it's thinking"), or null. */
  readonly thought?: string | null;
}

interface Task extends TodoItem {
  readonly id: string;
}

export interface TranscriptAcc {
  readonly model: string | null;
  /** Totals of all messages except the latest one. */
  readonly settled: TokenCounts;
  readonly lastId: string | null;
  readonly last: TokenCounts | null;
  readonly todos: readonly TodoItem[];
  /** Whether a TodoWrite was seen, so an empty list means "cleared", not "none yet". */
  readonly todosSeen: boolean;
  readonly thought: string | null;
  readonly tasks: readonly Task[];
  readonly nextTaskId: number;
  /** Which list the agent used most recently. */
  readonly source: 'todos' | 'tasks';
}

const ZERO: TokenCounts = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const add = (a: TokenCounts, b: TokenCounts): TokenCounts => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});

export const emptyTranscript = (): TranscriptAcc => ({
  model: null,
  settled: ZERO,
  lastId: null,
  last: null,
  todos: [],
  todosSeen: false,
  thought: null,
  tasks: [],
  nextTaskId: 1,
  source: 'todos',
});

/** A message is often written as several lines (one per content block) with the same id. */
function withUsage(acc: TranscriptAcc, info: TranscriptLineInfo): TranscriptAcc {
  if (!info.usage) return acc;
  const sameMessage = info.messageId !== null && info.messageId === acc.lastId;
  const settled = sameMessage || !acc.last ? acc.settled : add(acc.settled, acc.last);
  return { ...acc, settled, lastId: info.messageId, last: info.usage };
}

function applyTaskOp(acc: TranscriptAcc, op: TaskOp): TranscriptAcc {
  if (op.op === 'create') {
    if (acc.tasks.length >= MAX_TODOS) return { ...acc, nextTaskId: acc.nextTaskId + 1 };
    const task: Task = { id: String(acc.nextTaskId), content: op.subject, status: 'pending' };
    return { ...acc, tasks: [...acc.tasks, task], nextTaskId: acc.nextTaskId + 1 };
  }
  const { status, taskId, subject } = op;
  if (status === 'deleted') {
    return { ...acc, tasks: acc.tasks.filter((t) => t.id !== taskId) };
  }
  const tasks = acc.tasks.map((t) =>
    t.id === taskId ? { ...t, status: status ?? t.status, content: subject ?? t.content } : t,
  );
  return { ...acc, tasks };
}

export function applyTranscriptLine(
  acc: TranscriptAcc,
  info: TranscriptLineInfo | null,
): TranscriptAcc {
  if (!info) return acc;
  const base: TranscriptAcc = {
    ...withUsage(acc, info),
    model: info.model ?? acc.model,
    thought: info.thought ?? acc.thought,
  };
  const withTodos: TranscriptAcc = info.todos
    ? { ...base, todos: info.todos, todosSeen: true, source: 'todos' }
    : base;
  if (info.taskOps.length === 0) return withTodos;
  return info.taskOps.reduce(applyTaskOp, { ...withTodos, source: 'tasks' as const });
}

export function metaOf(acc: TranscriptAcc): AgentMeta {
  const usage: AgentUsage | null = acc.last
    ? {
        ...add(acc.settled, acc.last),
        contextTokens: acc.last.input + acc.last.cacheRead + acc.last.cacheWrite,
      }
    : null;
  const todos =
    acc.source === 'tasks'
      ? acc.tasks.map(({ id, content, status }) => ({ id, content, status }))
      : acc.todosSeen
        ? acc.todos
        : null;
  return { model: acc.model, usage, todos, thought: acc.thought };
}
