import { bindLookSettings } from '../look/PageLook';
import { HOLIDAYS, clutterFor } from '../scene/office-look';
import { OfficeSettings } from '../ui/OfficeSettings';
import { bindMetersToggle } from '../ui/meters';
import { mountLevel } from '../ui/mountLevel';
import { mountPortrait } from '../ui/mountPortrait';
import { createRooms } from '../ui/room-feed';
import { bindThemeButtons } from '../ui/theme';
import type { MountedWorlds } from '../worlds/mountWorlds';
import type { Base, Rooms } from './context';
import type { Panels } from './panels';
import type { People, Props } from './people';
import type { Side } from './side';

export interface Look {
  readonly officeLook: OfficeSettings;
  readonly setOfficeEmpty: (empty: boolean) => void;
}

/** Seasons, holidays, upgrades, posters, clutter and the employee of the month. */
export function wireLook(
  b: Base,
  { director }: People,
  { github }: Props,
  { achievements }: Panels,
  worlds: MountedWorlds,
): Look {
  const { page, st, s, late } = b;
  const officeLook = new OfficeSettings((theme, layers) => {
    s.sceneLayers = layers;
    // Seasons, holidays, upgrades, posters and clutter are Classic-only kit layers.
    late.mounted?.setLayers(worlds.classic() ? layers : []);
    void st.office.setScene(theme, layers);
  }, st.sprites.firstTheme);
  const holidayParam = page.params.get('holiday');
  officeLook.forcedHoliday = HOLIDAYS.find((h) => h === holidayParam) ?? null;
  achievements?.onChange((p) => officeLook.setProgress(p));
  director.fx.onDecor = (name, ms) => {
    officeLook.showEvent(name, ms);
    // A merge party brings a client over to shake hands at the boss desk.
    if (name === 'party') st.visitors.call('client', ms);
  };
  // Employee of the month: the busiest project of the last 30 days, framed on the wall.
  const portrait =
    page.view.overlay || page.phone.phone
      ? null
      : mountPortrait(
          st.scene,
          st.actors,
          st.sprites,
          (p) => director.projectLook(p),
          !page.params.has('demo'),
        );
  late.portrait = portrait;
  if (portrait) officeLook.onFrame = (framed) => portrait.setFramed(framed && worlds.classic());
  const setOfficeEmpty = bindThemeButtons((theme) => {
    s.shownTheme = theme;
    officeLook.setTheme(theme);
    st.visitors.setTheme(theme);
    portrait?.setTheme(theme);
    github?.props.setTheme(theme);
  });
  bindMetersToggle((on) => director.setEnergyVisible(on));
  bindLookSettings((m) => st.mood.set(m));
  return { officeLook, setOfficeEmpty };
}

/** The office level: badge, card, decor and desks it opens, worlds it unlocks (not the overlay). */
export function wireLevel(
  { page, st, late }: Base,
  { director }: People,
  { toasts }: Panels,
  worlds: MountedWorlds,
): void {
  late.level = page.view.overlay
    ? null
    : mountLevel({
        actors: st.actors,
        live: !page.phone.phone && !page.params.has('demo'),
        classic: () => worlds.classic(),
        theme: () => st.office.sceneTheme(),
        toast: (text) => toasts.note(text),
        party: () => director.party(),
      });
}

/** Room tabs: the scene and sidebar show one project's room, or the whole office. */
export function wireRooms(
  b: Base,
  { director }: People,
  { sidebar }: Side,
  officeLook: OfficeSettings,
  showTasks: () => void,
): Rooms {
  const { page, st, s, late } = b;
  const rooms = createRooms(
    director,
    sidebar,
    st.decor,
    page.view.kiosk || page.view.overlay,
    (state, room) => {
      s.roomState = state;
      // Desk numbers are the room's own: a zoomed desk means a different desk in another room.
      if (s.shownRoom !== null && room !== s.shownRoom && s.focusDesk !== null) late.zoomDesk(null);
      s.shownRoom = room;
      late.level?.setAgents(Object.values(state.agents));
      // Desk numbers here are the room's own, so clutter lands on the right desks.
      officeLook.setClutter(
        s.inReplay
          ? []
          : clutterFor(Object.values(state.agents), Date.now(), officeLook.currentClutter),
      );
      showTasks();
    },
  );
  late.rooms = rooms;
  return rooms;
}
