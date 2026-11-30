/**
 * What the page hands the games add-on, and what it gets back. Types only, so importing this
 * from the main page adds nothing to its bundle.
 */
import type { Container } from 'pixi.js';
import type { Cue } from '../audio/cues';
import type { RoomConfig } from '../../../src/shared/config';
import type { RoomState } from '../../../src/shared/state';
import type { Hotspot } from '../scene/hotspots';
import type { Theme } from '../scene/office-look';

/** What the page itself hands over (the switch adds the office's config). */
export interface PageDeps {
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
  /** Adds an office item (shop counter, arcade cabinet) and how it opens; null takes it away. */
  readonly setItem: (id: string, spot: Hotspot | null, open: (() => void) | null) => void;
  /** A sound, when the office's sound is on. */
  readonly cue: (cue: Cue) => void;
  /** The room on screen as it may be shown (privacy and hidden names applied). */
  readonly room: () => RoomState | null;
  /** Every agent in the office (all rooms), as it may be shown: for names. */
  readonly everyone: () => RoomState | null;
  /** Privacy mode: text from agent work stays hidden. */
  readonly privacy: () => boolean;
  /** Project names are hidden (privacy mode with "Hide project names"). */
  readonly hideNames: () => boolean;
  /** The live office is on screen (not a replay). */
  readonly live: () => boolean;
  /** Opens an agent's monitor. */
  readonly monitor: (agentId: string) => void;
}

export interface GamesDeps extends PageDeps {
  /** The office's config now, and how to save a change (every tab follows it). */
  readonly config: () => RoomConfig;
  readonly save: (config: RoomConfig) => Promise<RoomConfig>;
}

export interface RunningGames {
  /** Takes everything out of the office and stops every game timer. */
  stop(): void;
  openShop(): void;
  openArcade(): void;
  /** Opens today's puzzle; null where there is none (wall displays). */
  readonly openPuzzle: (() => void) | null;
  /** The office's config changed (Bug Hunt on or off). */
  setConfig(config: RoomConfig): void;
  /** Privacy mode was turned on or off: open game cards are drawn again. */
  privacyChanged(): void;
}
