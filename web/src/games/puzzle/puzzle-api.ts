import { parseCoinView, type CoinView } from '../../../../src/shared/coin-shop';
import { parsePuzzleView, type PuzzleView } from '../../../../src/shared/puzzle-view';

/** Today's day number and answer from the office; null when it cannot be read. */
export async function fetchPuzzle(get: typeof fetch = fetch): Promise<PuzzleView | null> {
  try {
    const res = await get('/api/games/puzzle', { cache: 'no-store' });
    if (!res.ok) return null;
    return parsePuzzleView(await res.json());
  } catch {
    return null;
  }
}

export interface PuzzleAnswer {
  /** Today's answer as the office now has it (null when it could not say). */
  readonly puzzle: PuzzleView | null;
  /** Coins the answer paid; null when it was refused. */
  readonly coins: number | null;
  readonly view: CoinView | null;
  /** 'answered', 'stale', 'choice', 'busy' (too many clicks) or 'offline'; null when taken. */
  readonly error: string | null;
}

type Raw = { error?: unknown; puzzle?: unknown; coins?: unknown; view?: unknown } | null;

const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;

/** Sends the day's one answer; the office checks it against its own puzzle and clock. */
export async function postPuzzle(
  day: number,
  choice: number,
  post: typeof fetch = fetch,
): Promise<PuzzleAnswer> {
  try {
    const res = await post('/api/games/puzzle', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ day, choice }),
    });
    const raw = (await res.json().catch(() => null)) as Raw;
    const puzzle = parsePuzzleView(raw?.puzzle);
    if (res.ok)
      return { puzzle, coins: count(raw?.coins), view: parseCoinView(raw?.view), error: null };
    const error =
      res.status === 429 ? 'busy' : typeof raw?.error === 'string' ? raw.error : 'offline';
    return { puzzle, coins: null, view: null, error };
  } catch {
    return { puzzle: null, coins: null, view: null, error: 'offline' };
  }
}
