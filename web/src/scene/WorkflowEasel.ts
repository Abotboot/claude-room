import { Container, Graphics, Text } from 'pixi.js';
import type { WorkflowBoard } from '../../../src/shared/workflows';
import { C } from './palette';
import { barParts, EASEL, easelCount, type BarPart } from './workflow-spot';

const FONT = "'Pixelify Sans', monospace";
const WOOD = 0x8a5a3a;
const WOOD_DARK = 0x5e3b25;
const PAPER_X = 4;
const PAPER_Y = 6;
const PAPER_W = EASEL.w - 8;
const PAPER_H = 44;
const BAR_X = PAPER_X + 4;
const BAR_Y = PAPER_Y + PAPER_H - 10;
const BAR_W = PAPER_W - 8;

const PART_COLOR: Readonly<Record<BarPart['kind'], number>> = {
  done: C.ok,
  failed: C.error,
  running: C.warn,
};

/** Legs, the clip at the top and the paper: drawn once. */
function drawStand(g: Graphics): void {
  const legTop = PAPER_Y + PAPER_H - 4;
  g.rect(8, EASEL.h - 3, EASEL.w - 12, 4).fill({ color: C.ink, alpha: 0.3 }); // shadow
  g.rect(8, legTop, 4, EASEL.h - legTop).fill(WOOD_DARK);
  g.rect(EASEL.w - 12, legTop, 4, EASEL.h - legTop).fill(WOOD_DARK);
  g.rect(EASEL.w / 2 - 2, legTop, 4, EASEL.h - legTop - 6).fill(WOOD);
  g.rect(PAPER_X - 2, PAPER_Y - 2, PAPER_W + 4, PAPER_H + 4).fill(C.ink);
  g.rect(PAPER_X, PAPER_Y, PAPER_W, PAPER_H).fill(C.cream);
  g.rect(PAPER_X - 3, PAPER_Y - 5, PAPER_W + 6, 5).fill(WOOD);
  g.rect(PAPER_X - 3, PAPER_Y - 5, PAPER_W + 6, 1).fill(0xb98457);
}

/**
 * The workflow board in the room: a flip chart with a progress bar for the run on show (done
 * green, failed red, running amber) and how many helpers have finished. Drawing only: clicks go
 * through the item hotspots. No animation, so it is the same with reduced motion.
 */
export class WorkflowEasel extends Container {
  private readonly bar = new Graphics();
  private readonly countText: Text;
  private readonly title: Text;
  private shownKey = '';

  constructor() {
    super();
    const stand = new Graphics();
    drawStand(stand);
    const text = (size: number, fill: number) =>
      new Text({ text: '', resolution: 4, style: { fontFamily: FONT, fontSize: size, fill } });
    this.title = text(8, C.inkSoft);
    this.title.text = 'HELPERS';
    this.title.anchor.set(0.5, 0);
    this.title.position.set(PAPER_X + PAPER_W / 2, PAPER_Y + 2);
    this.countText = text(12, C.ink);
    this.countText.anchor.set(0.5, 0);
    this.countText.position.set(PAPER_X + PAPER_W / 2, PAPER_Y + 12);
    this.addChild(stand, this.bar, this.title, this.countText);
    this.position.set(EASEL.x, EASEL.y);
    this.eventMode = 'none';
    this.visible = false;
  }

  /** The run to show (the first board), or null to take the chart away. */
  show(board: WorkflowBoard | null): void {
    const key = board
      ? `${board.id}:${board.done}:${board.failed}:${board.running}:${board.total}`
      : '';
    if (key === this.shownKey) return;
    this.shownKey = key;
    this.visible = board !== null;
    if (!board) return;
    this.countText.text = easelCount(board);
    const g = this.bar.clear();
    g.rect(BAR_X - 1, BAR_Y - 1, BAR_W + 2, 7).fill(C.ink);
    g.rect(BAR_X, BAR_Y, BAR_W, 5).fill(C.boardLine);
    for (const p of barParts(board, BAR_W))
      g.rect(BAR_X + p.x, BAR_Y, p.w, 5).fill(PART_COLOR[p.kind]);
  }

  /** For the end-to-end tests: what the chart shows (null when it is away). */
  get snapshot(): string | null {
    return this.visible ? this.countText.text : null;
  }
}
