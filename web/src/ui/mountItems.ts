import { Rectangle, type Application, type Container } from 'pixi.js';
import { HotspotLayer } from '../scene/HotspotLayer';
import {
  BASE_ITEMS,
  officeHotspots,
  WORKFLOW_ITEM,
  type Hotspot,
  type KitBounds,
} from '../scene/hotspots';
import { ItemsMenu, OfficeItems, type ItemsActions, type ItemsView } from './OfficeItems';

const WINDOW = BASE_ITEMS.find((i) => i.id === 'window')?.rect ?? { x: 660, y: 8, w: 234, h: 114 };
/** The window card's view is drawn at this many screen pixels per room pixel. */
const VIEW_ZOOM = 2;

/** The window area of the room as drawn right now (rain, snow and all), zoomed in. */
export function windowView(
  app: Application,
  world: Container,
  /** Drawn over the room but not part of the view (speech bubbles, the hover outline). */
  hide: readonly Container[] = [],
): HTMLElement | null {
  const was = hide.map((c) => c.visible);
  hide.forEach((c) => (c.visible = false));
  try {
    const frame = new Rectangle(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h);
    const canvas = app.renderer.extract.canvas({ target: world, frame, resolution: VIEW_ZOOM });
    if (!(canvas instanceof HTMLCanvasElement)) return null;
    canvas.className = 'item-picture';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'The view out of the office window');
    return canvas;
  } catch {
    return null; // no picture, the card still has the words
  } finally {
    hide.forEach((c, i) => (c.visible = was[i] ?? true));
  }
}

function loadBounds(): Promise<KitBounds> {
  return fetch('./assets/kit/bounds.json')
    .then((r) => (r.ok ? (r.json() as Promise<KitBounds>) : {}))
    .catch(() => ({}));
}

export interface MountedItems {
  readonly layer: HotspotLayer;
  readonly items: OfficeItems;
  /** The kit layers now painted over the background: click areas follow them. */
  readonly setLayers: (layers: readonly string[]) => void;
  /** Whether the workflow board stands in the room (a helper run is on show). */
  readonly setWorkflow: (on: boolean) => void;
  /** Games add-on: one more item by id and how to open it (null takes it away again). */
  readonly setExtra: (id: string, spot: Hotspot | null, open: (() => void) | null) => void;
}

/** The clickable office: hit areas in the scene, the card and the "Office items" menu. */
export function mountItems(host: HTMLElement, view: ItemsView, act: ItemsActions): MountedItems {
  const toggle = document.getElementById('items-toggle');
  const panel = document.getElementById('items-menu');
  const menu = toggle instanceof HTMLButtonElement && panel ? new ItemsMenu(toggle, panel) : null;
  const items = new OfficeItems(host, view, act, menu);
  const layer = new HotspotLayer();
  layer.onOpen = (spot) => items.open(spot);
  const bounds = loadBounds();
  let seq = 0;
  let shownLayers: readonly string[] = [];
  let workflow = false;
  const extras = new Map<string, { spot: Hotspot; open: (() => void) | null }>();
  const setLayers = (layers: readonly string[]) => {
    shownLayers = layers;
    const mine = ++seq;
    void bounds.then((b) => {
      if (mine !== seq) return;
      const spots = [
        ...officeHotspots(layers, b),
        ...(workflow ? [WORKFLOW_ITEM] : []),
        ...[...extras.values()].map((e) => e.spot),
      ];
      layer.setSpots(spots);
      items.setSpots(spots);
    });
  };
  const setWorkflow = (on: boolean) => {
    if (on === workflow) return;
    workflow = on;
    setLayers(shownLayers);
  };
  const setExtra = (id: string, spot: Hotspot | null, open: (() => void) | null) => {
    if (spot) extras.set(id, { spot, open });
    else extras.delete(id);
    items.external = (s) => {
      const run = extras.get(s.id)?.open;
      return run ? (run(), true) : false;
    };
    setLayers(shownLayers);
  };
  setLayers([]);
  return { layer, items, setLayers, setWorkflow, setExtra };
}
