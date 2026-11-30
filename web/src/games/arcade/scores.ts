/**
 * Local high scores: the top 10 per game, kept in this browser only (never sent anywhere).
 * Storage can be missing or full (private windows); every read and write is guarded, and a
 * broken or old value just starts an empty board. Pure apart from load and save.
 */
import { GAME_IDS, type GameId } from './types';

export const TOP = 10;
export const SCORES_KEY = 'claude-room.arcade-scores';

export interface ScoreEntry {
  readonly score: number;
  /** When it was set (ms since 1970). */
  readonly at: number;
}

export type Board = Readonly<Record<GameId, readonly ScoreEntry[]>>;

export const emptyBoard = (): Board => ({ merge: [], dash: [], squash: [] });

const isEntry = (v: unknown): v is ScoreEntry => {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.score === 'number' &&
    Number.isFinite(e.score) &&
    e.score >= 0 &&
    typeof e.at === 'number' &&
    Number.isFinite(e.at)
  );
};

const sortList = (list: readonly ScoreEntry[]): ScoreEntry[] =>
  [...list].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, TOP);

/** A stored board, or an empty one for anything that does not look right. */
export function parseBoard(raw: string | null): Board {
  if (!raw) return emptyBoard();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyBoard();
  }
  if (typeof data !== 'object' || data === null) return emptyBoard();
  const rec = data as Record<string, unknown>;
  const pick = (id: GameId): ScoreEntry[] => {
    const list = rec[id];
    return Array.isArray(list)
      ? sortList(list.filter(isEntry).map((e) => ({ score: Math.floor(e.score), at: e.at })))
      : [];
  };
  return { merge: pick('merge'), dash: pick('dash'), squash: pick('squash') };
}

/** Adds a finished game. rank is its place (1 to 10), or null when it did not make the list. */
export function addScore(
  board: Board,
  id: GameId,
  entry: ScoreEntry,
): { board: Board; rank: number | null } {
  if (entry.score <= 0) return { board, rank: null };
  const list = sortList([...board[id], entry]);
  const at = list.indexOf(entry);
  return { board: { ...board, [id]: list }, rank: at < 0 ? null : at + 1 };
}

export const best = (board: Board, id: GameId): number => board[id][0]?.score ?? 0;

/** Every game's best, in the arcade's order. */
export const bests = (board: Board): readonly number[] => GAME_IDS.map((id) => best(board, id));

export interface ScoreStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const browserStore = (): ScoreStore | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function loadBoard(store: ScoreStore | null = browserStore()): Board {
  try {
    return parseBoard(store?.getItem(SCORES_KEY) ?? null);
  } catch {
    return emptyBoard();
  }
}

/** False when the browser would not keep it (the scores still show until the page closes). */
export function saveBoard(board: Board, store: ScoreStore | null = browserStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(SCORES_KEY, JSON.stringify(board));
    return true;
  } catch {
    return false;
  }
}

/** "1,240", grouped like the person's locale would not be: always plain and short. */
export const scoreText = (n: number): string =>
  String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** The line under the score when a game ends. rank comes from addScore. */
export function resultLine(score: number, rank: number | null): string {
  if (score <= 0) return 'No points this time. Have another go!';
  if (rank === 1) return 'A new best score!';
  if (rank !== null) return `Number ${rank} on your high scores.`;
  return 'Not in your top 10 this time.';
}
