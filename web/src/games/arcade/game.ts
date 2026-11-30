/**
 * What every arcade game offers the cabinet: a step of time, a picture, controls and a score.
 * The rules live in the *-rules files (pure and tested); these adapters only hold the state,
 * turn keys and taps into rule calls, and draw.
 */
import type { Control, GameId, Sound } from './types';

export interface TouchButton {
  readonly control: Control;
  readonly label: string;
  /** Held down (duck), rather than pressed once (jump). */
  readonly hold?: boolean;
}

export interface PlayableGame {
  readonly id: GameId;
  readonly width: number;
  readonly height: number;
  /** One short line on how to play. */
  readonly help: string;
  /** On-screen buttons, for touch and mouse. */
  readonly buttons: readonly TouchButton[];
  step(dt: number): readonly Sound[];
  draw(ctx: CanvasRenderingContext2D): void;
  control(c: Control, down: boolean): readonly Sound[];
  /** A click or tap on the screen, in game pixels. */
  pointer(x: number, y: number): readonly Sound[];
  readonly score: number;
  readonly over: boolean;
  /** The short line above the screen: score, level, time left. */
  hud(): string;
}

/** Keys to controls: arrows or WASD, and Space or Enter for the main action. */
export function controlFor(key: string): Control | null {
  switch (key) {
    case 'ArrowLeft':
    case 'a':
    case 'A':
      return 'left';
    case 'ArrowRight':
    case 'd':
    case 'D':
      return 'right';
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'up';
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'down';
    case ' ':
    case 'Enter':
      return 'action';
    default:
      return null;
  }
}

/**
 * Enter or Space on a focused button (Pause, Quit, a banner button) presses that button: the
 * game must not take the key, or keyboard users could never press them while a game runs.
 */
export function pressesButton(key: string, onButton: boolean): boolean {
  return onButton && (key === 'Enter' || key === ' ');
}

/** "2:05 left". */
export function timeLeft(elapsedMs: number, roundMs: number): string {
  const sec = Math.max(0, Math.ceil((roundMs - elapsedMs) / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} left`;
}

/** Fills a pixel rectangle (game pixels are whole numbers). */
export const fill = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

export const INK = '#2b2233';
export const CREAM = '#fff3d6';
