/**
 * Games add-on, Bug Hunt: what the office tells the page about each open bug (one real failed
 * step that was not squashed yet). The text is the redacted first line of the failed step;
 * it lives in the server's memory only, never in the coin file. Pure.
 */
import { z } from 'zod';
import { MAX_FAILURES } from './coin-ledger';
import { FAILURE_ID } from './coin-rules';
import type { RoomEvent } from './events';
import { truncate } from './labels';
import { redactSecrets } from './redact';

/** Longest failure text shown on a bug's card. */
export const BUG_TEXT_MAX = 120;
/** Most open bugs the office lists (the page shows a few and queues the rest). */
export const MAX_LISTED_BUGS = 40;

/** What failed, for the card: who, in which project, and the step's first line. */
export interface BugNote {
  /** The agent's id in the room ("session" or "session:agent"). */
  readonly agent: string;
  readonly project: string;
  readonly text: string;
}

/** One open bug as GET /api/games/bugs lists it. Note fields are null when not known. */
export interface BugView {
  readonly id: string;
  readonly at: number;
  /** The same step worked later: a golden bug. */
  readonly fixed: boolean;
  readonly agent: string | null;
  readonly project: string | null;
  readonly text: string | null;
}

/** The first line of a failed step, redacted and short. */
export function firstLine(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== '') ?? '';
  return truncate(redactSecrets(line.trim()), BUG_TEXT_MAX);
}

/** The note for a tool_fail event; null for anything else. */
export function bugNote(e: RoomEvent): BugNote | null {
  if (e.kind !== 'tool_fail' || !e.activity?.tool) return null;
  return {
    agent: e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId,
    project: redactSecrets(e.project),
    text: firstLine(e.activity.label),
  };
}

const n = z.number().int().nonnegative();
const short = (max: number) => z.string().max(max).nullable();

const BugListSchema = z.object({
  bugs: z
    .array(
      z.object({
        id: z.string().regex(FAILURE_ID),
        at: n,
        fixed: z.boolean(),
        agent: short(420),
        project: short(400),
        text: short(BUG_TEXT_MAX * 2),
      }),
    )
    .max(Math.max(MAX_LISTED_BUGS, MAX_FAILURES)),
});

/** The page checks what the office sent; anything malformed is null (no bugs drawn). */
export function parseBugs(value: unknown): readonly BugView[] | null {
  const r = BugListSchema.safeParse(value);
  return r.success ? r.data.bugs : null;
}
