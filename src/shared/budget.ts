import { z } from 'zod';

/**
 * Cost guard: a daily budget for the estimated cost. Pure: parsing the input, the thresholds
 * and which once-a-day notices are due. It never stops or blocks an agent.
 */

/** The highest daily budget the office accepts (USD). */
export const MAX_DAILY_BUDGET = 100_000;
/** At this share of the budget a calm notice shows. */
export const NEAR_SHARE = 0.8;

/** A budget in USD, rounded to cents. */
export const DailyBudgetSchema = z
  .number()
  .finite()
  .positive()
  .max(MAX_DAILY_BUDGET)
  .transform((n) => Math.round(n * 100) / 100)
  .refine((n) => n > 0, 'budget too small');

export type BudgetLevel = 'off' | 'ok' | 'near' | 'over';

/** A typed budget ("5", " $12.50 "), or null for "no budget" (empty, zero, junk or too big). */
export function parseBudgetInput(raw: string | null): number | null {
  if (raw === null) return null;
  const text = raw.trim().replace(/^\$\s*/, '');
  if (text === '') return null;
  const r = DailyBudgetSchema.safeParse(Number(text));
  return r.success ? r.data : null;
}

/** How today's spend sits against the budget: near from 80%, over from 100%. */
export function budgetLevel(spent: number | null, budget: number | null): BudgetLevel {
  if (budget === null || budget <= 0) return 'off';
  if (spent === null || !Number.isFinite(spent)) return 'ok';
  if (spent >= budget) return 'over';
  return spent >= budget * NEAR_SHARE ? 'near' : 'ok';
}

/** The days each notice last showed (YYYY-MM-DD, local), so each shows once per day. */
export interface BudgetSeen {
  readonly near: string | null;
  readonly over: string | null;
}

export const noneSeen = (): BudgetSeen => ({ near: null, over: null });

export interface BudgetPlan {
  /** Which notice to show now, if any. */
  readonly notice: 'near' | 'over' | null;
  readonly seen: BudgetSeen;
}

/**
 * Which notice is due. Each shows at most once per day; going straight past 100% shows only the
 * over notice (and counts the near one as seen, so it does not follow later).
 */
export function planBudgetNotice(level: BudgetLevel, seen: BudgetSeen, today: string): BudgetPlan {
  if (level === 'over') {
    if (seen.over === today) return { notice: null, seen };
    return { notice: 'over', seen: { near: today, over: today } };
  }
  if (level === 'near' && seen.near !== today)
    return { notice: 'near', seen: { ...seen, near: today } };
  return { notice: null, seen };
}

const SeenSchema = z.object({
  near: z.string().max(10).nullable(),
  over: z.string().max(10).nullable(),
});

/** Reads stored notice days; anything broken counts as nothing seen. */
export function parseSeen(raw: unknown): BudgetSeen {
  const r = SeenSchema.safeParse(raw);
  return r.success ? r.data : noneSeen();
}

/** The words for each notice. Privacy mode leaves out the amounts. */
export function budgetNoticeText(
  notice: 'near' | 'over',
  spent: string,
  budget: string,
  privacy: boolean,
): string {
  const keepGoing = 'Agents keep working.';
  if (notice === 'near')
    return privacy
      ? `Today's estimated cost is near your daily budget. ${keepGoing}`
      : `Today's estimated cost is ${spent}, near your ${budget} daily budget. ${keepGoing}`;
  return privacy
    ? `Today's estimated cost passed your daily budget. ${keepGoing}`
    : `Today's estimated cost is ${spent}, over your ${budget} daily budget. ${keepGoing}`;
}

/** The local calendar day, as the notices count it. */
export const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
