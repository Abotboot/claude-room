/**
 * Merge Conflict, the rules: a stack of three coloured code lines falls into a 6×12 board.
 * Move it, turn it (the colours cycle) and drop it. Three or more lines of one colour in a row,
 * a column or a diagonal resolve and vanish; what is above falls, and chains score more. It
 * speeds up as you resolve lines, and ends when the stack reaches the top. Pure.
 */
import { ROUND_MS, speedOf, type Rand, type Sound, type Step } from './types';

export const COLS = 6;
export const ROWS = 12;
export const COLOURS = 4;
/** A piece is three lines tall. */
export const PIECE = 3;

export type Cell = number | null;
export type Grid = readonly (readonly Cell[])[];
export type Trio = readonly [number, number, number];

export interface Piece {
  readonly col: number;
  /** Row of the top line; negative while it is still coming in from above. */
  readonly row: number;
  readonly cells: Trio;
}

export interface MergeState {
  readonly grid: Grid;
  readonly piece: Piece;
  readonly next: Trio;
  readonly score: number;
  readonly cleared: number;
  readonly elapsed: number;
  /** Time since the piece last moved down. */
  readonly fallAcc: number;
  readonly over: boolean;
}

const SPAWN_COL = 2;
const SPAWN_ROW = -PIECE + 1;
const POINTS_PER_LINE = 10;

const colour = (rand: Rand): number => Math.min(COLOURS - 1, Math.floor(rand() * COLOURS));
const trio = (rand: Rand): Trio => [colour(rand), colour(rand), colour(rand)];

export const emptyGrid = (): Grid =>
  Array.from({ length: ROWS }, () => Array.from({ length: COLS }, (): Cell => null));

export function newMerge(rand: Rand): MergeState {
  return {
    grid: emptyGrid(),
    piece: { col: SPAWN_COL, row: SPAWN_ROW, cells: trio(rand) },
    next: trio(rand),
    score: 0,
    cleared: 0,
    elapsed: 0,
    fallAcc: 0,
    over: false,
  };
}

/** Level 1 at the start, one more for every 12 lines resolved. */
export const levelFor = (cleared: number): number => 1 + Math.floor(cleared / 12);

/** How long a piece waits before it moves down a row. */
export function fallMs(level: number, calm: boolean): number {
  const base = Math.max(120, 700 - (level - 1) * 60);
  return Math.round(base / speedOf(calm));
}

/** The piece fits: inside the walls and floor, on empty cells (rows above the top are free). */
export function fits(grid: Grid, p: Piece): boolean {
  if (p.col < 0 || p.col >= COLS) return false;
  for (let i = 0; i < PIECE; i++) {
    const r = p.row + i;
    if (r >= ROWS) return false;
    if (r >= 0 && grid[r]?.[p.col] !== null) return false;
  }
  return true;
}

export function shift(s: MergeState, dir: -1 | 1): Step<MergeState> {
  const piece = { ...s.piece, col: s.piece.col + dir };
  if (s.over || !fits(s.grid, piece)) return { s, sounds: [] };
  return { s: { ...s, piece }, sounds: ['move'] };
}

/** The colours cycle down by one: the bottom line goes to the top. */
export function turn(s: MergeState): Step<MergeState> {
  if (s.over) return { s, sounds: [] };
  const [a, b, c] = s.piece.cells;
  return { s: { ...s, piece: { ...s.piece, cells: [c, a, b] } }, sounds: ['move'] };
}

const key = (r: number, c: number): string => `${r},${c}`;
const DIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/** Every cell in a run of three or more of one colour (rows, columns and both diagonals). */
export function findMatches(grid: Grid): Set<string> {
  const out = new Set<string>();
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const v = grid[r]?.[c];
      if (v === null || v === undefined) continue;
      for (const [dr, dc] of DIRS) {
        let n = 1;
        while (grid[r + dr * n]?.[c + dc * n] === v) n++;
        if (n >= 3) for (let i = 0; i < n; i++) out.add(key(r + dr * i, c + dc * i));
      }
    }
  return out;
}

/** Lines fall straight down to fill the gaps. */
export function collapse(grid: Grid): Grid {
  const cols = Array.from({ length: COLS }, (_, c) =>
    grid.map((row) => row[c] ?? null).filter((v): v is number => v !== null),
  );
  return Array.from({ length: ROWS }, (_, r) =>
    cols.map((col) => col[col.length - (ROWS - r)] ?? null),
  );
}

/** Resolve matches until none are left: each round of a chain scores more. */
export function settle(grid: Grid): { grid: Grid; cleared: number; points: number } {
  let g = grid;
  let cleared = 0;
  let points = 0;
  for (let chain = 1; ; chain++) {
    const hits = findMatches(g);
    if (hits.size === 0) return { grid: g, cleared, points };
    cleared += hits.size;
    points += hits.size * POINTS_PER_LINE * chain;
    g = collapse(g.map((row, r) => row.map((v, c) => (hits.has(key(r, c)) ? null : v))));
  }
}

/** The piece stops: it joins the board, matches resolve, and the next one comes in. */
export function land(s: MergeState, rand: Rand): Step<MergeState> {
  const { col, row, cells } = s.piece;
  if (row < 0) return { s: { ...s, over: true }, sounds: ['over'] };
  const placed = s.grid.map((line, r) =>
    line.map((v, c) => (c === col && r >= row && r < row + PIECE ? (cells[r - row] ?? v) : v)),
  );
  const done = settle(placed);
  const piece: Piece = { col: SPAWN_COL, row: SPAWN_ROW, cells: s.next };
  const over = !fits(done.grid, piece);
  const next: MergeState = {
    ...s,
    grid: done.grid,
    piece,
    next: trio(rand),
    score: s.score + done.points,
    cleared: s.cleared + done.cleared,
    fallAcc: 0,
    over,
  };
  const sounds: Sound[] = over ? ['over'] : done.cleared > 0 ? ['score'] : [];
  return { s: next, sounds };
}

/** One row down now, or land when it cannot go further. */
export function fall(s: MergeState, rand: Rand): Step<MergeState> {
  if (s.over) return { s, sounds: [] };
  const piece = { ...s.piece, row: s.piece.row + 1 };
  if (fits(s.grid, piece)) return { s: { ...s, piece, fallAcc: 0 }, sounds: [] };
  return land(s, rand);
}

/** Time passes: the piece falls at the level's pace; the round ends after three minutes. */
export function stepMerge(s: MergeState, dt: number, calm: boolean, rand: Rand): Step<MergeState> {
  if (s.over) return { s, sounds: [] };
  const elapsed = s.elapsed + dt;
  if (elapsed >= ROUND_MS) return { s: { ...s, elapsed, over: true }, sounds: ['over'] };
  let cur: MergeState = { ...s, elapsed, fallAcc: s.fallAcc + dt };
  const sounds: Sound[] = [];
  const wait = fallMs(levelFor(cur.cleared), calm);
  while (!cur.over && cur.fallAcc >= wait) {
    const acc = cur.fallAcc - wait;
    const step = fall(cur, rand);
    cur = { ...step.s, fallAcc: acc };
    sounds.push(...step.sounds);
  }
  return { s: cur, sounds };
}
