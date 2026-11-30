/**
 * The arcade: a full-screen overlay opened from the cabinet in the office, with three short
 * games, local high scores and a calm speed. It pauses itself (and says who) when an agent
 * needs you, and while the tab is hidden. Loaded on demand, the first time the cabinet opens.
 */
import './arcade.css';
import type { Cue } from '../../audio/cues';
import type { RoomState } from '../../../../src/shared/state';
import { prefersReducedMotion } from '../../ui/motion';
import { button, el, gameList, panel, trapTab } from './arcade-dom';
import { DashGame } from './DashGame';
import { pressesButton, type PlayableGame } from './game';
import { GameView } from './GameView';
import { MergeGame } from './MergeGame';
import { bannerText, newestWaiting, newWaits, waitingAgents, type Waiting } from './needs-you';
import { addScore, loadBoard, resultLine, saveBoard, scoreText, type Board } from './scores';
import { SquashGame } from './SquashGame';
import { GAME_NAMES, type GameId, type Sound } from './types';

const CALM_KEY = 'claude-room.arcade-calm';
/** How often the office is checked for an agent waiting on you, while the arcade is open. */
const WATCH_MS = 1000;
const CUES: Readonly<Record<Sound, Cue>> = {
  move: 'type',
  score: 'ding',
  hit: 'buzz',
  over: 'buzz',
};
const MAKERS: Readonly<Record<GameId, (calm: boolean) => PlayableGame>> = {
  merge: (calm) => new MergeGame(calm),
  dash: (calm) => new DashGame(calm),
  squash: (calm) => new SquashGame(calm),
};

export interface ArcadeDeps {
  /** Everyone in the office, as it may be shown (hidden names applied). */
  readonly everyone: () => RoomState | null;
  /** Opens an agent's monitor. */
  readonly monitor: (agentId: string) => void;
  /** A sound, when the office's sound is on. */
  readonly cue: (cue: Cue) => void;
  /** The high scores changed: the board in the office shows the new bests. */
  readonly onScores: (board: Board) => void;
}

function loadCalm(): boolean {
  try {
    const v = localStorage.getItem(CALM_KEY);
    return v === null ? prefersReducedMotion() : v === '1';
  } catch {
    return prefersReducedMotion();
  }
}

function saveCalm(on: boolean): void {
  try {
    localStorage.setItem(CALM_KEY, on ? '1' : '0');
  } catch {
    // Not kept (private window): it still applies until the page closes.
  }
}

export class Arcade {
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly bannerLine: HTMLElement;
  private readonly bannerGo: HTMLButtonElement;
  private board: Board = loadBoard();
  private calm = loadCalm();
  private view: GameView | null = null;
  private game: GameId | null = null;
  private layer: HTMLElement | null = null;
  private watch = 0;
  private readonly seen = new Set<string>();
  private waiting: Waiting | null = null;
  private dismissed: string | null = null;
  private back: HTMLElement | null = null;
  private readonly onHidden = () => {
    if (document.hidden) this.pause();
  };

  constructor(private readonly d: ArcadeDeps) {
    this.root = el('div', 'arcade');
    this.root.id = 'arcade';
    this.root.hidden = true;
    this.root.tabIndex = -1;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'arcade-title');
    this.bannerLine = el('span', 'arcade-banner-text');
    this.bannerGo = button('Go there', 'arcade-banner-go', () => this.goToWaiting());
    this.banner = el('div', 'arcade-banner');
    this.banner.setAttribute('role', 'status');
    this.banner.hidden = true;
    this.banner.append(
      this.bannerLine,
      this.bannerGo,
      button('Not now', 'arcade-banner-later', () => this.dismissBanner()),
    );
    const title = el('h2', '', 'Arcade');
    title.id = 'arcade-title';
    const top = el('header', 'arcade-top');
    top.append(
      title,
      button('Close', 'arcade-close', () => this.close()),
    );
    this.body = el('div', 'arcade-body');
    this.root.append(this.banner, top, this.body);
    this.root.addEventListener('keydown', (e) => this.onKey(e, true));
    this.root.addEventListener('keyup', (e) => this.onKey(e, false));
    document.addEventListener('visibilitychange', this.onHidden);
    document.body.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    if (this.isOpen) return;
    const active = document.activeElement;
    this.back = active instanceof HTMLElement ? active : null;
    this.root.hidden = false;
    this.showMenu();
    this.checkWaiting();
    this.watch = window.setInterval(() => this.checkWaiting(), WATCH_MS);
  }

  close(): void {
    if (!this.isOpen) return;
    this.endGame();
    window.clearInterval(this.watch);
    this.root.hidden = true;
    this.back?.focus();
  }

  destroy(): void {
    this.close();
    document.removeEventListener('visibilitychange', this.onHidden);
    this.root.remove();
  }

  private showMenu(): void {
    this.endGame();
    const menu = gameList(this.board, {
      play: (id) => this.start(id),
      calm: this.calm,
      toggleCalm: () => this.toggleCalm(),
    });
    this.body.replaceChildren(menu);
    menu.querySelector<HTMLElement>('.arcade-play-button')?.focus();
  }

  private toggleCalm(): void {
    this.calm = !this.calm;
    saveCalm(this.calm);
    this.showMenu();
    document.getElementById('arcade-calm')?.focus();
  }

  private start(id: GameId): void {
    this.endGame();
    this.game = id;
    const view = new GameView(MAKERS[id](this.calm), {
      sound: (s) => this.d.cue(CUES[s]),
      onOver: (score) => this.gameOver(score),
    });
    this.view = view;
    const bar = el('div', 'arcade-bar');
    bar.append(
      el('h3', '', GAME_NAMES[id]),
      button('Pause', 'arcade-pause', () => (view.paused ? this.resume() : this.pause())),
      button('Quit', 'arcade-quit', () => this.showMenu()),
    );
    this.body.replaceChildren(bar, view.root);
    this.root.focus();
    view.resume();
  }

  private endGame(): void {
    this.view?.stop();
    this.view = null;
    this.layer = null;
  }

  private showLayer(p: HTMLElement): void {
    this.layer?.remove();
    this.layer = p;
    this.view?.root.append(p);
    p.querySelector<HTMLElement>('button')?.focus();
  }

  private pause(): void {
    const v = this.view;
    if (!v || v.over || v.paused) return;
    v.pause();
    this.showLayer(
      panel(
        'Paused',
        ['Press Esc or P to play on.'],
        [
          { label: 'Resume', run: () => this.resume() },
          { label: 'Quit to games', run: () => this.showMenu() },
        ],
      ),
    );
  }

  private resume(): void {
    const v = this.view;
    if (!v || v.over) return;
    this.layer?.remove();
    this.layer = null;
    this.root.focus();
    v.resume();
  }

  private gameOver(score: number): void {
    const id = this.game;
    if (!id) return;
    const added = addScore(this.board, id, { score, at: Date.now() });
    if (added.rank !== null) {
      this.board = added.board;
      saveBoard(this.board);
      this.d.onScores(this.board);
      this.d.cue('cheer');
    }
    const line = resultLine(score, added.rank);
    // Nothing left to pause: only Quit stays in the bar.
    this.body.querySelector<HTMLElement>('.arcade-pause')?.setAttribute('hidden', '');
    this.showLayer(
      panel(
        'Game over',
        [`Score: ${scoreText(score)}`, line],
        [
          { label: 'Play again', run: () => this.start(id) },
          { label: 'Back to games', run: () => this.showMenu() },
        ],
      ),
    );
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    // The arcade owns the keyboard while it is open: no office shortcut fires underneath.
    e.stopPropagation();
    if (pressesButton(e.key, e.target instanceof HTMLButtonElement)) return;
    if (!down) {
      this.view?.key(e, false);
      return;
    }
    if (e.key === 'Tab') return trapTab(this.root, e);
    const v = this.view;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!v) this.close();
      else if (v.over) this.showMenu();
      else if (v.paused) this.resume();
      else this.pause();
      return;
    }
    if ((e.key === 'p' || e.key === 'P') && v && !v.over) {
      e.preventDefault();
      if (v.paused) this.resume();
      else this.pause();
      return;
    }
    if (v && !v.paused && v.key(e, true)) e.preventDefault();
  }

  private checkWaiting(): void {
    const all = waitingAgents(this.d.everyone());
    const fresh = newWaits(all, this.seen);
    if (fresh.length > 0) {
      // Every new question pauses the game, even with someone already waiting.
      fresh.forEach((w) => this.seen.add(w.key));
      this.dismissed = null;
      this.pause();
    }
    const w = newestWaiting(all);
    this.waiting = w;
    const show = w !== null && this.dismissed !== w.key;
    this.banner.hidden = !show;
    if (!w || !show) return;
    this.bannerLine.textContent = bannerText(w, all.length - 1);
    this.bannerGo.textContent = `Go to ${w.name}`;
  }

  private dismissBanner(): void {
    this.dismissed = this.waiting?.key ?? null;
    this.banner.hidden = true;
    (this.layer?.querySelector<HTMLElement>('button') ?? this.root).focus();
  }

  private goToWaiting(): void {
    const w = this.waiting;
    if (!w) return;
    this.close();
    this.d.monitor(w.id);
  }
}
