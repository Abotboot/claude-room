/**
 * The "Office world" picker in the settings Look section: switches live, remembered in this
 * browser. ?world=<id> picks one for this page only (tests, demos) without saving it.
 * Not on phones, which have no settings.
 */
import { pickWorld, WORLDS, type WorldEntry } from './index';
import { keepWorlds } from './kept-worlds';

const KEY = 'claude-room.world';

function readSaved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function save(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Private window: the world still shows for this visit.
  }
}

/** The world the page opens on. */
export const startWorld = (search: string): WorldEntry => pickWorld(search, readSaved());

/** Fills the picker and calls onPick on every change (not for the first world). */
export function bindWorldPicker(
  current: WorldEntry,
  phone: boolean,
  onPick: (w: WorldEntry) => void,
): void {
  const select = document.getElementById('look-world');
  if (!(select instanceof HTMLSelectElement) || phone) return;
  select.replaceChildren(
    ...WORLDS.map((w) => {
      const o = document.createElement('option');
      o.value = w.id;
      o.textContent = w.name;
      return o;
    }),
  );
  select.value = current.id;
  // The saved world was picked here before (maybe before levels existed): it stays open.
  keepWorlds([readSaved()]);
  select.addEventListener('change', () => {
    const picked = WORLDS.find((w) => w.id === select.value);
    if (!picked) return;
    save(picked.id);
    keepWorlds([picked.id]);
    onPick(picked);
  });
}

/**
 * Greys out worlds the office has not unlocked yet (with the level that opens each). The world
 * on screen always stays open (the caller also keeps every world picked before). `isOpen(id, current)`; `needs(id)`: the level that opens it.
 */
export function lockWorlds(
  isOpen: (id: string, current: string) => boolean,
  needs: (id: string) => number,
): void {
  const select = document.getElementById('look-world');
  if (!(select instanceof HTMLSelectElement)) return;
  for (const o of select.options) {
    const entry = WORLDS.find((w) => w.id === o.value);
    if (!entry) continue;
    const open = isOpen(o.value, select.value);
    o.disabled = !open;
    o.textContent = open ? entry.name : `${entry.name} (level ${needs(o.value)})`;
  }
}
