import type { Column, Columns } from '../../../src/shared/todos';
import type { Point, Rect } from './layout';

/** Writable area of the painted whiteboard on the back wall (world px). */
export const BOARD: Rect = { x: 250, y: 22, w: 148, h: 80 };
export const COLUMNS: readonly Column[] = ['todo', 'doing', 'done'];
export const COLUMN_TITLE: Readonly<Record<Column, string>> = {
  todo: 'TO DO',
  doing: 'DOING',
  done: 'DONE',
};

const PAD = 3;
const HEADER_H = 12;
const NOTE_W = 13;
const NOTE_H = 9;
const GAP = 2;
const PER_ROW = 3;
const ROWS = Math.floor((BOARD.h - PAD - HEADER_H + GAP) / (NOTE_H + GAP));
export const NOTES_PER_COLUMN = PER_ROW * ROWS;
export const COLUMN_W = Math.floor((BOARD.w - PAD * 2) / COLUMNS.length);

export interface BoardNote extends Rect {
  readonly id: string;
  readonly column: Column;
}

export const columnX = (i: number): number => BOARD.x + PAD + i * COLUMN_W;
export const headerY = BOARD.y + PAD;

/** Sticky-note rectangles for every card that fits, plus how many did not fit per column. */
export function boardNotes(cols: Columns): {
  notes: BoardNote[];
  hidden: Record<Column, number>;
} {
  const inset = Math.floor((COLUMN_W - (PER_ROW * NOTE_W + (PER_ROW - 1) * GAP)) / 2);
  const notes = COLUMNS.flatMap((column, ci) =>
    cols[column].slice(0, NOTES_PER_COLUMN).map((t, i) => ({
      id: t.id,
      column,
      x: columnX(ci) + inset + (i % PER_ROW) * (NOTE_W + GAP),
      y: headerY + HEADER_H + Math.floor(i / PER_ROW) * (NOTE_H + GAP),
      w: NOTE_W,
      h: NOTE_H,
    })),
  );
  const over = (c: Column) => Math.max(0, cols[c].length - NOTES_PER_COLUMN);
  return { notes, hidden: { todo: over('todo'), doing: over('doing'), done: over('done') } };
}

/** One animation step from `from` toward `to`, at most `max` px; returns `from` when there. */
export function stepToward(from: Point, to: Point, max: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return from;
  if (dist <= max) return { x: to.x, y: to.y };
  return { x: from.x + (dx / dist) * max, y: from.y + (dy / dist) * max };
}
