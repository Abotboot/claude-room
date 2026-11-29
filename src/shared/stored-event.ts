import { z } from 'zod';
import { EFFECT_KINDS } from './celebrations';
import type { RoomEvent } from './events';
import { safeModelId } from './models';
import { storedProject } from './project';
import { MAX_TODOS, MAX_TODO_TEXT, type TodoChange } from './todos';

/**
 * Schema for RoomEvents read back from disk or from /api/events. Stored data is
 * treated as untrusted: anything that does not look like a RoomEvent is dropped.
 */
const KINDS = [
  'session_start',
  'session_end',
  'prompt',
  'tool_start',
  'tool_end',
  'tool_fail',
  'needs_boss',
  'idle_prompt',
  'subagent_start',
  'subagent_stop',
  'stop',
  'compact',
  'teammate_idle',
  'unknown',
] as const;

const ACTIVITY_KINDS = [
  'thinking',
  'typing',
  'reading',
  'searching',
  'terminal',
  'browsing',
  'mcp',
  'delegating',
  'planning',
  'resting',
  'other',
] as const;

const EffectSchema = z.object({
  kind: z.enum(EFFECT_KINDS),
  label: z.string().max(100).nullable(),
});

const ActivitySchema = z.object({
  kind: z.enum(ACTIVITY_KINDS),
  label: z.string().max(200),
  tool: z.string().max(300).optional(),
});

const TODO_STATUS = z.enum(['pending', 'in_progress', 'completed']);
const TodoText = z
  .string()
  .min(1)
  .max(MAX_TODO_TEXT * 2);

const TodoChangeSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('replace'),
    todos: z.array(z.object({ id: TodoText, text: TodoText, status: TODO_STATUS })).max(MAX_TODOS),
  }),
  z.object({ op: z.literal('create'), text: TodoText }),
  z.object({
    op: z.literal('update'),
    id: TodoText,
    status: z.union([TODO_STATUS, z.literal('deleted')]).optional(),
    text: TodoText.optional(),
  }),
]);

export const StoredEventSchema = z.object({
  kind: z.enum(KINDS),
  hook: z.string().max(100),
  sessionId: z.string().min(1).max(200),
  agentId: z.string().max(200).nullable(),
  agentType: z.string().max(200).nullable(),
  cwd: z.string().max(4096),
  project: z.string().max(4096),
  activity: ActivitySchema.nullable(),
  message: z.string().max(10_000).nullable(),
  /** Absent in events stored before the todo whiteboard existed. */
  todos: TodoChangeSchema.nullable().optional(),
  // Events stored before effects existed have no field: treat as none.
  effect: EffectSchema.nullable()
    .optional()
    .transform((v) => v ?? null),
  // Events stored before agent-team notes existed have no recipient: treat as none.
  recipient: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  // Events stored before the SessionStart model existed have none.
  model: z
    .string()
    .max(100)
    .nullable()
    .optional()
    .transform((v) => safeModelId(v ?? null)),
  at: z.number().int().nonnegative(),
});

/**
 * The monitor's code/command detail lives in memory only: it is never written to disk
 * or served from /api/events, so replay shows no code. Returns a copy (or `e` if bare).
 */
export const withoutDetail = (e: RoomEvent): RoomEvent =>
  e.detail === null ? e : { ...e, detail: null };

export function parseStoredEvent(raw: unknown): RoomEvent | null {
  const r = StoredEventSchema.safeParse(raw);
  if (!r.success) return null;
  const { activity, todos, project, ...fields } = r.data;
  const rest = {
    ...fields,
    project: storedProject(project, fields.cwd),
    todos: (todos ?? null) as TodoChange | null,
    detail: null,
  };
  if (!activity) return { ...rest, activity: null };
  const { tool, ...act } = activity;
  return { ...rest, activity: tool === undefined ? act : { ...act, tool } };
}

/** Parses a list, keeping only valid events (order preserved). */
export const parseStoredEvents = (raw: readonly unknown[]): RoomEvent[] =>
  raw.flatMap((r) => {
    const e = parseStoredEvent(r);
    return e ? [e] : [];
  });
