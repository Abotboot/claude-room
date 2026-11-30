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

export interface ShopAnswer {
  readonly view: CoinView | null;
  /** 'funds', 'owned', 'unknown', 'not-owned', 'busy' (too many clicks) or 'offline'. */
  readonly error: string | null;
}

/** Buys an item or changes what is in use; the server checks everything again. */
export async function postShop(
  what: 'buy' | 'use',
  body: object,
  post: typeof fetch = fetch,
): Promise<ShopAnswer> {
  try {
    const res = await post(`/api/games/${what}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const raw = (await res.json().catch(() => null)) as { error?: unknown; view?: unknown } | null;
    if (res.ok) return { view: parseCoinView(raw), error: null };
    const error =
      res.status === 429 ? 'busy' : typeof raw?.error === 'string' ? raw.error : 'offline';
    return { view: parseCoinView(raw?.view), error };
  } catch {
    return { view: null, error: 'offline' };
  }
}
