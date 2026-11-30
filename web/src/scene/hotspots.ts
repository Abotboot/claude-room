/**
 * The clickable office: every item in the room is a hotspot that opens a card. Rects come from
 * the kit's bounds for the layers actually shown (so a moved poster moves its click area), and
 * from fixed boxes measured on the base background for things painted into it. Pure.
 */
import { deskRect } from './camera';
import { RACK_HOTSPOT, TRAY_HOTSPOT } from './github-spots';
import type { Point, Rect } from './layout';
import { PLANT_SPOTS, type PlantSpot } from './office-look';
import { EASEL_HOTSPOT } from './workflow-spot';

export type ItemKind =
  | 'clock'
  | 'window'
  | 'whiteboard'
  | 'boss-desk'
  | 'employee'
  | 'bookshelf'
  | 'trophies'
  | 'door'
  | 'couch'
  | 'coffee'
  | 'poster'
  | 'plant'
  | 'github-rack'
  | 'mail-tray'
  | 'workflow'
  /** Games add-on: the shop counter, the arcade and the puzzle note (cards in the games code). */
  | 'shop'
  | 'arcade'
  | 'puzzle';

export interface Hotspot {
  /** Unique per item in the room (poster-2, plant-right …). */
  readonly id: string;
  readonly name: string;
  readonly rect: Rect;
  /** Which card it opens. */
  readonly kind: ItemKind;
  /** The plant spot, for plant cards. */
  readonly spot?: PlantSpot;
}

/** Kit bounds: [x1, y1, x2, y2] per layer file (web/public/assets/kit/bounds.json). */
export type KitBounds = Readonly<Record<string, readonly number[]>>;

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** Items painted into every base background (measured on office-*.png, room pixels). */
export const BASE_ITEMS: readonly Hotspot[] = [
  { id: 'door', name: 'Door', kind: 'door', rect: r(18, 12, 76, 134) },
  { id: 'bookshelf', name: 'Bookshelf', kind: 'bookshelf', rect: r(106, 6, 120, 144) },
  { id: 'whiteboard', name: 'Whiteboard', kind: 'whiteboard', rect: r(246, 18, 156, 90) },
  { id: 'clock', name: 'Clock', kind: 'clock', rect: r(520, 22, 38, 36) },
  { id: 'window', name: 'Window', kind: 'window', rect: r(660, 8, 234, 114) },
  { id: 'coffee', name: 'Coffee machine', kind: 'coffee', rect: r(898, 58, 80, 106) },
  { id: 'boss-desk', name: 'Boss desk', kind: 'boss-desk', rect: r(420, 126, 242, 150) },
  // Starts right of desk 6's click area, so the two never overlap.
  { id: 'couch', name: 'Couch', kind: 'couch', rect: r(862, 688, 194, 88) },
  // GitHub in the office: always there, dim until the feature is turned on.
  { id: 'github-rack', name: 'GitHub rack', kind: 'github-rack', rect: RACK_HOTSPOT },
  { id: 'mail-tray', name: 'Mail tray', kind: 'mail-tray', rect: TRAY_HOTSPOT },
];

/** The workflow board: only in the room while a helper run is on show (see mountItems). */
export const WORKFLOW_ITEM: Hotspot = {
  id: 'workflow',
  name: 'Workflow board',
  kind: 'workflow',
  rect: EASEL_HOTSPOT,
};

/** The painted plants, used while no other plant is picked for that spot. */
export const PLANT_FALLBACK: Readonly<Record<PlantSpot, Rect>> = {
  'left-upper': r(22, 342, 48, 72),
  'left-lower': r(18, 650, 48, 74),
  right: r(998, 474, 50, 74),
};
/** Where each plant stands, for the items menu. */
export const SPOT_PLACE: Readonly<Record<PlantSpot, string>> = {
  'left-upper': 'left, top',
  'left-lower': 'left, bottom',
  right: 'right',
};

/** Layer file name without folders and time of day: "kit/wall/day/poster-1.png" → "poster-1". */
export const layerName = (file: string): string =>
  (file.split('/').pop() ?? '').replace(/\.png$/, '');

export function rectOf(b: readonly number[] | undefined): Rect | null {
  if (!b || b.length !== 4) return null;
  const [x1, y1, x2, y2] = b as [number, number, number, number];
  if (![x1, y1, x2, y2].every(Number.isFinite) || x2 <= x1 || y2 <= y1) return null;
  return r(x1, y1, x2 - x1, y2 - y1);
}

const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return r(x, y, Math.max(a.x + a.w, b.x + b.w) - x, Math.max(a.y + a.h, b.y + b.h) - y);
};

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const contains = (rc: Rect, p: Point): boolean =>
  p.x >= rc.x && p.x < rc.x + rc.w && p.y >= rc.y && p.y < rc.y + rc.h;

/** The shown layer for this name, and its painted box. */
function shown(layers: readonly string[], bounds: KitBounds, name: string): Rect | null | false {
  const file = layers.find((l) => layerName(l) === name);
  if (!file) return false;
  return rectOf(bounds[file]);
}

function wallItems(layers: readonly string[], bounds: KitBounds): Hotspot[] {
  const out: Hotspot[] = [];
  const frame = shown(layers, bounds, 'employee-of-the-month');
  if (frame)
    out.push({ id: 'employee', name: 'Employee of the month', kind: 'employee', rect: frame });
  const shelf = shown(layers, bounds, 'trophy-shelf');
  if (shelf) out.push({ id: 'trophies', name: 'Trophy shelf', kind: 'trophies', rect: shelf });
  for (const n of [1, 2, 3]) {
    const poster = shown(layers, bounds, `poster-${n}`);
    if (poster) out.push({ id: `poster-${n}`, name: 'Poster', kind: 'poster', rect: poster });
  }
  return out;
}

function plants(layers: readonly string[], bounds: KitBounds): Hotspot[] {
  return PLANT_SPOTS.map((spot) => {
    const file = layers.find((l) => layerName(l).startsWith(`plant-${spot}-`));
    const rect = (file && rectOf(bounds[file])) || PLANT_FALLBACK[spot];
    return { id: `plant-${spot}`, name: 'Plant', kind: 'plant' as const, rect, spot };
  });
}

/** Upgrades replace a base item's art with a bigger one: its click area grows to match. */
function grown(item: Hotspot, layers: readonly string[], bounds: KitBounds): Hotspot {
  const upgrade =
    item.id === 'bookshelf'
      ? 'bookshelf-big'
      : item.id === 'coffee'
        ? 'coffee-machine-deluxe'
        : null;
  const art = upgrade ? shown(layers, bounds, upgrade) : false;
  return art ? { ...item, rect: union(item.rect, art) } : item;
}

/** Every clickable item for the room drawn with these kit layers. */
export function officeHotspots(layers: readonly string[], bounds: KitBounds): Hotspot[] {
  return [
    ...BASE_ITEMS.map((item) => grown(item, layers, bounds)),
    ...wallItems(layers, bounds),
    ...plants(layers, bounds),
  ].filter((h) => !onAnyDesk(h.rect));
}

/** Desks stay desks: an item whose box would reach into a desk's click area is left out. */
export function onAnyDesk(rect: Rect, desks = 6): boolean {
  for (let i = 0; i < desks; i++) if (overlaps(rect, deskRect(i))) return true;
  return false;
}

/**
 * The item under a point. Small things hang on bigger ones (a poster by the window, the trophy
 * shelf under the frame): the smallest box wins, so the thing you aim at is the one you get.
 */
export function hotspotAt(spots: readonly Hotspot[], p: Point): Hotspot | null {
  let best: Hotspot | null = null;
  for (const h of spots)
    if (contains(h.rect, p) && (!best || h.rect.w * h.rect.h < best.rect.w * best.rect.h)) best = h;
  return best;
}

/**
 * Hit areas for the Pixi layer, topmost last: bigger items first, so a small item drawn over a
 * big one also gets the click there.
 */
export const hitOrder = (spots: readonly Hotspot[]): Hotspot[] =>
  [...spots].sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h);

/** The name in the items menu: "Plant (left, top)", and one "Posters" entry for all three. */
export function menuLabel(h: Hotspot): string {
  if (h.kind === 'poster') return 'Posters';
  return h.spot ? `${h.name} (${SPOT_PLACE[h.spot]})` : h.name;
}

/** One entry per item for the "Office items" menu (posters and plants grouped). */
export function menuItems(spots: readonly Hotspot[]): Hotspot[] {
  const seen = new Set<string>();
  return spots.filter((h) => {
    const key = h.kind === 'poster' ? 'poster' : h.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
