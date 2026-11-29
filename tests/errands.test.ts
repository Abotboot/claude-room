import { describe, expect, it } from 'vitest';
import { besideSpot, HANDOFF_DWELL_MS } from '../web/src/scene/errands';
import { LAYOUT, toTile, walkableGrid } from '../web/src/scene/layout';
import { findPath } from '../web/src/scene/pathfinding';

const grid = walkableGrid(LAYOUT);
const walkable = (p: { x: number; y: number }) => {
  const t = toTile(p);
  return grid[t.y]?.[t.x] === true;
};

describe('besideSpot', () => {
  it('finds a free spot next to a seated senior that the junior can walk to', () => {
    for (const desk of LAYOUT.desks) {
      const spot = besideSpot(grid, desk.chair);
      expect(walkable(spot)).toBe(true);
      expect(spot).not.toEqual(desk.chair);
      const d = Math.hypot(spot.x - desk.chair.x, spot.y - desk.chair.y);
      expect(d).toBeLessThanOrEqual(LAYOUT.cell * 3);
      expect(findPath(grid, toTile(LAYOUT.door), toTile(spot))).not.toBeNull();
    }
  });

  it('falls back to the point itself when nothing nearby is free', () => {
    const closed = grid.map((row) => row.map(() => false));
    expect(besideSpot(closed, { x: 100, y: 100 })).toEqual({ x: 100, y: 100 });
  });

  it('keeps the hand-off short', () => {
    expect(HANDOFF_DWELL_MS).toBeGreaterThan(0);
    expect(HANDOFF_DWELL_MS).toBeLessThanOrEqual(1_500);
  });
});
