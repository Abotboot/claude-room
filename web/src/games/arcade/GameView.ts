/**
 * One game on screen: the canvas, the line above it, the touch buttons below and the frame
 * loop. Paused, the loop stops completely (no timer runs); stop() removes it all.
 */
import { controlFor, type PlayableGame } from './game';
import type { Sound } from './types';

/** A frame never steps further than this (a slow frame, or a tab coming back). */
const MAX_STEP_MS = 50;

export interface GameViewHooks {
  readonly sound: (s: Sound) => void;
  /** The game ended by itself (crash, last wave or the bell). */
  readonly onOver: (score: number) => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

export class GameView {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly hudEl: HTMLElement;
  private frame = 0;
  private last = 0;
  private running = false;
  private done = false;

  constructor(
    private readonly game: PlayableGame,
    private readonly hooks: GameViewHooks,
  ) {
    this.root = el('div', 'arcade-play');
    this.hudEl = el('p', 'arcade-hud');
    this.canvas = el('canvas', 'arcade-screen');
    this.canvas.width = game.width;
    this.canvas.height = game.height;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', `${game.help}`);
    this.canvas.addEventListener('pointerdown', (e) => this.onPointer(e));
    this.ctx = this.canvas.getContext('2d');
    const help = el('p', 'arcade-help');
    help.textContent = game.help;
    this.root.append(this.hudEl, this.canvas, help, this.makeButtons());
    this.paint();
  }

  get paused(): boolean {
    return !this.running;
  }

  get over(): boolean {
    return this.done;
  }

  resume(): void {
    if (this.running || this.done) return;
    this.running = true;
    this.last = 0;
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  pause(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  stop(): void {
    this.pause();
    this.done = true;
    this.root.remove();
  }

  /** A key went down or up; true when the game used it. */
  key(e: KeyboardEvent, down: boolean): boolean {
    const c = controlFor(e.key);
    if (!c) return false;
    // Releases always count (a key let go while paused); a held Space does not repeat.
    if ((this.running || !down) && !(down && e.repeat && c === 'action'))
      this.play(this.game.control(c, down));
    return true;
  }

  private play(sounds: readonly Sound[]): void {
    for (const s of sounds) this.hooks.sound(s);
    this.paint();
  }

  private tick(t: number): void {
    if (!this.running) return;
    const dt = this.last === 0 ? 0 : Math.min(MAX_STEP_MS, t - this.last);
    this.last = t;
    this.play(this.game.step(dt));
    if (this.game.over) {
      this.pause();
      this.done = true;
      this.hooks.onOver(this.game.score);
      return;
    }
    this.frame = requestAnimationFrame((n) => this.tick(n));
  }

  private paint(): void {
    if (this.ctx) this.game.draw(this.ctx);
    this.hudEl.textContent = this.game.hud();
  }

  private onPointer(e: PointerEvent): void {
    if (!this.running) return;
    e.preventDefault();
    const r = this.canvas.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const x = ((e.clientX - r.left) / r.width) * this.game.width;
    const y = ((e.clientY - r.top) / r.height) * this.game.height;
    this.play(this.game.pointer(x, y));
  }

  private makeButtons(): HTMLElement {
    const row = el('div', 'arcade-pad');
    for (const b of this.game.buttons) {
      const button = el('button', 'arcade-pad-button');
      button.type = 'button';
      // Keys do the same; the buttons are for touch and mouse, so they stay out of Tab.
      button.tabIndex = -1;
      button.textContent = b.label;
      const press = (down: boolean) => (e: Event) => {
        e.preventDefault();
        if (this.running) this.play(this.game.control(b.control, down));
      };
      button.addEventListener('pointerdown', press(true));
      if (b.hold) {
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel'])
          button.addEventListener(ev, press(false));
      }
      row.append(button);
    }
    if (this.game.buttons.length === 0) row.hidden = true;
    return row;
  }
}
