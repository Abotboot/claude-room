/**
 * The daily puzzle: a sticky note on the wall until today's puzzle is answered, and its card.
 * The office keeps the day's one answer (so every tab agrees) and pays for a right one; the
 * streak lives in this browser. The demo plays along locally and pays nothing.
 */
import { Graphics } from 'pixi.js';
import type { CoinView } from '../../../../src/shared/coin-shop';
import { localDayNumber } from '../../../../src/shared/levels';
import type { PuzzleView } from '../../../../src/shared/puzzle-view';
import { chunkFailureText, loadChunk } from '../../net/lazy';
import { DESTROY_DEEP } from '../../scene/dispose';
import type { Hotspot } from '../../scene/hotspots';
import { card } from '../../ui/item-card';
import { ItemCard } from '../../ui/ItemCard';
import { LIGHT } from '../ShopDecor';
import type { GamesDeps } from '../types';
import { fetchPuzzle, postPuzzle } from './puzzle-api';
import type * as Book from './puzzle-book';
import { NOTE_NAME, PUZZLE_ERRORS, puzzleCard, PUZZLE_TITLE } from './puzzle-card';
import { drawNote, NOTE_FOOT, NOTE_RECT } from './puzzle-draw';
import {
  currentStreak,
  emptyStreak,
  loadStreak,
  recordAnswer,
  saveStreak,
  type Streak,
} from './streak';

export const PUZZLE_SPOT: Hotspot = {
  id: 'puzzle',
  name: NOTE_NAME,
  kind: 'puzzle',
  rect: NOTE_RECT,
};

/** The office is asked again this often: a new day, or an answer from another tab. */
export const PUZZLE_POLL_MS = 60_000;
/** The light is checked this often (cheap: only a tint). */
const SYNC_MS = 5_000;

export interface PuzzleDeps extends GamesDeps {
  /** New coins after a right answer (the shop's badge). */
  readonly onCoins: (view: CoinView) => void;
}

const today = (): PuzzleView => ({
  day: localDayNumber(Date.now()),
  choice: null,
  correct: null,
});

export class DailyPuzzle {
  private readonly card: ItemCard;
  private readonly host: HTMLElement;
  private readonly timers: number[] = [];
  private note: Graphics | null = null;
  private view: PuzzleView = today();
  private coins: number | null = null;
  private streak: Streak;
  private isOpen = false;
  private busy = false;
  private stopped = false;
  private book: typeof Book | null = null;
  private booking: Promise<void> | null = null;

  constructor(private readonly d: PuzzleDeps) {
    this.streak = d.demo ? emptyStreak() : loadStreak();
    this.host = document.createElement('div');
    this.host.className = 'games-host puzzle-host';
    d.stage.append(this.host);
    this.card = new ItemCard(this.host, {
      onAction: (a) => void this.pick(a),
      onChoice: () => {},
      onClose: () => this.close(),
      picture: () => null,
    });
    this.showNote();
    this.timers.push(window.setInterval(() => this.sync(), SYNC_MS));
    this.timers.push(window.setInterval(() => void this.refresh(), PUZZLE_POLL_MS));
    void this.refresh();
  }

  open(): void {
    if (this.stopped) return;
    this.isOpen = true;
    this.render();
    void this.loadBook().then(() => this.render());
    void this.refresh();
  }

  /** The puzzles come in their own file, the first time the card opens. */
  private loadBook(): Promise<void> {
    this.booking ??= loadChunk(() => import('./puzzle-book'))
      .then((book) => {
        this.book = book;
      })
      .catch((err: unknown) => {
        this.booking = null;
        if (!this.isOpen || this.stopped) return;
        this.close();
        const fallback = 'Could not open the puzzle. Try again.';
        this.d.toast(chunkFailureText(err, 'open the puzzle', fallback));
      });
    return this.booking;
  }

  close(): void {
    this.isOpen = false;
    this.card.hide();
  }

  stop(): void {
    this.stopped = true;
    for (const t of this.timers) window.clearInterval(t);
    this.timers.length = 0;
    this.close();
    this.hideNote();
    this.card.destroy();
    this.host.remove();
  }

  private async refresh(): Promise<void> {
    const next = this.d.demo ? this.demoView() : await fetchPuzzle();
    if (this.stopped || !next) return;
    this.apply(next);
  }

  /** The demo keeps its answer in memory, until the day changes. */
  private demoView(): PuzzleView {
    const fresh = today();
    return fresh.day === this.view.day ? this.view : fresh;
  }

  private apply(next: PuzzleView): void {
    if (next.day !== this.view.day) this.coins = null;
    this.view = next;
    if (!this.d.demo && next.choice !== null && next.correct !== null) {
      const streak = recordAnswer(this.streak, next.day, next.correct);
      if (streak !== this.streak) saveStreak(streak);
      this.streak = streak;
    }
    this.showNote();
    this.render();
  }

  private render(): void {
    if (!this.isOpen) return;
    const { day, choice } = this.view;
    if (!this.book) return this.card.show(card(PUZZLE_TITLE, { lead: 'Getting the puzzle…' }));
    this.card.show(
      puzzleCard({
        puzzle: this.book.puzzleForDay(day),
        choice,
        coins: this.coins,
        demo: this.d.demo,
        streak: this.d.demo
          ? null
          : { count: currentStreak(this.streak, day), best: this.streak.best },
      }),
    );
  }

  private async pick(action: string): Promise<void> {
    const [verb, arg = ''] = action.split(':', 2) as [string, string?];
    const choice = Number(arg);
    if (verb !== 'pick' || !Number.isInteger(choice) || this.busy) return;
    if (this.view.choice !== null) return;
    if (this.d.demo) {
      if (!this.book) return;
      const correct = choice === this.book.puzzleForDay(this.view.day).answer;
      return this.apply({ ...this.view, choice, correct });
    }
    this.busy = true;
    const answer = await postPuzzle(this.view.day, choice).finally(() => {
      this.busy = false;
    });
    if (this.stopped) return;
    if (answer.error) this.d.toast(PUZZLE_ERRORS[answer.error] ?? PUZZLE_ERRORS.offline ?? '');
    if (answer.coins !== null) this.coins = answer.coins;
    if (answer.view) this.d.onCoins(answer.view);
    if (answer.coins) this.d.cue('cheer');
    if (answer.puzzle) this.apply(answer.puzzle);
  }

  /** The note hangs on the wall until today's puzzle is answered. */
  private showNote(): void {
    const wanted = !this.stopped && this.view.choice === null;
    if (wanted && !this.note) {
      const g = new Graphics();
      g.roundPixels = true;
      g.eventMode = 'none';
      g.zIndex = NOTE_FOOT;
      drawNote(g);
      this.d.actors.addChild(g);
      this.note = g;
      this.d.setItem('puzzle', PUZZLE_SPOT, () => this.open());
      this.sync();
    }
    if (!wanted && this.note) this.hideNote();
  }

  private hideNote(): void {
    this.note?.destroy(DESTROY_DEEP);
    this.note = null;
    this.d.setItem('puzzle', null, null);
  }

  private sync(): void {
    if (this.note) this.note.tint = LIGHT[this.d.theme() ?? 'day'];
  }
}
