import { describe, expect, it } from 'vitest';
import { deskRect } from '../web/src/scene/camera';
import {
  BASE_ITEMS,
  hitOrder,
  hotspotAt,
  layerName,
  menuItems,
  menuLabel,
  officeHotspots,
  onAnyDesk,
  overlaps,
  rectOf,
  type KitBounds,
} from '../web/src/scene/hotspots';
import { DEFAULT_LOOK, officeLayers } from '../web/src/scene/office-look';

const bounds: KitBounds = {
  'kit/wall/day/poster-1.png': [562, 22, 610, 92],
  'kit/wall/day/poster-2.png': [902, 10, 978, 60],
  'kit/wall/day/poster-3.png': [612, 22, 660, 92],
  'kit/wall/day/employee-of-the-month.png': [442, 10, 482, 84],
  'kit/upgrades/day/trophy-shelf.png': [410, 54, 510, 80],
  'kit/upgrades/day/bookshelf-big.png': [94, 2, 242, 162],
  'kit/upgrades/day/coffee-machine-deluxe.png': [902, 32, 974, 114],
  'kit/custom/day/plant-right-cactus.png': [960, 462, 1056, 558],
};
const ids = (layers: string[]) => officeHotspots(layers, bounds).map((h) => h.id);

describe('officeHotspots', () => {
  it('always has the items painted into the background, plus the three plants', () => {
    expect(ids([])).toEqual([
      'door',
      'bookshelf',
      'whiteboard',
      'clock',
      'window',
      'coffee',
      'boss-desk',
      'couch',
      'github-rack',
      'mail-tray',
      'plant-left-upper',
      'plant-left-lower',
      'plant-right',
    ]);
  });

  it('adds wall items only while their layer is shown', () => {
    const layers = officeLayers('day', DEFAULT_LOOK, {
      season: null,
      upgrades: [],
      events: [],
      clutter: [],
      wall: ['employee-of-the-month', 'poster-1', 'poster-2', 'poster-3'],
    });
    expect(ids(layers)).toEqual(
      expect.arrayContaining(['employee', 'poster-1', 'poster-2', 'poster-3']),
    );
    expect(ids(layers)).not.toContain('trophies');
    expect(ids(['kit/upgrades/day/trophy-shelf.png'])).toContain('trophies');
  });

  it('moves a click area with its layer', () => {
    const poster = officeHotspots(['kit/wall/day/poster-1.png'], bounds).find(
      (h) => h.id === 'poster-1',
    );
    expect(poster?.rect).toEqual({ x: 562, y: 22, w: 48, h: 70 });
    const plant = officeHotspots(['kit/custom/day/plant-right-cactus.png'], bounds).find(
      (h) => h.id === 'plant-right',
    );
    expect(plant?.rect).toEqual({ x: 960, y: 462, w: 96, h: 96 });
    expect(plant?.spot).toBe('right');
  });

  it('falls back to the painted plant without bounds, and skips wall items without bounds', () => {
    const plant = officeHotspots(['kit/custom/day/plant-right-fern.png'], {}).find(
      (h) => h.id === 'plant-right',
    );
    expect(plant?.rect.x).toBe(998);
    expect(officeHotspots(['kit/wall/day/poster-1.png'], {}).some((h) => h.id === 'poster-1')).toBe(
      false,
    );
  });

  it('grows the bookshelf and coffee machine with their upgrades', () => {
    const spots = officeHotspots(
      ['kit/upgrades/day/bookshelf-big.png', 'kit/upgrades/day/coffee-machine-deluxe.png'],
      bounds,
    );
    expect(spots.find((h) => h.id === 'bookshelf')?.rect).toEqual({ x: 94, y: 2, w: 148, h: 160 });
    expect(spots.find((h) => h.id === 'coffee')?.rect.y).toBe(32);
  });

  it('never reaches into a desk click area, whatever is shown', () => {
    const all = Object.keys(bounds);
    for (const h of officeHotspots(all, bounds)) expect(onAnyDesk(h.rect)).toBe(false);
    for (const h of BASE_ITEMS)
      for (let i = 0; i < 6; i++) expect(overlaps(h.rect, deskRect(i))).toBe(false);
  });

  it('leaves out an item that would cover a desk', () => {
    const odd: KitBounds = { 'kit/wall/day/poster-1.png': [300, 400, 340, 440] };
    expect(ids(['kit/wall/day/poster-1.png'])).toContain('poster-1');
    expect(
      officeHotspots(['kit/wall/day/poster-1.png'], odd).some((h) => h.id === 'poster-1'),
    ).toBe(false);
  });
});

describe('hotspotAt', () => {
  const spots = officeHotspots(Object.keys(bounds), bounds);
  it('finds the item under a point', () => {
    expect(hotspotAt(spots, { x: 540, y: 40 })?.id).toBe('clock');
    expect(hotspotAt(spots, { x: 300, y: 60 })?.id).toBe('whiteboard');
    expect(hotspotAt(spots, { x: 500, y: 600 })).toBeNull();
  });
  it('gives the smaller item where two overlap', () => {
    // Poster 2 hangs over the deluxe coffee machine's box.
    expect(hotspotAt(spots, { x: 940, y: 45 })?.id).toBe('poster-2');
    expect(hotspotAt(spots, { x: 940, y: 140 })?.id).toBe('coffee');
  });
  it('puts small items last in hit order, so they are on top', () => {
    const order = hitOrder(spots);
    expect(order[0]?.id).toBe('boss-desk');
    const area = order.map((h) => h.rect.w * h.rect.h);
    expect(area).toEqual([...area].sort((a, b) => b - a));
  });
});

describe('helpers', () => {
  it('reads layer names and bounds', () => {
    expect(layerName('kit/wall/evening/poster-2.png')).toBe('poster-2');
    expect(rectOf([1, 2, 11, 22])).toEqual({ x: 1, y: 2, w: 10, h: 20 });
    expect(rectOf([1, 2, 3])).toBeNull();
    expect(rectOf([5, 5, 1, 1])).toBeNull();
    expect(rectOf(undefined)).toBeNull();
  });
  it('lists one menu entry per item, posters grouped', () => {
    const spots = officeHotspots(Object.keys(bounds), bounds);
    const menu = menuItems(spots);
    expect(menu.filter((h) => h.kind === 'poster')).toHaveLength(1);
    expect(menu.map(menuLabel)).toEqual(
      expect.arrayContaining(['Clock', 'Posters', 'Plant (left, top)', 'Plant (right)']),
    );
  });
});
