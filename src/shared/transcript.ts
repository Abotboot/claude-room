/**
 * Pure parser for one line of a Claude Code transcript (session JSONL).
 * The format is undocumented and changes over time, so everything is optional
 * and the parser never throws: unknown shapes simply yield null.
 */
import { truncate } from './labels';
import { safeModelId } from './models';

export const MAX_TODOS = 50;
export const MAX_TODO_TEXT = 200;
/** Allows an optional context suffix such as "[1m]". */

export type TodoStatus = 'pending' | 'in_progress' | 'completed';

export interface TodoItem {
  /** Set for Task tool items (their task id); TodoWrite items have none. */
  readonly id?: string;
  readonly content: string;
  readonly status: TodoStatus;
}

export interface TokenCounts {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export type TaskOp =
  | { readonly op: 'create'; readonly subject: string }
  | {
      readonly op: 'update';
      readonly taskId: string;
      readonly status: TodoStatus | 'deleted' | null;
      readonly subject: string | null;
    };

export interface TranscriptLineInfo {
  readonly model: string | null;
  readonly messageId: string | null;
  readonly usage: TokenCounts | null;
  /** Full replacement list from TodoWrite, or null when this line has none. */
  readonly todos: readonly TodoItem[] | null;
  readonly taskOps: readonly TaskOp[];
  /** The last text the agent wrote in this message (secret-masked, short), or null. */
  readonly thought: string | null;
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

const TODO_STATUSES: readonly string[] = ['pending', 'in_progress', 'completed'];
const toStatus = (v: unknown): TodoStatus =>
  typeof v === 'string' && TODO_STATUSES.includes(v) ? (v as TodoStatus) : 'pending';
const text = (v: string): string => truncate(v, MAX_TODO_TEXT);

const modelOf = (m: Obj): string | null => safeModelId(m.model);

function usageOf(m: Obj): TokenCounts | null {
  if (!isObj(m.usage)) return null;
  const u = m.usage;
  return {
    input: count(u.input_tokens),
    output: count(u.output_tokens),
    cacheRead: count(u.cache_read_input_tokens),
    cacheWrite: count(u.cache_creation_input_tokens),
  };
}

function todosOf(input: Obj): TodoItem[] | null {
  if (!Array.isArray(input.todos)) return null;
  return input.todos
    .filter(isObj)
    .flatMap((t) => {
      const content = str(t.content);
      return content ? [{ content: text(content), status: toStatus(t.status) }] : [];
    })
    .slice(0, MAX_TODOS);
}

function taskOpOf(name: string, input: Obj): TaskOp | null {
  if (name === 'TaskCreate') {
    const subject = str(input.subject);
    return subject ? { op: 'create', subject: text(subject) } : null;
  }
  const taskId = str(input.taskId);
  if (name !== 'TaskUpdate' || !taskId) return null;
  const subject = str(input.subject);
  return {
    op: 'update',
    taskId,
    status:
      input.status === 'deleted' ? 'deleted' : str(input.status) ? toStatus(input.status) : null,
    subject: subject ? text(subject) : null,
  };
}

function toolsOf(content: unknown): Pick<TranscriptLineInfo, 'todos' | 'taskOps'> {
  let todos: TodoItem[] | null = null;
  const taskOps: TaskOp[] = [];
  if (!Array.isArray(content)) return { todos, taskOps };
  for (const block of content) {
    if (!isObj(block) || block.type !== 'tool_use' || !isObj(block.input)) continue;
    const name = str(block.name) ?? '';
    if (name === 'TodoWrite') todos = todosOf(block.input) ?? todos;
    const op = taskOpOf(name, block.input);
    if (op) taskOps.push(op);
  }
  return { todos, taskOps };
}

const THOUGHT_MAX = 140;

/** The message's last text block: one line, secrets masked, cut short. */
/** Characters of a message looked at for the thought (well past the cut, so redaction holds). */
const THOUGHT_SCAN = 1_000;

function thoughtOf(content: unknown): string | null {
  if (!Array.isArray(content)) return null;
  let last: string | null = null;
  for (const block of content)
    if (isObj(block) && block.type === 'text' && str(block.text)) last = block.text as string;
  // Messages can be many KB; only the start is shown, so redact and trim just that part.
  return last === null ? null : truncate(last.slice(0, THOUGHT_SCAN), THOUGHT_MAX) || null;
}

function safeJson(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

export function parseTranscriptLine(line: string): TranscriptLineInfo | null {
  // Cheap pre-filter: most lines (user turns, snapshots, request blobs) are irrelevant.
  if (!line.includes('assistant')) return null;
  const row = safeJson(line);
  if (!isObj(row) || row.type !== 'assistant' || row.isSidechain === true) return null;
  const m = row.message;
  if (!isObj(m)) return null;
  const info: TranscriptLineInfo = {
    model: modelOf(m),
    messageId: str(m.id),
    usage: usageOf(m),
    ...toolsOf(m.content),
    thought: thoughtOf(m.content),
  };
  const useful = info.model || info.usage || info.todos || info.taskOps.length > 0 || info.thought;
  return useful ? info : null;
}
