import type { RoomConfig } from '../../../src/shared/config';
import { putConfig } from '../net/config';
import { OptInsSection } from '../ui/OptInsSection';
import { mountBudget, type MountedBudget } from '../ui/mountBudget';
import { mountGames, type MountedGames } from '../ui/mountGames';
import { SettingsPanel } from '../ui/settings';
import type { MountedWorlds } from '../worlds/mountWorlds';
import { hidden, type Base, type Rooms } from './context';
import type { Panels } from './panels';
import type { People } from './people';
import type { Shown } from './show';
import type { Side } from './side';

type Save = (config: RoomConfig) => Promise<RoomConfig>;

export interface ConfigParts {
  readonly people: People;
  readonly side: Side;
  readonly panels: Panels;
  readonly shown: Shown;
  readonly rooms: Rooms;
  readonly worlds: MountedWorlds;
}

export interface Config {
  readonly save: Save;
  readonly settings: SettingsPanel;
  readonly budget: MountedBudget;
  readonly games: MountedGames;
  readonly applyConfig: (config: RoomConfig) => void;
}

/** Cost guard: a daily budget kept in the office's config. It never stops an agent. */
function wireBudget(b: Base, { panels }: ConfigParts, save: Save): MountedBudget {
  const { page, st } = b;
  return mountBudget({
    scene: st.scene,
    above: st.actors,
    overlay: page.view.overlay,
    mood: st.mood,
    save,
    toast: (text) => panels.toasts.note(text),
    notify: (n) => panels.notifier.sendNow(n),
    privacy: () => hidden(b),
  });
}

/** Games add-on: off until Settings > Games is on; then its code loads on demand. */
function wireGames(b: Base, p: ConfigParts, save: Save): MountedGames {
  const { page, st, s, late } = b;
  const { actors } = st;
  const { stage, demo } = page;
  const toast = (text: string) => p.panels.toasts.note(text);
  return mountGames({
    allowed: !page.phone.phone && !page.view.overlay,
    save,
    page: () => ({
      ...{ actors, stage, readOnly: page.view.kiosk, demo, toast },
      theme: () => st.office.sceneTheme(),
      classic: () => p.worlds.classic(),
      setItem: (id, spot, open) => late.mounted?.setExtra(id, spot, open),
      cue: (c) => late.sound?.blip(c),
      room: () => s.roomState && p.shown.forShow(s.roomState),
      everyone: () => s.latest && p.shown.forShow(s.latest),
      privacy: () => hidden(b),
      hideNames: p.shown.named,
      live: () => !s.inReplay,
      monitor: p.people.pick,
    }),
  });
}

/** The office's config: settings, budget and games all follow it. */
export function wireConfig(b: Base, p: ConfigParts): Config {
  const { page, s, late } = b;
  const apply = { now: (_config: RoomConfig): void => undefined };
  // The demo has no server to save to: changes only apply to this tab.
  const save: Save = page.demo
    ? (config) => Promise.resolve(config).then((c) => (apply.now(c), c))
    : putConfig;
  const settings = new SettingsPanel(save);
  const budget = wireBudget(b, p, save);
  const games = wireGames(b, p, save);
  const applyConfig = (config: RoomConfig) => {
    p.people.director.setConfig(config);
    // Room colours and names come from the character editor: refresh the bunting and plate.
    if (s.latest) p.rooms.show(s.latest);
    p.side.sidebar.setConfig(config);
    settings.setConfig(config);
    budget.guard.setConfig(config);
    games.setConfig(config);
    late.portrait?.show();
  };
  apply.now = applyConfig;
  late.gamesPrivacy = () => games.privacyChanged();
  // Opt-ins are status only: asked from the office each time the panel opens.
  const optIns = new OptInsSection(
    document.getElementById('settings-optins') as HTMLElement,
    page.demo ? 'demo' : 'live',
  );
  settings.onOpen = () => void optIns.refresh();
  return { save, settings, budget, games, applyConfig };
}
