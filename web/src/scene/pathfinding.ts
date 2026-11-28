import type { Tile } from './layout';

const DIRS: readonly Tile[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/** Minimal binary heap keyed by f-score. */
class Heap {
  private readonly items: Array<{ k: number; f: number }> = [];
  get size(): number {
    return this.items.length;
  }
  push(k: number, f: number): void {
    const a = this.items;
    a.push({ k, f });
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((a[parent] as { f: number }).f <= f) break;
      [a[i], a[parent]] = [a[parent] as { k: number; f: number }, a[i] as { k: number; f: number }];
      i = parent;
    }
  }
  pop(): number {
    const a = this.items;
    const top = a[0] as { k: number };
    const last = a.pop() as { k: number; f: number };
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && (a[l] as { f: number }).f < (a[m] as { f: number }).f) m = l;
        if (r < a.length && (a[r] as { f: number }).f < (a[m] as { f: number }).f) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m] as { k: number; f: number }, a[i] as { k: number; f: number }];
        i = m;
      }
    }
    return top.k;
  }
}

/** A* on a 4-connected grid. Returns tiles from start (exclusive) to goal (inclusive), or null. */
export function findPath(
  grid: readonly (readonly boolean[])[],
  start: Tile,
  goal: Tile,
): Tile[] | null {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const ok = (x: number, y: number) => grid[y]?.[x] === true;
  if (!ok(goal.x, goal.y)) return null;
  if (start.x === goal.x && start.y === goal.y) return [];
  const key = (x: number, y: number) => y * cols + x;
  const h = (x: number, y: number) => Math.abs(x - goal.x) + Math.abs(y - goal.y);
  const g = new Float64Array(rows * cols).fill(Infinity);
  const from = new Int32Array(rows * cols).fill(-1);
  const startK = key(start.x, start.y);
  const goalK = key(goal.x, goal.y);
  g[startK] = 0;
  const open = new Heap();
  open.push(startK, h(start.x, start.y));
  while (open.size > 0) {
    const k = open.pop();
    if (k === goalK) {
      const path: Tile[] = [];
      for (let c = k; c !== startK && c !== -1; c = from[c] as number)
        path.unshift({ x: c % cols, y: Math.floor(c / cols) });
      return path;
    }
    const x = k % cols;
    const y = Math.floor(k / cols);
    for (const d of DIRS) {
      const nx = x + d.x;
      const ny = y + d.y;
      if (!ok(nx, ny)) continue;
      const nk = key(nx, ny);
      const cost = (g[k] as number) + 1;
      if (cost < (g[nk] as number)) {
        g[nk] = cost;
        from[nk] = k;
        open.push(nk, cost + h(nx, ny));
      }
    }
  }
  return null;
}
