import type { Container } from 'pixi.js';
import { WORLD_LEVEL, shownLevel, worldOpen } from '../../../src/shared/level-unlocks';
import type { LevelView } from '../../../src/shared/levels';
import type { Agent } from '../../../src/shared/state';
import { LevelDecor } from '../scene/LevelDecor';
import type { Theme } from '../scene/office-look';
import { fetchLevel } from '../net/level';
import { worldById, WORLDS } from '../worlds/index';
import { keepWorlds, loadKept } from '../worlds/kept-worlds';
import { lockWorlds } from '../worlds/world-picker';
import { levelBar, LevelDialog } from './LevelDialog';
import { badgeLabel, badgeText, levelUpNote } from './level-text';
import {
  loadSeenLevel,
  loadUnlockAll,
  migrateToLevels,
  saveSeenLevel,
  saveUnlockAll,
} from './level-prefs';
import { prefersReducedMotion } from './motion';
import { bindSwitch } from './switches';

/** How often the level is asked again (it moves slowly: hours, tasks, sessions). */
const POLL_MS = 60_000;
/** Light, world and desks are checked this often too (cheap: redrawn only on a change). */
const SYNC_MS = 5_000;

export interface LevelDeps {
  /** The people's layer: each piece stands among them, sorted by where it meets the floor. */
  readonly actors: Container;
  /** Ask the office at all: false on phones, in the demo and in the stream overlay. */
  readonly live: boolean;
  readonly classic: () => boolean;
  readonly theme: () => Theme | null;
  readonly toast: (text: string) => void;
  /** The level-up party (confetti; it follows the Effects switch). */
  readonly party: () => void;
}

export interface MountedLevel {
  /** Opens the level card, or null until a level is known. */
  readonly open: (() => void) | null;
  /** The agents of the room on screen (their desks lose the dust sheet). */
  setAgents(agents: readonly Pick<Agent, 'deskIndex' | 'status'>[]): void;
  /** Redraws for the world or light now on screen. */
  sync(): void;
}

const worldName = (id: string) => worldById(id).name;

/** The badge in the bottom bar: "Lv 2" and a small bar (its words are the button's label). */
function renderBadge(badge: HTMLElement | null, v: LevelView): void {
  if (!badge) return;
  const seg = document.getElementById('level-seg');
  if (seg) seg.hidden = false;
  badge.setAttribute('aria-label', badgeLabel(v));
  badge.title = badgeLabel(v);
  const text = document.createElement('span');
  text.className = 'level-num';
  text.textContent = badgeText(v);
  const bar = levelBar(v.progress, 'Progress to the next level');
  bar.setAttribute('aria-hidden', 'true');
  badge.replaceChildren(text, bar);
}

/** A level this browser has not seen yet. The first look only notes the level history earned. */
function isLevelUp(v: LevelView): boolean {
  const seen = loadSeenLevel();
  saveSeenLevel(v.level);
  return seen !== null && v.level > seen;
}

/** Said once to a browser that had the office before levels. */
export const KEPT_NOTE =
  'Your office now grows with your work. Everything you had stays open: Everything unlocked is on in Settings, under Look.';

/**
 * A browser that used the office before levels keeps all it had: every world stays its own
 * and "Everything unlocked" starts on. True when that happened (once per browser).
 */
function grandfather(): boolean {
  if (!migrateToLevels()) return false;
  keepWorlds(WORLDS.map((w) => w.id));
  saveUnlockAll(true);
  return true;
}

/**
 * The office level: a badge with a progress bar in the bottom bar, the level card, the decor
 * and desks each level opens (Classic only), worlds locked until their level, the
 * "Everything unlocked" switch, and a short party and note on a level up.
 */
export function mountLevel(d: LevelDeps): MountedLevel {
  const kept = grandfather();
  const decor = new LevelDecor(d.actors);
  let view: LevelView | null = null;
  let unlockAll = loadUnlockAll();
  let occupied = new Set<number>();
  const dialog = new LevelDialog(worldName, () => unlockAll);
  const badge = document.getElementById('level-toggle');

  const sync = () => {
    const level = shownLevel(view?.level ?? null, unlockAll);
    decor.show({ level, occupied, theme: d.theme(), classic: d.classic() });
    const keptWorlds = loadKept();
    lockWorlds(
      (id, current) => id === current || worldOpen(id, view?.level ?? null, unlockAll, keptWorlds),
      (id) => WORLD_LEVEL[id] ?? 1,
    );
  };

  const refresh = async () => {
    const next = await fetchLevel();
    if (!next) return;
    view = next;
    renderBadge(badge, next);
    if (isLevelUp(next)) {
      d.toast(levelUpNote(next.level, next.name, worldName));
      if (!prefersReducedMotion()) d.party();
    }
    sync();
  };

  const open = () => {
    if (view) dialog.open(view);
  };
  badge?.addEventListener('click', open);
  bindSwitch('settings-unlock-all', unlockAll, (on) => {
    unlockAll = on;
    saveUnlockAll(on);
    sync();
  });
  sync();
  if (d.live) {
    if (kept) d.toast(KEPT_NOTE);
    void refresh();
    window.setInterval(() => void refresh(), POLL_MS);
  }
  window.setInterval(sync, SYNC_MS);
  return {
    open: d.live ? open : null,
    setAgents(agents) {
      occupied = new Set(agents.filter((a) => a.status !== 'leaving').map((a) => a.deskIndex));
      sync();
    },
    sync,
  };
}
