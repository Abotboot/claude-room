import type { Tile } from './layout';

const key = (t: Tile) => `${t.x},${t.y}`;
const DIRS: readonly Tile[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/** A* on a 4-connected grid. Returns tiles from start (exclusive) to goal (inclusive), or null. */
export function findPath(
  grid: readonly (readonly boolean[])[],
  start: Tile,
  goal: Tile,
): Tile[] | null {
  const ok = (t: Tile) => grid[t.y]?.[t.x] === true;
  if (!ok(goal)) return null;
  if (start.x === goal.x && start.y === goal.y) return [];
  const h = (t: Tile) => Math.abs(t.x - goal.x) + Math.abs(t.y - goal.y);
  const open = new Map<string, { t: Tile; f: number }>([[key(start), { t: start, f: h(start) }]]);
  const g = new Map<string, number>([[key(start), 0]]);
  const from = new Map<string, Tile>();

  while (open.size > 0) {
    let bestKey = '';
    let best: { t: Tile; f: number } | null = null;
    for (const [k, v] of open) if (!best || v.f < best.f) [bestKey, best] = [k, v];
    if (!best) break;
    open.delete(bestKey);
    const cur = best.t;
    if (cur.x === goal.x && cur.y === goal.y) {
      const path: Tile[] = [];
      let k = key(cur);
      let t: Tile | undefined = cur;
      while (t && k !== key(start)) {
        path.unshift(t);
        t = from.get(k);
        k = t ? key(t) : '';
      }
      return path;
    }
    for (const d of DIRS) {
      const n = { x: cur.x + d.x, y: cur.y + d.y };
      if (!ok(n)) continue;
      const cost = (g.get(bestKey) ?? 0) + 1;
      const nk = key(n);
      if (cost < (g.get(nk) ?? Infinity)) {
        g.set(nk, cost);
        from.set(nk, cur);
        open.set(nk, { t: n, f: cost + h(n) });
      }
    }
  }
  return null;
}
