import type { Container } from 'pixi.js';
import type { Director } from '../scene/Director';
import type { Office } from '../scene/Office';
import { SHIRTS } from '../scene/palette';
import type { Sidebar } from '../ui/sidebar';
import type { WorldEntry } from './index';
import { bindWorldPicker, startWorld } from './world-picker';
import { WorldFx } from './WorldFx';

export interface WorldDeps {
  readonly office: Office;
  /** The scene container: the extras' animation goes just above the room. */
  readonly scene: Container;
  readonly director: Director;
  readonly sidebar: Sidebar;
  /** The stream overlay draws no room, so no extras either. */
  readonly overlay: boolean;
  readonly phone: boolean;
  /** After each switch from the picker (Classic-only layers, click areas, room colours follow). */
  readonly changed: (classic: boolean) => void;
}

export interface MountedWorlds {
  readonly fx: WorldFx;
  /** True while the painted Classic office shows. */
  readonly classic: () => boolean;
}

/** Office worlds: the one to open on, the settings picker and the extras' animation. */
export function mountWorlds(d: WorldDeps): MountedWorlds {
  const fx = new WorldFx();
  if (!d.overlay) d.scene.addChildAt(fx, d.scene.getChildIndex(d.office) + 1);
  let current = startWorld(location.search);
  const apply = (entry: WorldEntry, picked: boolean) => {
    current = entry;
    d.office.setWorld(entry.world);
    fx.setWorld(entry.world);
    const shirts = entry.world?.people.shirts ?? SHIRTS;
    d.director.setShirts(shirts);
    d.sidebar.setShirts(shirts);
    document.documentElement.dataset.world = entry.id;
    if (picked) d.changed(entry.world === null);
  };
  apply(current, false);
  bindWorldPicker(current, d.phone, (entry) => apply(entry, true));
  return { fx, classic: () => current.world === null };
}
