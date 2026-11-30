/**
 * Surprises tied to real events, and when each one may happen. Pure (no Pixi, no DOM):
 * - a pull request merged with `gh pr merge` rings the desk bell (and a short cheer);
 * - checks of one of your pull requests turn red: the plumber goes to the GitHub rack;
 * - the first event after 6 quiet hours brings the morning paper;
 * - a long helper run finishing (the workflow board is done) pops a small trophy;
 * - Friday afternoon after a busy week, pizza.
 */
import { MERGE_PR, type EffectKind } from '../../../src/shared/celebrations';
import { prKey, type GithubView } from '../../../src/shared/github';
import type { WorkflowBoard } from '../../../src/shared/workflows';
import { dayKey } from './rare';

export const SURPRISES = ['bell', 'plumber', 'morning', 'trophy', 'pizza'] as const;
export type Surprise = (typeof SURPRISES)[number];

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Least time between two of the same surprise, so a busy office stays calm. */
export const SURPRISE_GAP_MS: Readonly<Record<Surprise, number>> = {
  bell: 2 * MIN,
  plumber: 15 * MIN,
  morning: 6 * HOUR,
  trophy: 5 * MIN,
  pizza: 24 * HOUR,
};

/** When each surprise last happened. Never mutated: every update returns a new object. */
export type SurpriseClock = Readonly<Partial<Record<Surprise, number>>>;

export function mayFire(clock: SurpriseClock, kind: Surprise, now: number): boolean {
  const last = clock[kind];
  return last === undefined || now - last >= SURPRISE_GAP_MS[kind];
}

export const fired = (clock: SurpriseClock, kind: Surprise, now: number): SurpriseClock => ({
  ...clock,
  [kind]: now,
});

/** A pull request merged (`gh pr merge`), not a plain git merge. */
export const isPrMerge = (e: { readonly kind: EffectKind; readonly label: string | null }) =>
  e.kind === 'party' && e.label === MERGE_PR;

/**
 * Your pull requests whose checks just turned red: known before with another state, failing
 * now. Nothing on the first feed (that is the past, not news).
 */
export function turnedRed(prev: GithubView | null, next: GithubView | null): string[] {
  if (prev?.state !== 'ready' || next?.state !== 'ready') return [];
  const before = new Map(prev.prs.filter((p) => p.mine).map((p) => [prKey(p.repo, p.number), p]));
  return next.prs
    .filter((p) => {
      const old = before.get(prKey(p.repo, p.number));
      return p.mine && p.checks === 'failure' && old !== undefined && old.checks !== 'failure';
    })
    .map((p) => prKey(p.repo, p.number));
}

/** This long without an event makes a night. */
export const QUIET_NIGHT_MS = 6 * HOUR;

export interface Morning {
  /** The first event after the quiet night. */
  readonly at: number;
  /** The last event before it. */
  readonly lastBefore: number;
}

/**
 * Today's morning, if there was one: the latest event that came after 6 quiet hours, when it
 * is from today. `times` are event times, oldest first.
 */
export function morningIn(times: readonly number[], now: number): Morning | null {
  for (let i = times.length - 1; i > 0; i--) {
    const at = times[i] as number;
    const before = times[i - 1] as number;
    if (at - before < QUIET_NIGHT_MS) continue;
    return dayKey(at) === dayKey(now) && at <= now ? { at, lastBefore: before } : null;
  }
  return null;
}

/** A helper run this long counts as a long run. */
export const LONG_RUN_MS = 10 * MIN;

/** Long runs whose board was running before and is done now. */
export function longRunsDone(
  prev: readonly WorkflowBoard[],
  next: readonly WorkflowBoard[],
): WorkflowBoard[] {
  const running = new Set(prev.filter((b) => b.endedAt === null).map((b) => b.id));
  return next.filter(
    (b) => running.has(b.id) && b.endedAt !== null && b.endedAt - b.startedAt >= LONG_RUN_MS,
  );
}

/** A week with this many active hours (the "This week" count) is a busy one. */
export const BUSY_WEEK_HOURS = 15;
const FRIDAY = 5;
const PIZZA_FROM_HOUR = 12;
const PIZZA_TO_HOUR = 18;

/** Friday, from noon to 6 pm. */
export function fridayAfternoon(now: number): boolean {
  const d = new Date(now);
  return d.getDay() === FRIDAY && d.getHours() >= PIZZA_FROM_HOUR && d.getHours() < PIZZA_TO_HOUR;
}

/**
 * Friday pizza: Friday afternoon, a busy week, and no pizza yet today (pizza night shares the
 * same day, so there is never a second one).
 */
export function fridayPizzaDue(
  now: number,
  activeHours: number | null,
  lastPizzaDay: string | null,
): boolean {
  if (!fridayAfternoon(now) || lastPizzaDay === dayKey(now)) return false;
  return activeHours !== null && activeHours >= BUSY_WEEK_HOURS;
}

/** The week's hours as last asked: `value` is null when asking failed (it is not asked again soon). */
export interface HoursMemo {
  readonly value: number | null;
  readonly at: number;
}

/** What the pizza check does now: nothing, use the remembered hours, or ask the office. */
export type PizzaStep = 'skip' | 'memo' | 'ask';

/**
 * The pizza check, before any request: nothing while surprises are off or not live (focus,
 * replay), outside Friday afternoon, after today's pizza, or while nobody works. A recent
 * answer (or a recent failure) is reused for `ttlMs`, so the office is not asked again soon.
 */
export function pizzaStep(c: {
  readonly enabled: boolean;
  readonly live: boolean;
  readonly now: number;
  readonly lastPizzaDay: string | null;
  readonly working: boolean;
  readonly memo: HoursMemo | null;
  readonly ttlMs: number;
}): PizzaStep {
  if (!c.enabled || !c.live || !c.working) return 'skip';
  if (!fridayAfternoon(c.now) || c.lastPizzaDay === dayKey(c.now)) return 'skip';
  return c.memo && c.now - c.memo.at < c.ttlMs ? 'memo' : 'ask';
}
