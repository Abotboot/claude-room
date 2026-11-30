/**
 * Games add-on, daily puzzle: what the office and the page say to each other about today's
 * answer. No puzzle data in here, so the page can check replies without downloading it.
 */
import { z } from 'zod';

/** What GET /api/games/puzzle answers: today's day number and today's answer, if any. */
export interface PuzzleView {
  readonly day: number;
  readonly choice: number | null;
  readonly correct: boolean | null;
}

const Int = z.number().int();

/** The body the page sends. */
export const PuzzleBodySchema = z
  .object({ day: Int.min(0).max(1_000_000), choice: Int.min(0).max(9) })
  .strict();

const ViewSchema = z.object({
  day: Int,
  choice: Int.min(0).max(9).nullable(),
  correct: z.boolean().nullable(),
});

/** The page checks what the server sent; anything malformed is null. */
export function parsePuzzleView(value: unknown): PuzzleView | null {
  const r = ViewSchema.safeParse(value);
  return r.success ? r.data : null;
}
