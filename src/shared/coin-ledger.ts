/**
 * Games add-on: the coin ledger. The server folds real events into it (see coin-rules.ts for
 * what pays) and keeps it in a private file; the page can only read it, buy, pick what is in
 * use, and squash a real failure in Bug Hunt. Every change returns a new ledger. Pure.
 */
import { MERGE_PR } from './celebrations';
import {
  emptyDay,
  failureId,
  GOLDEN_BUG_TIMES,
  payable,
  stepHash,
  type CoinSource,
  type DayCoins,
} from './coin-rules';
import type { RoomEvent } from './events';
import { localDayNumber } from './levels';
import type { ShopCategory } from './shop-catalog';
import { applyTodoChange, newlyDone, type Todo } from './todos';

export const MAX_PAID_SESSIONS = 500;
export const MAX_FAILURES = 200;
export const MAX_SQUASHED = 1_000;
export const MAX_CI_PAID = 100;
export const MAX_RECENT = 12;
/** Todo lists kept in memory at most (the oldest go first). */
export const MAX_LISTS = 200;

/** One failed step: squashable in Bug Hunt, and paid once when the same step then works. */
export interface Failure {
  readonly id: string;
  readonly at: number;
  /**
   * Who failed with which tool and step ("session:agent|Bash|<hash of the command>"), to see
   * the fix. Only a hash of the step: the ledger never keeps text from agent work.
   */
  readonly key: string;
  readonly fixed: boolean;
}

export interface Earning {
  readonly at: number;
  readonly source: CoinSource;
  readonly coins: number;
}

/** What the server keeps in coins.json: counts and ids only, never text from agent work. */
export interface CoinLedger {
  readonly version: 1;
  /** Time of the last event folded in. */
  readonly until: number;
  readonly earned: number;
  readonly spent: number;
  /** Local day number the `today` counts belong to (-1 before any). */
  readonly day: number;
  readonly today: DayCoins;
  readonly paidSessions: readonly string[];
  readonly failures: readonly Failure[];
  readonly squashed: readonly string[];
  /** Pull requests whose checks already paid today ("owner/repo#12"). */
  readonly ciPaid: readonly string[];
  readonly owned: readonly string[];
  /** The bought item shown in the office, per category. */
  readonly using: Readonly<Partial<Record<ShopCategory, string>>>;
  readonly recent: readonly Earning[];
  /** The daily puzzle's one answer, for the day it was given (null before any). */
  readonly puzzle: PuzzleAnswer | null;
}

/** The answer given to a day's puzzle: one try a day. */
export interface PuzzleAnswer {
  readonly day: number;
  readonly choice: number;
  readonly correct: boolean;
}

export const emptyLedger = (): CoinLedger => ({
  version: 1,
  until: 0,
  earned: 0,
  spent: 0,
  day: -1,
  today: emptyDay(),
  paidSessions: [],
  failures: [],
  squashed: [],
  ciPaid: [],
  owned: [],
  using: {},
  recent: [],
  puzzle: null,
});

export const balanceOf = (l: CoinLedger): number => Math.max(0, l.earned - l.spent);

/** The ledger plus each agent's todo list (memory only, to see tasks move to done). */
export interface CoinAcc {
  readonly ledger: CoinLedger;
  readonly lists: ReadonlyMap<string, readonly Todo[]>;
}

export const emptyCoinAcc = (ledger: CoinLedger = emptyLedger()): CoinAcc => ({
  ledger,
  lists: new Map(),
});

const keepLast = <T>(list: readonly T[], max: number): T[] =>
  list.length > max ? list.slice(list.length - max) : [...list];

/** A new day starts the daily counts again. */
export function rollDay(l: CoinLedger, at: number): CoinLedger {
  const day = localDayNumber(at);
  return day > l.day ? { ...l, day, today: emptyDay(), ciPaid: [] } : l;
}

/** Pays `count` of `source` at `at`, up to the day's cap. */
export function earn(l: CoinLedger, source: CoinSource, at: number, count = 1): CoinLedger {
  const rolled = rollDay(l, at);
  const coins = payable(source, rolled.today[source], count);
  if (coins === 0) return rolled;
  return {
    ...rolled,
    earned: rolled.earned + coins,
    today: { ...rolled.today, [source]: rolled.today[source] + coins },
    recent: keepLast([...rolled.recent, { at, source, coins }], MAX_RECENT),
  };
}

const agentKey = (e: RoomEvent): string =>
  e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId;

/** The same agent, tool and step (command, file): a later success of it fixes the failure. */
const stepKey = (e: RoomEvent, tool: string): string =>
  `${agentKey(e)}|${tool}|${stepHash(e.activity?.label ?? '')}`;

const isPrMerge = (e: RoomEvent): boolean =>
  e.effect?.kind === 'party' && e.effect.label === MERGE_PR;

function onFailure(l: CoinLedger, e: RoomEvent, tool: string): CoinLedger {
  const step = e.activity?.label ?? '';
  const id = failureId({ sessionId: e.sessionId, agentId: e.agentId, at: e.at, tool, step });
  if (l.failures.some((f) => f.id === id)) return l;
  const failure: Failure = { id, at: e.at, key: stepKey(e, tool), fixed: false };
  return { ...l, failures: keepLast([...l.failures, failure], MAX_FAILURES) };
}

/** The same agent got the same step to work after it failed: pays once for the fix. */
function onSuccess(l: CoinLedger, e: RoomEvent, tool: string): CoinLedger {
  const key = stepKey(e, tool);
  if (!l.failures.some((f) => f.key === key && !f.fixed)) return l;
  const failures = l.failures.map((f) => (f.key === key ? { ...f, fixed: true } : f));
  return earn({ ...l, failures }, 'fix', e.at);
}

function onSessionEnd(l: CoinLedger, e: RoomEvent): CoinLedger {
  if (e.agentId !== null || l.paidSessions.includes(e.sessionId)) return l;
  const paidSessions = keepLast([...l.paidSessions, e.sessionId], MAX_PAID_SESSIONS);
  return earn({ ...l, paidSessions }, 'session', e.at);
}

function onTodos(
  acc: CoinAcc,
  l: CoinLedger,
  e: RoomEvent,
): { l: CoinLedger; lists: CoinAcc['lists'] } {
  if (!e.todos) return { l, lists: acc.lists };
  const key = agentKey(e);
  const prev = acc.lists.get(key) ?? [];
  const next = applyTodoChange(prev, e.todos);
  const lists = new Map(acc.lists);
  lists.delete(key);
  lists.set(key, next);
  for (const old of lists.keys()) {
    if (lists.size <= MAX_LISTS) break;
    lists.delete(old);
  }
  let out = l;
  for (let i = newlyDone(prev, next); i > 0; i--) out = earn(out, 'task', e.at);
  return { l: out, lists };
}

/** One event: what it pays, if anything. */
function foldOne(acc: CoinAcc, e: RoomEvent, github: boolean): CoinAcc {
  const tool = e.activity?.tool;
  let l = rollDay(acc.ledger, e.at);
  if (e.kind === 'tool_fail' && tool) l = onFailure(l, e, tool);
  if (e.kind === 'tool_end' && tool) l = onSuccess(l, e, tool);
  if (e.kind === 'session_end') l = onSessionEnd(l, e);
  if (github && isPrMerge(e)) l = earn(l, 'pr', e.at);
  const todo = onTodos(acc, l, e);
  return { ledger: { ...todo.l, until: Math.max(todo.l.until, e.at) }, lists: todo.lists };
}

/**
 * Folds events (sorted by time) into the ledger; `until` keeps the newest time, so a restart
 * reads only what came after. `github`: merged pull requests pay only while GitHub is on.
 */
export function foldCoins(acc: CoinAcc, events: readonly RoomEvent[], github: boolean): CoinAcc {
  return events.reduce((out, e) => foldOne(out, e, github), acc);
}

/** Checks on a pull request turned green: pays once per pull request per day. */
export function earnCiGreen(l: CoinLedger, pr: string, at: number): CoinLedger {
  const rolled = rollDay(l, at);
  if (rolled.ciPaid.includes(pr)) return rolled;
  const ciPaid = keepLast([...rolled.ciPaid, pr], MAX_CI_PAID);
  return earn({ ...rolled, ciPaid }, 'ci', at);
}

export type SquashResult =
  | { readonly ok: true; readonly ledger: CoinLedger; readonly coins: number }
  | { readonly ok: false; readonly error: 'unknown' | 'squashed' };

/**
 * Bug Hunt: one squash per real failure id. Pays while under the day's cap; a golden bug (its
 * failure was fixed later) pays more.
 */
export function squash(l: CoinLedger, id: string, at: number): SquashResult {
  const failure = l.failures.find((f) => f.id === id);
  if (!failure) return { ok: false, error: 'unknown' };
  if (l.squashed.includes(id)) return { ok: false, error: 'squashed' };
  const marked = { ...l, squashed: keepLast([...l.squashed, id], MAX_SQUASHED) };
  const ledger = earn(marked, 'bug', at, failure.fixed ? GOLDEN_BUG_TIMES : 1);
  return { ok: true, ledger, coins: ledger.earned - l.earned };
}

/** Failures not squashed yet, newest first: the bugs Bug Hunt may show. */
export const openBugs = (l: CoinLedger, max = 20): readonly Failure[] =>
  l.failures
    .filter((f) => !l.squashed.includes(f.id))
    .slice(-max)
    .reverse();
