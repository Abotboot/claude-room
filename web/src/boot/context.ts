import type { Application, Container } from 'pixi.js';
import type { SoundBoard } from '../audio/SoundBoard';
import type { PendingApproval } from '../../../src/shared/approvals';
import type { LogEntry } from '../../../src/shared/log';
import type { RoomState } from '../../../src/shared/state';
import type { MoodFilter } from '../look/mood-filter';
import type { Office } from '../scene/Office';
import type { Rain } from '../scene/Rain';
import type { RoomDecor } from '../scene/RoomDecor';
import type { Visitors } from '../scene/Visitors';
import type { Whiteboard } from '../scene/Whiteboard';
import type { Theme } from '../scene/office-look';
import type { SpriteSet } from '../scene/sprites';
import type { MountedAway } from '../ui/mountAway';
import type { MountedItems } from '../ui/mountItems';
import type { MountedLevel } from '../ui/mountLevel';
import type { MountedPortrait } from '../ui/mountPortrait';
import type { PhoneView } from '../ui/phone';
import type { createRooms } from '../ui/room-feed';
import type { ViewMode } from '../ui/viewMode';
import { loadFocus, loadHideNames, loadStuckAlerts } from '../ui/local-prefs';

/** How this page was opened: the URL flags, the phone view and the stage element. */
export interface Page {
  readonly params: URLSearchParams;
  readonly view: ViewMode;
  readonly phone: PhoneView;
  readonly demo: boolean;
  readonly host: HTMLElement;
  readonly stage: HTMLElement;
}

/** The Pixi app and the layers every part of the office draws into. */
export interface Stage {
  readonly app: Application;
  readonly sprites: SpriteSet;
  readonly world: Container;
  readonly office: Office;
  readonly whiteboard: Whiteboard;
  readonly actors: Container;
  readonly bubbles: Container;
  readonly decor: RoomDecor;
  readonly rain: Rain;
  readonly visitors: Visitors;
  readonly scene: Container;
  readonly mood: MoodFilter;
}

/** What the page shows right now. One object, so every wiring module reads the same values. */
export interface PageState {
  privacy: boolean;
  /** The state on screen (privacy-filtered, or the replayed moment). */
  latest: RoomState | null;
  /** The room on screen (no guests from other rooms). */
  roomState: RoomState | null;
  fxOn: boolean;
  focus: boolean;
  inReplay: boolean;
  /** Classic rain and window visitors show only when the world has no view of its own. */
  windowClassic: boolean;
  focusDesk: number | null;
  approvals: readonly PendingApproval[];
  cardApproval: string | null;
  hideNames: boolean;
  stuckAlerts: boolean;
  liveState: RoomState | null;
  liveLog: readonly LogEntry[];
  shownState: RoomState | null;
  shownLog: readonly LogEntry[];
  costTodayUsd: number | null;
  sceneLayers: readonly string[];
  shownTheme: Theme;
  shownRoom: string | null;
}

export type Rooms = ReturnType<typeof createRooms>;

/** Parts made later in boot that earlier parts call back into (only ever after boot). */
export interface Late {
  talkFor: (id: string) => (() => void) | null;
  zoomDesk: (desk: number | null) => void;
  renderDesk: () => void;
  approvalsHidden: () => boolean;
  mounted: MountedItems | null;
  away: MountedAway | null;
  sound: SoundBoard | null;
  worldFx: { setEnabled(on: boolean): void } | null;
  gamesPrivacy: (() => void) | null;
  portrait: MountedPortrait | null;
  level: MountedLevel | null;
  rooms: Rooms | null;
}

export interface Base {
  readonly page: Page;
  readonly st: Stage;
  readonly s: PageState;
  readonly late: Late;
}

export function initialState(page: Page, firstTheme: Theme): PageState {
  return {
    privacy: false,
    latest: null,
    roomState: null,
    fxOn: true,
    // `?focus` turns the extras off for this page only (tests, demos), without saving it.
    focus: page.params.has('focus') || loadFocus(),
    inReplay: false,
    windowClassic: true,
    focusDesk: null,
    approvals: [],
    cardApproval: null,
    hideNames: loadHideNames(),
    stuckAlerts: loadStuckAlerts(),
    liveState: null,
    liveLog: [],
    shownState: null,
    shownLog: [],
    costTodayUsd: null,
    sceneLayers: [],
    shownTheme: firstTheme,
    shownRoom: null,
  };
}

export function emptyLate(): Late {
  return {
    talkFor: () => null,
    zoomDesk: () => undefined,
    renderDesk: () => undefined,
    // Set once privacy and replay exist; until then nothing is hidden.
    approvalsHidden: () => false,
    mounted: null,
    away: null,
    sound: null,
    worldFx: null,
    gamesPrivacy: null,
    portrait: null,
    level: null,
    rooms: null,
  };
}

/** Privacy is on, or forced (phones). */
export const hidden = (b: Base): boolean => b.s.privacy || b.page.phone.forcePrivacy;
