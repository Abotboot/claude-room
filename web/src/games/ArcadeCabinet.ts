/**
 * The arcade cabinet in the office: drawn on the floor with its score board, listed as an
 * office item, and opening the arcade. The arcade itself (games, overlay) is a separate file
 * fetched the first time the cabinet is opened.
 */
import { Graphics } from 'pixi.js';
import { DESTROY_DEEP } from '../scene/dispose';
import type { Hotspot } from '../scene/hotspots';
import { chunkFailureText, loadChunk } from '../net/lazy';
import type { Arcade } from './arcade/Arcade';
import { boardNumber } from './arcade/pixel-font';
import { bests, loadBoard, type Board } from './arcade/scores';
import { ARCADE_FOOT, ARCADE_RECT, drawBoard, drawCabinet } from './arcade-draw';
import { LIGHT } from './ShopDecor';
import type { GamesDeps } from './types';

export const ARCADE_SPOT: Hotspot = {
  id: 'arcade',
  name: 'Arcade cabinet',
  kind: 'arcade',
  rect: ARCADE_RECT,
};

/** The light is checked this often (cheap: only a tint). */
const SYNC_MS = 5_000;

const boardText = (board: Board): string[] => bests(board).map(boardNumber);

export class ArcadeCabinet {
  private readonly cabinet: Graphics;
  private readonly board: Graphics;
  private readonly timer: number;
  private arcade: Arcade | null = null;
  private loading = false;
  private stopped = false;

  constructor(private readonly d: GamesDeps) {
    this.cabinet = this.make(ARCADE_FOOT);
    drawCabinet(this.cabinet);
    this.board = this.make(ARCADE_FOOT - 0.5);
    drawBoard(this.board, boardText(loadBoard()));
    d.setItem('arcade', ARCADE_SPOT, d.readOnly ? null : () => void this.open());
    this.sync();
    this.timer = window.setInterval(() => this.sync(), SYNC_MS);
  }

  async open(): Promise<void> {
    if (this.stopped || this.d.readOnly) return;
    if (this.arcade) return this.arcade.open();
    if (this.loading) return;
    this.loading = true;
    try {
      const { Arcade } = await loadChunk(() => import('./arcade/Arcade'));
      if (this.stopped) return;
      this.arcade = new Arcade({
        everyone: this.d.everyone,
        monitor: this.d.monitor,
        cue: this.d.cue,
        onScores: (b) => this.showScores(b),
      });
      this.arcade.open();
    } catch (err) {
      this.d.toast(
        chunkFailureText(err, 'open the arcade', 'Could not open the arcade. Try again.'),
      );
    } finally {
      this.loading = false;
    }
  }

  stop(): void {
    this.stopped = true;
    window.clearInterval(this.timer);
    this.arcade?.destroy();
    this.arcade = null;
    this.d.setItem('arcade', null, null);
    this.cabinet.destroy(DESTROY_DEEP);
    this.board.destroy(DESTROY_DEEP);
  }

  private showScores(b: Board): void {
    this.board.clear();
    drawBoard(this.board, boardText(b));
  }

  private sync(): void {
    const tint = LIGHT[this.d.theme() ?? 'day'];
    this.cabinet.tint = tint;
    this.board.tint = tint;
  }

  private make(foot: number): Graphics {
    const g = new Graphics();
    g.roundPixels = true;
    g.eventMode = 'none';
    g.zIndex = foot;
    this.d.actors.addChild(g);
    return g;
  }
}
