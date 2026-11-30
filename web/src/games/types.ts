/**
 * What the page hands the games add-on, and what it gets back. Types only, so importing this
 * from the main page adds nothing to its bundle.
 */
import type { Container } from 'pixi.js';
import type { Hotspot } from '../scene/hotspots';
import type { Theme } from '../scene/office-look';

export interface GamesDeps {
  /** The people's layer: game pieces stand among them, sorted by where they meet the floor. */
  readonly actors: Container;
  /** Where cards and dialogs go (the office stage). */
  readonly stage: HTMLElement;
  /** The light now on screen, and whether the painted Classic office is shown. */
  readonly theme: () => Theme | null;
  readonly classic: () => boolean;
  /** A wall display (kiosk): look only, no buying. */
  readonly readOnly: boolean;
  /** The demo has no office to earn coins in. */
  readonly demo: boolean;
  readonly toast: (text: string) => void;
  /** Adds one office item (the shop counter) and how it opens; null takes it away. */
  readonly setItem: (spot: Hotspot | null, open: (() => void) | null) => void;
}

export interface RunningGames {
  /** Takes everything out of the office and stops every game timer. */
  stop(): void;
  openShop(): void;
}
