import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import { columnMoves, toColumns, type Column, type Todo } from '../../../src/shared/todos';
import {
  BOARD,
  COLUMNS,
  COLUMN_TITLE,
  COLUMN_W,
  boardNotes,
  columnX,
  headerY,
  stepToward,
  type BoardNote,
} from './board';
import type { Point } from './layout';
import { C } from './palette';

const FONT = "'Pixelify Sans', monospace";
/** Card slide speed when it changes column. */
const SLIDE_PX_PER_MS = 0.12;
const FLASH_MS = 700;

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const label = (text: string, size: number): Text =>
  new Text({ text, resolution: 4, style: { fontFamily: FONT, fontSize: size, fill: C.inkSoft } });

/**
 * Small kanban drawn over the painted whiteboard: one sticky note per todo, in
 * To do / Doing / Done columns. Hidden while nobody has a todo list.
 */
export class Whiteboard extends Container {
  private readonly surface = new Graphics();
  private readonly cards = new Graphics();
  private readonly overflow: Record<Column, Text>;
  private ownerId: string | null = null;
  private todos: readonly Todo[] = [];
  private notes: BoardNote[] = [];
  private pos = new Map<string, Point>();
  private flash = new Map<string, number>();
  private t = 0;
  /** The cards are drawn where they belong and nothing flashes: no redraw needed. */
  private settled = false;
  private readonly calm = reducedMotion();

  /** Called with the board owner's id when someone clicks the board. */
  onOpen: (ownerId: string) => void = () => {};

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new Rectangle(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
    this.on('pointertap', () => {
      if (this.ownerId) this.onOpen(this.ownerId);
    });
    this.drawSurface();
    this.addChild(this.surface, this.cards);
    COLUMNS.forEach((col, i) => {
      const title = label(COLUMN_TITLE[col], 7);
      title.anchor.set(0.5, 0);
      title.position.set(columnX(i) + COLUMN_W / 2, headerY);
      this.addChild(title);
    });
    const more = (i: number) => {
      const text = label('', 7);
      text.anchor.set(1, 1);
      text.position.set(columnX(i) + COLUMN_W - 2, BOARD.y + BOARD.h - 1);
      this.addChild(text);
      return text;
    };
    this.overflow = { todo: more(0), doing: more(1), done: more(2) };
  }

  /** Whose list is up on the wall, or null when the board is hidden. */
  get owner(): string | null {
    return this.visible ? this.ownerId : null;
  }

  /** Show this agent's list (or hide the board when there is none). */
  show(ownerId: string | null, todos: readonly Todo[]): void {
    const sameOwner = ownerId === this.ownerId;
    if (sameOwner && todos === this.todos) return;
    const moved = sameOwner ? columnMoves(this.todos, todos) : [];
    this.ownerId = ownerId;
    this.todos = todos;
    this.visible = ownerId !== null && todos.length > 0;
    const { notes, hidden } = boardNotes(toColumns(todos));
    this.notes = notes;
    this.settled = false;
    const animate = sameOwner && !this.calm;
    this.pos = new Map(
      notes.map((n) => [n.id, (animate && this.pos.get(n.id)) || { x: n.x, y: n.y }]),
    );
    this.flash = new Map([
      ...[...this.flash].filter(([id]) => this.pos.has(id)),
      ...moved.map((id): [string, number] => [id, this.t + FLASH_MS]),
    ]);
    for (const col of COLUMNS) this.overflow[col].text = hidden[col] > 0 ? `+${hidden[col]}` : '';
  }

  /** A card sliding to its new column or flashing. */
  get moving(): boolean {
    return this.visible && !this.settled;
  }

  update(dtMs: number): void {
    this.t += dtMs;
    if (!this.visible || this.settled) return;
    const g = this.cards.clear();
    let busy = false;
    for (const n of this.notes) {
      const from = this.pos.get(n.id) ?? n;
      const at = stepToward(from, n, SLIDE_PX_PER_MS * dtMs);
      if (at !== from) this.pos.set(n.id, at);
      if (at.x !== n.x || at.y !== n.y) busy = true;
      const x = Math.round(at.x);
      const y = Math.round(at.y);
      g.rect(x + 1, y + 1, n.w, n.h).fill({ color: C.ink, alpha: 0.35 });
      g.rect(x, y, n.w, n.h).fill(C.notes[n.column]);
      g.rect(x, y, n.w, 2).fill({ color: C.ink, alpha: 0.18 });
      if ((this.flash.get(n.id) ?? 0) > this.t) {
        busy = true;
        g.rect(x - 1, y - 1, n.w + 2, n.h + 2).stroke({ width: 1, color: C.cream });
      }
    }
    this.settled = !busy;
  }

  private drawSurface(): void {
    const g = this.surface;
    g.rect(BOARD.x, BOARD.y, BOARD.w, BOARD.h).fill(C.board);
    for (let i = 1; i < COLUMNS.length; i++) {
      const x = columnX(i) - 1;
      for (let y = BOARD.y + 3; y < BOARD.y + BOARD.h - 3; y += 4) g.rect(x, y, 1, 2);
    }
    g.fill(C.boardLine);
    g.rect(BOARD.x + 3, headerY + 9, BOARD.w - 6, 1).fill(C.boardLine);
  }
}
