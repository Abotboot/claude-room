import { parseBugs, type BugView } from '../../../src/shared/bug-hunt';
import { parseCoinView, type CoinView } from '../../../src/shared/coin-shop';

/** The coin ledger from the office on this computer; null when it cannot be read. */
export async function fetchCoins(get: typeof fetch = fetch): Promise<CoinView | null> {
  try {
    const res = await get('/api/games/coins', { cache: 'no-store' });
    if (!res.ok) return null;
    return parseCoinView(await res.json());
  } catch {
    return null;
  }
}

/** The open bugs, newest first; null when the office cannot be read (or Bug Hunt is off). */
export async function fetchBugs(get: typeof fetch = fetch): Promise<readonly BugView[] | null> {
  try {
    const res = await get('/api/games/bugs', { cache: 'no-store' });
    if (!res.ok) return null;
    return parseBugs(await res.json());
  } catch {
    return null;
  }
}

export interface ShopAnswer {
  readonly view: CoinView | null;
  /** 'funds', 'owned', 'unknown', 'not-owned', 'squashed', 'busy' (too many clicks) or 'offline'. */
  readonly error: string | null;
  /** Coins a squash paid (0 at the day's limit); null for anything else. */
  readonly coins: number | null;
}

type Raw = { error?: unknown; view?: unknown; coins?: unknown } | null;

const coinsOf = (raw: Raw): number | null =>
  typeof raw?.coins === 'number' && Number.isInteger(raw.coins) && raw.coins >= 0
    ? raw.coins
    : null;

/** Buys an item, changes what is in use, or squashes a bug; the server checks everything again. */
export async function postShop(
  what: 'buy' | 'use' | 'squash',
  body: object,
  post: typeof fetch = fetch,
): Promise<ShopAnswer> {
  try {
    const res = await post(`/api/games/${what}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const raw = (await res.json().catch(() => null)) as Raw;
    if (res.ok) return { view: parseCoinView(raw), error: null, coins: coinsOf(raw) };
    const error =
      res.status === 429 ? 'busy' : typeof raw?.error === 'string' ? raw.error : 'offline';
    return { view: parseCoinView(raw?.view), error, coins: null };
  } catch {
    return { view: null, error: 'offline', coins: null };
  }
}
