import { describe, expect, it } from 'vitest';
import {
  RACK,
  RACK_FOOTPRINT,
  RACK_HOTSPOT,
  TRAY,
  TRAY_HOTSPOT,
} from '../web/src/scene/github-spots';
import { BASE_ITEMS, hotspotAt, overlaps } from '../web/src/scene/hotspots';
import { LAYOUT, toTile, walkableGrid } from '../web/src/scene/layout';

const contains = (outer: typeof RACK, inner: typeof RACK) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;

describe('GitHub rack and mail tray placement', () => {
  it('stands inside the room, clear of desks, the queue and every other item', () => {
    expect(RACK.x + RACK.w).toBeLessThanOrEqual(LAYOUT.width - 8);
    expect(contains(RACK_HOTSPOT, RACK)).toBe(true);
    expect(contains(TRAY_HOTSPOT, TRAY)).toBe(true);
    for (const item of BASE_ITEMS) {
      if (item.id === 'github-rack' || item.id === 'mail-tray' || item.id === 'boss-desk') continue;
      expect(overlaps(item.rect, RACK_HOTSPOT), item.id).toBe(false);
      expect(overlaps(item.rect, TRAY_HOTSPOT), item.id).toBe(false);
    }
    for (const desk of LAYOUT.desks) expect(overlaps(desk.front, RACK_HOTSPOT)).toBe(false);
  });

  it('is furniture: nobody walks through it, and every spot stays reachable', () => {
    expect(LAYOUT.blocked).toContain(RACK_FOOTPRINT);
    const named = [
      LAYOUT.door,
      ...LAYOUT.queue,
      ...LAYOUT.desks.map((d) => d.chair),
      ...Object.values(LAYOUT.spots).flat(),
    ];
    for (const p of named) expect(overlaps({ ...p, w: 1, h: 1 }, RACK_FOOTPRINT)).toBe(false);
    const grid = walkableGrid(LAYOUT);
    const t = toTile({ x: RACK.x + RACK.w / 2, y: RACK.y + RACK.h - 10 });
    expect(grid[t.y]?.[t.x]).toBe(false);
  });

  it('the tray on the boss desk wins the click there', () => {
    const at = { x: TRAY.x + 5, y: TRAY.y + 5 };
    expect(hotspotAt(BASE_ITEMS, at)?.id).toBe('mail-tray');
    expect(hotspotAt(BASE_ITEMS, { x: RACK.x + 5, y: RACK.y + 5 })?.id).toBe('github-rack');
  });
});
