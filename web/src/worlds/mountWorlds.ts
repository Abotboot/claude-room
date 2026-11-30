import type { Container } from 'pixi.js';
import type { Director } from '../scene/Director';
import type { GithubProps } from '../scene/GithubProps';
import type { Office } from '../scene/Office';
import { SHIRTS } from '../scene/palette';
import type { SpriteSet } from '../scene/sprites';
import { CLASSIC_BOARD, type Whiteboard } from '../scene/Whiteboard';
import type { Sidebar } from '../ui/sidebar';
import { classicWindow, type WorldEntry } from './index';
import { WorldPeople } from './people-sheets';
import { bindWorldPicker, startWorld } from './world-picker';
import { WorldFx } from './WorldFx';

export interface WorldDeps {
  readonly office: Office;
  /** The scene container: the extras' animation goes just above the room. */
  readonly scene: Container;
  readonly director: Director;
  /** The painted people, which a world with its own people is drawn from. */
  readonly sprites: SpriteSet;
  readonly sidebar: Sidebar;
  /** The live to-do board, repainted in each world's board colours. */
  readonly whiteboard: Whiteboard;
  /** The GitHub rack, dressed for each world (null where it is not shown). */
  readonly github: GithubProps | null;
  /** The stream overlay draws no room, so no extras either. */
  readonly overlay: boolean;
  readonly phone: boolean;
  /**
   * After each switch from the picker (Classic-only layers, click areas, room colours follow).
   * `window`: the Classic window effects (rain on the glass, the pigeon and window cleaner) fit.
   */
  readonly changed: (classic: boolean, window: boolean) => void;
}

export interface MountedWorlds {
  readonly fx: WorldFx;
  /** True while the painted Classic office shows. */
  readonly classic: () => boolean;
  /** True while the Classic window effects fit the window (see classicWindow). */
  readonly classicWindow: () => boolean;
}

/** Office worlds: the one to open on, the settings picker and the extras' animation. */
export function mountWorlds(d: WorldDeps): MountedWorlds {
  const fx = new WorldFx(() => d.office.sceneTheme());
  if (!d.overlay) d.scene.addChildAt(fx, d.scene.getChildIndex(d.office) + 1);
  let current = startWorld(location.search);
  let people: WorldPeople | null = null;
  const dressPeople = (entry: WorldEntry) => {
    const figures = entry.world?.people.figures ?? null;
    const old = people;
    people = figures ? new WorldPeople(d.sprites, figures) : null;
    d.director.setPeople(people);
    // Everyone wears the new frames now, so the old drawn sheets can go.
    old?.destroy();
  };
  const apply = (entry: WorldEntry, picked: boolean) => {
    current = entry;
    dressPeople(entry);
    d.office.setWorld(entry.world);
    // The overlay shows no room, so its extras are never drawn (or animated).
    fx.setWorld(d.overlay ? null : entry.world);
    d.github?.setWorld(entry.world);
    d.whiteboard.setLook(entry.world?.board ?? CLASSIC_BOARD);
    const shirts = entry.world?.people.shirts ?? SHIRTS;
    d.director.setShirts(shirts, entry.world !== null);
    document.documentElement.dataset.world = entry.id;
    if (picked) d.changed(entry.world === null, classicWindow(entry.world));
  };
  d.sidebar.setShirtOf((project) => d.director.shirtFor(project));
  apply(current, false);
  bindWorldPicker(current, d.phone, (entry) => apply(entry, true));
  return {
    fx,
    classic: () => current.world === null,
    classicWindow: () => classicWindow(current.world),
  };
}
