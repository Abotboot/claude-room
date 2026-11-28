import { z } from 'zod';
import type { RoomEvent } from './events';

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

const ActivitySchema = z.object({
  kind: z.enum(ACTIVITY_KINDS),
  label: z.string().max(200),
  tool: z.string().max(300).optional(),
});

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
  const { activity, ...rest } = r.data;
  if (!activity) return { ...rest, activity: null, detail: null };
  const { tool, ...act } = activity;
  return { ...rest, activity: tool === undefined ? act : { ...act, tool }, detail: null };
}

/** Parses a list, keeping only valid events (order preserved). */
export const parseStoredEvents = (raw: readonly unknown[]): RoomEvent[] =>
  raw.flatMap((r) => {
    const e = parseStoredEvent(r);
    return e ? [e] : [];
  });
