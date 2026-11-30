/**
 * Games add-on: how coins are earned. Only real work pays, and every source has a daily cap
 * so a flood of events (or a script posting fake ones) can never earn more than a normal day.
 * Pure.
 */

export const COIN_SOURCES = ['task', 'session', 'fix', 'ci', 'pr', 'bug', 'puzzle'] as const;
export type CoinSource = (typeof COIN_SOURCES)[number];

export interface CoinRule {
  /** Coins for one of these. */
  readonly coins: number;
  /** Most coins from this source in one local day. */
  readonly dailyCap: number;
  /** Plain words for the shop card. */
  readonly label: string;
}

export const COIN_RULES: Readonly<Record<CoinSource, CoinRule>> = {
  task: { coins: 2, dailyCap: 30, label: 'A task finished' },
  session: { coins: 5, dailyCap: 25, label: 'A session completed' },
  fix: { coins: 3, dailyCap: 30, label: 'A failed step fixed' },
  ci: { coins: 5, dailyCap: 25, label: 'Checks turned green' },
  pr: { coins: 10, dailyCap: 50, label: 'A pull request merged' },
  bug: { coins: 1, dailyCap: 20, label: 'A bug squashed' },
  /** One try a day: the day's first answer pays only when it is right. */
  puzzle: { coins: 5, dailyCap: 5, label: "Today's puzzle solved" },
};

/** Sources that only count while GitHub in the office is on. */
export const GITHUB_SOURCES: ReadonlySet<CoinSource> = new Set(['ci', 'pr']);

export type DayCoins = Readonly<Record<CoinSource, number>>;

export const emptyDay = (): DayCoins => ({
  task: 0,
  session: 0,
  fix: 0,
  ci: 0,
  pr: 0,
  bug: 0,
  puzzle: 0,
});

/**
 * How many coins `count` more of a source pay today, after what it already paid. Never more
 * than what is left under the cap, never negative.
 */
export function payable(source: CoinSource, paidToday: number, count = 1): number {
  const rule = COIN_RULES[source];
  const left = Math.max(0, rule.dailyCap - paidToday);
  return Math.min(left, Math.max(0, Math.floor(count)) * rule.coins);
}

/**
 * Bug Hunt: a bug from a failure that was fixed later is golden and pays this many times a
 * normal bug (still under the day's cap).
 */
export const GOLDEN_BUG_TIMES = 3;

/** Coins one squash pays at most, before the day's cap. */
export const bugCoins = (golden: boolean): number =>
  COIN_RULES.bug.coins * (golden ? GOLDEN_BUG_TIMES : 1);

/** Failure ids: 16 lower-case hex characters. */
export const FAILURE_ID = /^[0-9a-f]{16}$/;

/** FNV-1a over a string with a given offset basis: a 32-bit number. */
function fnv(text: string, basis: number): number {
  let h = basis >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const hex8 = (n: number): string => n.toString(16).padStart(8, '0');

/** A short name for a step's text (its command or file), so a ledger never keeps the text. */
export const stepHash = (label: string): string => hex8(fnv(label, 0x811c9dc5));

/**
 * A stable id for one failed step (the same event always gives the same id, also after a
 * restart): who failed, with which tool and step, and when. Two steps that fail in the same
 * millisecond (parallel tool calls) still get two ids. Not a secret, just a name.
 */
export function failureId(e: {
  readonly sessionId: string;
  readonly agentId: string | null;
  readonly at: number;
  readonly tool: string;
  /** The step's text (command, file); only its hash goes into the id. */
  readonly step?: string;
}): string {
  const step = e.step === undefined ? '' : `|${stepHash(e.step)}`;
  const text = `${e.sessionId}|${e.agentId ?? ''}|${e.tool}|${e.at}${step}`;
  return hex8(fnv(text, 0x811c9dc5)) + hex8(fnv(text, 0x050c5d1f));
}
