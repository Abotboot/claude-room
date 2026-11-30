import { describe, expect, it } from 'vitest';
import {
  collapse,
  COLS,
  emptyGrid,
  fall,
  fallMs,
  findMatches,
  fits,
  land,
  levelFor,
  newMerge,
  ROWS,
  settle,
  shift,
  stepMerge,
  turn,
  type Cell,
  type Grid,
  type MergeState,
} from '../web/src/games/arcade/merge-rules';
import { ROUND_MS } from '../web/src/games/arcade/types';

const zero = () => 0;
const withCells = (cells: readonly [number, number, number][]): Grid =>
  emptyGrid().map((row, r) =>
    row.map((_, c): Cell => cells.find(([rr, cc]) => rr === r && cc === c)?.[2] ?? null),
  );

describe('merge conflict rules', () => {
  it('starts with an empty board and a piece coming in', () => {
    const s = newMerge(zero);
    expect(s.grid).toHaveLength(ROWS);
    expect(s.grid[0]).toHaveLength(COLS);
    expect(s.piece.row).toBeLessThan(0);
    expect(s.score).toBe(0);
    expect(s.over).toBe(false);
  });

  it('speeds up with the level, and calm speed is slower', () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(24)).toBe(3);
    expect(fallMs(3, false)).toBeLessThan(fallMs(1, false));
    expect(fallMs(50, false)).toBe(120);
    expect(fallMs(1, true)).toBeGreaterThan(fallMs(1, false));
  });

  it('keeps the piece inside the walls and off other lines', () => {
    const g = withCells([[ROWS - 1, 0, 1]]);
    expect(fits(g, { col: -1, row: 0, cells: [0, 0, 0] })).toBe(false);
    expect(fits(g, { col: COLS, row: 0, cells: [0, 0, 0] })).toBe(false);
    expect(fits(g, { col: 0, row: ROWS - 3, cells: [0, 0, 0] })).toBe(false);
    expect(fits(g, { col: 0, row: ROWS - 4, cells: [0, 0, 0] })).toBe(true);
    expect(fits(g, { col: 1, row: ROWS - 2, cells: [0, 0, 0] })).toBe(false);
  });

  it('moves, refuses to leave the board, and turns the colours', () => {
    const s: MergeState = { ...newMerge(zero), piece: { col: 0, row: 0, cells: [0, 1, 2] } };
    expect(shift(s, -1).s).toBe(s);
    expect(shift(s, 1).s.piece.col).toBe(1);
    expect(shift(s, 1).sounds).toEqual(['move']);
    expect(turn(s).s.piece.cells).toEqual([2, 0, 1]);
    const over = { ...s, over: true };
    expect(turn(over).s).toBe(over);
    expect(shift(over, 1).s).toBe(over);
  });

  it('finds runs of three in rows, columns and diagonals', () => {
    const row = withCells([
      [11, 0, 2],
      [11, 1, 2],
      [11, 2, 2],
    ]);
    expect(findMatches(row).size).toBe(3);
    const diag = withCells([
      [9, 0, 1],
      [10, 1, 1],
      [11, 2, 1],
    ]);
    expect([...findMatches(diag)].sort()).toEqual(['10,1', '11,2', '9,0']);
    const two = withCells([
      [11, 0, 3],
      [11, 1, 3],
    ]);
    expect(findMatches(two).size).toBe(0);
  });

  it('lets lines fall into gaps and scores chains more', () => {
    const g = withCells([
      [5, 0, 1],
      [11, 0, 2],
    ]);
    const c = collapse(g);
    expect(c[11]?.[0]).toBe(2);
    expect(c[10]?.[0]).toBe(1);
    // A row of three 0s clears, then the 1s above fall into a row of three: a chain.
    const chain = withCells([
      [11, 0, 1],
      [11, 1, 0],
      [11, 2, 0],
      [11, 3, 0],
      [10, 1, 1],
      [10, 2, 1],
    ]);
    const done = settle(chain);
    expect(done.cleared).toBe(6);
    expect(done.points).toBe(3 * 10 + 3 * 20);
  });

  it('lands a piece, resolves it and brings the next one in', () => {
    const base = withCells([
      [11, 0, 2],
      [11, 1, 2],
    ]);
    const s: MergeState = {
      ...newMerge(zero),
      grid: base,
      piece: { col: 2, row: ROWS - 3, cells: [1, 3, 2] },
      next: [3, 3, 1],
    };
    const r = land(s, zero);
    expect(r.s.cleared).toBe(3);
    expect(r.s.score).toBe(30);
    expect(r.s.piece.cells).toEqual([3, 3, 1]);
    expect(r.sounds).toEqual(['score']);
    expect(r.s.grid[11]?.[2]).toBe(3);
  });

  it('ends when the stack reaches the top', () => {
    const full = emptyGrid().map((row, r) =>
      row.map((_, c) => (c === 2 && r > 0 ? (r % 2) + (r % 3 === 0 ? 2 : 0) : null)),
    );
    const s: MergeState = {
      ...newMerge(zero),
      grid: full,
      piece: { col: 2, row: -2, cells: [0, 1, 0] },
    };
    const r = fall(s, zero);
    expect(r.s.over).toBe(true);
    expect(r.sounds).toEqual(['over']);
    expect(fall(r.s, zero).s).toBe(r.s);
  });

  it('falls with time and stops at the three minute bell', () => {
    const s = newMerge(zero);
    const r = stepMerge(s, fallMs(1, false) * 2 + 10, false, zero);
    expect(r.s.piece.row).toBe(s.piece.row + 2);
    expect(r.s.fallAcc).toBe(10);
    const late = stepMerge({ ...s, elapsed: ROUND_MS - 1 }, 5, false, zero);
    expect(late.s.over).toBe(true);
    expect(stepMerge(late.s, 5, false, zero).s).toBe(late.s);
  });
});
