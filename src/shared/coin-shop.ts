/**
 * Games add-on: buying, picking what is in use, the saved ledger's schema and what the page is
 * told (GET /api/games/coins). Every change returns a new ledger. Pure.
 */
import { z } from 'zod';
import {
  balanceOf,
  MAX_CI_PAID,
  MAX_FAILURES,
  MAX_PAID_SESSIONS,
  MAX_RECENT,
  MAX_SQUASHED,
  type CoinLedger,
  type Earning,
} from './coin-ledger';
import {
  COIN_RULES,
  COIN_SOURCES,
  FAILURE_ID,
  GITHUB_SOURCES,
  type CoinSource,
} from './coin-rules';
import { SHOP_CATEGORIES, SHOP_ID, SHOP_ITEMS, shopItem, type ShopCategory } from './shop-catalog';

export type BuyError = 'unknown' | 'owned' | 'funds';
export type ShopResult =
  | { readonly ok: true; readonly ledger: CoinLedger }
  | { readonly ok: false; readonly error: BuyError | 'not-owned' };

/** Buys an item: it must be sold here, not owned yet, and paid in full. It goes in use. */
export function buy(l: CoinLedger, id: string): ShopResult {
  const it = shopItem(id);
  if (!it) return { ok: false, error: 'unknown' };
  if (l.owned.includes(id)) return { ok: false, error: 'owned' };
  if (balanceOf(l) < it.price) return { ok: false, error: 'funds' };
  return {
    ok: true,
    ledger: {
      ...l,
      spent: l.spent + it.price,
      owned: [...l.owned, id],
      using: { ...l.using, [it.category]: id },
    },
  };
}

/** Puts an owned item in use, or (null) takes its category's item out of the office. */
export function useItem(l: CoinLedger, category: ShopCategory, id: string | null): ShopResult {
  if (id === null) {
    const { [category]: _gone, ...using } = l.using;
    return { ok: true, ledger: { ...l, using } };
  }
  const it = shopItem(id);
  if (!it || it.category !== category) return { ok: false, error: 'unknown' };
  if (!l.owned.includes(id)) return { ok: false, error: 'not-owned' };
  return { ok: true, ledger: { ...l, using: { ...l.using, [category]: id } } };
}

const n = z.number().int().nonnegative();
const ItemId = z.string().regex(SHOP_ID);
const Source = z.enum(COIN_SOURCES);
const Using = z.partialRecord(z.enum(SHOP_CATEGORIES), ItemId);
// A ledger from before the daily puzzle has no puzzle count yet.
const Day = z.object({ task: n, session: n, fix: n, ci: n, pr: n, bug: n, puzzle: n.default(0) });
const EarningSchema = z.object({ at: n, source: Source, coins: n });

const LedgerSchema = z.object({
  version: z.literal(1),
  until: n,
  earned: n,
  spent: n,
  day: z.number().int().min(-1),
  today: Day,
  paidSessions: z.array(z.string().max(200)).max(MAX_PAID_SESSIONS),
  failures: z
    .array(
      z.object({
        id: z.string().regex(FAILURE_ID),
        at: n,
        key: z.string().max(800),
        fixed: z.boolean(),
      }),
    )
    .max(MAX_FAILURES),
  squashed: z.array(z.string().regex(FAILURE_ID)).max(MAX_SQUASHED),
  ciPaid: z.array(z.string().max(250)).max(MAX_CI_PAID),
  owned: z.array(ItemId).max(SHOP_ITEMS.length),
  using: Using,
  recent: z.array(EarningSchema).max(MAX_RECENT),
  puzzle: z
    .object({ day: z.number().int(), choice: z.number().int().min(0).max(9), correct: z.boolean() })
    .nullable()
    .default(null),
});

/**
 * The saved ledger; anything unreadable is null. Items no longer sold are dropped, and
 * spending can never be more than what was earned.
 */
export function parseLedger(value: unknown): CoinLedger | null {
  const r = LedgerSchema.safeParse(value);
  if (!r.success || r.data.spent > r.data.earned) return null;
  const owned = [...new Set(r.data.owned)].filter((id) => shopItem(id));
  const using = Object.fromEntries(
    Object.entries(r.data.using).filter(
      ([cat, id]) => id && owned.includes(id) && shopItem(id)?.category === cat,
    ),
  );
  return { ...r.data, owned, using };
}

export interface SourceView {
  readonly source: CoinSource;
  readonly label: string;
  readonly coins: number;
  readonly today: number;
  readonly cap: number;
}

/** What GET /api/games/coins answers. */
export interface CoinView {
  readonly balance: number;
  readonly earned: number;
  readonly owned: readonly string[];
  readonly using: Readonly<Partial<Record<ShopCategory, string>>>;
  /** Each way to earn (GitHub ones only while GitHub is on), with today's coins and cap. */
  readonly sources: readonly SourceView[];
  readonly recent: readonly Earning[];
}

export function coinView(l: CoinLedger, github: boolean, day: number): CoinView {
  const sameDay = l.day === day;
  return {
    balance: balanceOf(l),
    earned: l.earned,
    owned: l.owned,
    using: l.using,
    sources: COIN_SOURCES.filter((s) => github || !GITHUB_SOURCES.has(s)).map((s) => ({
      source: s,
      label: COIN_RULES[s].label,
      coins: COIN_RULES[s].coins,
      today: sameDay ? l.today[s] : 0,
      cap: COIN_RULES[s].dailyCap,
    })),
    recent: [...l.recent].reverse(),
  };
}

const ViewSchema = z.object({
  balance: n,
  earned: n,
  owned: z.array(ItemId).max(SHOP_ITEMS.length),
  using: Using,
  sources: z
    .array(z.object({ source: Source, label: z.string().max(60), coins: n, today: n, cap: n }))
    .max(COIN_SOURCES.length),
  recent: z.array(EarningSchema).max(MAX_RECENT),
});

/** The page checks what the server sent; anything malformed is null (never drawn). */
export function parseCoinView(value: unknown): CoinView | null {
  const r = ViewSchema.safeParse(value);
  return r.success ? r.data : null;
}

/** Bodies the page may send. */
export const BuyBodySchema = z.object({ item: ItemId }).strict();
export const UseBodySchema = z
  .object({ category: z.enum(SHOP_CATEGORIES), item: ItemId.nullable() })
  .strict();
export const SquashBodySchema = z.object({ failure: z.string().regex(FAILURE_ID) }).strict();
