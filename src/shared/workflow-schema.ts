/**
 * Checks the workflow boards the page gets from the office: anything malformed is dropped,
 * never drawn.
 */
import { z } from 'zod';
import type { WorkflowBoard } from './workflows';

/** More boards than this at once is not a real office: the rest are left out. */
export const MAX_BOARDS = 12;

const Count = z.number().int().nonnegative().max(100_000);
const Time = z.number().int().nonnegative();

const BoardHelperSchema = z.object({
  type: z.string().max(200),
  status: z.enum(['done', 'failed']),
  result: z.string().max(400).nullable(),
  at: Time,
});

const BoardSchema = z.object({
  id: z.string().min(1).max(400),
  sessionId: z.string().min(1).max(200),
  project: z.string().max(4096),
  startedAt: Time,
  endedAt: Time.nullable(),
  done: Count,
  running: Count,
  failed: Count,
  total: Count,
  recent: z.array(BoardHelperSchema).max(20),
});

/** Valid boards only (order kept), at most MAX_BOARDS; anything else gives none. */
export function parseWorkflowBoards(raw: unknown): WorkflowBoard[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_BOARDS).flatMap((b) => {
    const r = BoardSchema.safeParse(b);
    return r.success ? [r.data] : [];
  });
}
