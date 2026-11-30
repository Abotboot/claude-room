import type { Agent } from '../../../src/shared/state';
import { menuLabel, type Hotspot } from '../scene/hotspots';
import { CommandPalette } from './CommandPalette';
import {
  paletteCommands,
  type PaletteAction,
  type PaletteChoice,
  type PaletteInput,
} from './palette-commands';
import { ShortcutHelp } from './ShortcutHelp';
import { isApple, shortcutFor, shortcutList } from './shortcuts';
import { isTyping } from './typing';

/** What the palette can reach on the page. */
export interface PaletteDeps {
  /** The agents on screen now (privacy-filtered, names hidden when asked). */
  readonly agents: () => readonly Agent[];
  readonly monitor: (id: string) => void;
  /** Opens an agent's conversation, or null where there is none (phones, privacy, demo). */
  readonly conversation: (id: string) => (() => void) | null;
  readonly items: () => readonly Hotspot[];
  readonly openItem: (spot: Hotspot) => void;
  /** False on phones: no view controls or settings there. */
  readonly controls: boolean;
  /** Opens the "While you were away" card, or null where there is none. */
  readonly away?: (() => void) | null;
  /** Opens the workflow board's card, or null where there is none (the stream overlay). */
  readonly workflow?: (() => void) | null;
  /** Opens "This week", or null where there is none (phones, the demo). */
  readonly insights?: (() => void) | null;
  /** Puts the cursor in the daily budget field, or null where there is none. */
  readonly budget?: (() => void) | null;
  /** Opens the office level card, or null where there is none (phones, the demo). */
  readonly level?: (() => void) | null;
  /** Opens today's morning paper; gives null while there is none on the desk. */
  readonly morning?: () => (() => void) | null;
  /** Opens the games' shop; gives null while games are off. */
  readonly shop?: () => (() => void) | null;
  /** Opens the arcade; gives null while games are off. */
  readonly arcade?: () => (() => void) | null;
  /** Opens today's puzzle; gives null while games are off. */
  readonly puzzle?: () => (() => void) | null;
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);

const pressed = (id: string): boolean => $(id)?.getAttribute('aria-pressed') === 'true';

/** A bottom-bar button the palette may press: present and not locked. */
const usable = (id: string): boolean => {
  const b = $(id);
  return b instanceof HTMLButtonElement && !b.disabled;
};

function selectChoices(id: string): PaletteChoice[] {
  const s = $(id);
  if (!(s instanceof HTMLSelectElement)) return [];
  // Locked choices (worlds the office has not reached yet) are not offered.
  return [...s.options]
    .filter((o) => !o.disabled)
    .map((o) => ({
      value: o.value,
      label: o.textContent ?? o.value,
      current: o.value === s.value,
    }));
}

const lightingButtons = (): HTMLButtonElement[] => [
  ...document.querySelectorAll<HTMLButtonElement>('button[data-theme]'),
];

const lightingChoices = (): PaletteChoice[] =>
  lightingButtons().map((b) => ({
    value: b.dataset.theme ?? '',
    label: b.textContent?.trim() ?? '',
    current: b.getAttribute('aria-pressed') === 'true',
  }));

/** The page as the palette sees it when it opens. */
function readPage(deps: PaletteDeps): PaletteInput {
  const agents = deps.agents();
  const c = deps.controls;
  return {
    agents: agents.map((a) => ({
      id: a.id,
      name: a.name,
      project: a.project,
      stuck: a.stuck?.text ?? null,
    })),
    conversations: agents.some((a) => deps.conversation(a.id) !== null),
    // The workflow board has its own command, there even while no board is up.
    items: deps
      .items()
      .filter((s) => s.kind !== 'workflow')
      .map((s) => ({ id: s.id, label: menuLabel(s) })),
    lighting: c ? lightingChoices() : [],
    pageThemes: c ? selectChoices('look-page') : [],
    moods: c ? selectChoices('look-mood') : [],
    worlds: c ? selectChoices('look-world') : [],
    privacy: c && usable('privacy-toggle') ? pressed('privacy-toggle') : null,
    replay: c && usable('replay-toggle') ? pressed('replay-toggle') : null,
    stats: c && usable('stats-toggle'),
    settings: c && usable('settings-toggle'),
    away: !!deps.away,
    workflow: !!deps.workflow,
    insights: !!deps.insights,
    budget: c && usable('settings-toggle') && !!deps.budget,
    level: !!deps.level && $('level-seg')?.hidden === false,
    unlockAll: c && usable('settings-unlock-all') ? pressed('settings-unlock-all') : null,
    coffeeTalk: c && usable('settings-coffee-talk') ? pressed('settings-coffee-talk') : null,
    surprises: c && usable('settings-surprises') ? pressed('settings-surprises') : null,
    morning: !!deps.morning?.(),
    games: c && usable('settings-games') ? pressed('settings-games') : null,
    shop: !!deps.shop?.(),
    arcade: !!deps.arcade?.(),
    puzzle: !!deps.puzzle?.(),
    bugHunt: c && usable('settings-bug-hunt') ? pressed('settings-bug-hunt') : null,
  };
}

function pickOption(id: string, value: string): void {
  const s = $(id);
  if (!(s instanceof HTMLSelectElement)) return;
  s.value = value;
  s.dispatchEvent(new Event('change'));
}

/** Presses a toggle button only when it is not on yet ("Open settings" never closes them). */
const openWith = (id: string): void => {
  if (!pressed(id) && $(id)?.getAttribute('aria-expanded') !== 'true') $(id)?.click();
};

function runAction(deps: PaletteDeps, help: ShortcutHelp, a: PaletteAction): void {
  switch (a.kind) {
    case 'monitor':
      return deps.monitor(a.id);
    case 'conversation':
      return deps.conversation(a.id)?.();
    case 'item': {
      const spot = deps.items().find((s) => s.id === a.id);
      return spot ? deps.openItem(spot) : undefined;
    }
    case 'lighting':
      return lightingButtons()
        .find((b) => b.dataset.theme === a.value)
        ?.click();
    case 'page-theme':
      return pickOption('look-page', a.value);
    case 'mood':
      return pickOption('look-mood', a.value);
    case 'world':
      return pickOption('look-world', a.value);
    case 'privacy':
    case 'replay':
      return $(`${a.kind}-toggle`)?.click();
    case 'settings':
    case 'stats':
      return openWith(`${a.kind}-toggle`);
    case 'away':
      return deps.away?.();
    case 'workflow':
      return deps.workflow?.();
    case 'insights':
      return deps.insights?.();
    case 'budget':
      openWith('settings-toggle');
      return deps.budget?.();
    case 'level':
      return deps.level?.();
    case 'unlock-all':
      return $('settings-unlock-all')?.click();
    case 'coffee-talk':
      return $('settings-coffee-talk')?.click();
    case 'surprises':
      return $('settings-surprises')?.click();
    case 'morning':
      return deps.morning?.()?.();
    case 'games':
      return $('settings-games')?.click();
    case 'bug-hunt':
      return $('settings-bug-hunt')?.click();
    case 'shop':
      return deps.shop?.()?.();
    case 'arcade':
      return deps.arcade?.()?.();
    case 'puzzle':
      return deps.puzzle?.()?.();
    case 'help':
      return help.open();
  }
}

/**
 * The command palette (Ctrl+K / Cmd+K) and the shortcut list ("?"). Neither key does anything
 * while typing in a text field. Not for the kiosk or stream overlay, which have no controls.
 */
export function mountPalette(deps: PaletteDeps): void {
  const help = new ShortcutHelp(shortcutList(isApple(navigator.platform)));
  const palette = new CommandPalette(
    () => paletteCommands(readPage(deps)),
    (a) => runAction(deps, help, a),
  );
  window.addEventListener('keydown', (e) => {
    const which = shortcutFor({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      repeat: e.repeat,
      typing: isTyping(e.target),
    });
    if (which === null) return;
    e.preventDefault();
    if (which === 'palette') {
      help.close();
      palette.open();
    } else if (!palette.isOpen) help.open();
  });
}
