/** Office floor plan in tile units. Pure data, no rendering. */
export interface Tile {
  readonly x: number;
  readonly y: number;
}

export interface Rect extends Tile {
  readonly w: number;
  readonly h: number;
}

export interface Layout {
  readonly cols: number;
  readonly rows: number;
  readonly tile: number;
  readonly wallRows: number;
  readonly obstacles: readonly Rect[];
  readonly desks: readonly { desk: Rect; seat: Tile }[];
  readonly boss: { desk: Rect; chair: Tile };
  readonly queue: readonly Tile[];
  readonly door: Tile;
  readonly spots: Readonly<Record<SpotKind, readonly Tile[]>>;
  readonly props: Readonly<Record<PropKind, Rect>>;
}

export type SpotKind =
  'bookshelf' | 'terminal' | 'window' | 'whiteboard' | 'coffee' | 'sofa' | 'lounge';
export type PropKind =
  'bookshelf' | 'rack' | 'window' | 'whiteboard' | 'coffee' | 'sofa' | 'plantA' | 'plantB';

const DESK_XS = [3, 8, 13, 18];
const DESK_ROWS = [8, 12];

const desks = DESK_ROWS.flatMap((y) =>
  DESK_XS.map((x) => ({ desk: { x, y, w: 2, h: 1 }, seat: { x, y: y + 1 } })),
);

const props: Layout['props'] = {
  whiteboard: { x: 2, y: 0, w: 4, h: 2 },
  window: { x: 17, y: 0, w: 4, h: 2 },
  bookshelf: { x: 23, y: 2, w: 3, h: 1 },
  rack: { x: 26, y: 5, w: 1, h: 3 },
  coffee: { x: 26, y: 10, w: 1, h: 1 },
  sofa: { x: 22, y: 14, w: 3, h: 1 },
  plantA: { x: 1, y: 2, w: 1, h: 1 },
  plantB: { x: 26, y: 14, w: 1, h: 1 },
};

const boss = { desk: { x: 12, y: 3, w: 4, h: 1 }, chair: { x: 13, y: 2 } };

export const LAYOUT: Layout = {
  cols: 28,
  rows: 16,
  tile: 32,
  wallRows: 2,
  desks,
  boss,
  door: { x: 0, y: 12 },
  queue: [
    { x: 13, y: 5 },
    { x: 14, y: 5 },
    { x: 12, y: 5 },
    { x: 15, y: 5 },
    { x: 13, y: 6 },
    { x: 14, y: 6 },
    { x: 12, y: 6 },
    { x: 15, y: 6 },
  ],
  spots: {
    bookshelf: [
      { x: 23, y: 3 },
      { x: 24, y: 3 },
      { x: 25, y: 3 },
    ],
    terminal: [
      { x: 25, y: 5 },
      { x: 25, y: 6 },
      { x: 25, y: 7 },
    ],
    window: [
      { x: 17, y: 2 },
      { x: 18, y: 2 },
      { x: 19, y: 2 },
      { x: 20, y: 2 },
    ],
    whiteboard: [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
      { x: 2, y: 2 },
      { x: 5, y: 2 },
    ],
    coffee: [
      { x: 25, y: 10 },
      { x: 25, y: 11 },
      { x: 24, y: 10 },
    ],
    sofa: [
      { x: 22, y: 13 },
      { x: 23, y: 13 },
      { x: 24, y: 13 },
    ],
    lounge: [
      { x: 21, y: 9 },
      { x: 22, y: 9 },
      { x: 21, y: 10 },
      { x: 22, y: 10 },
      { x: 21, y: 11 },
      { x: 22, y: 11 },
    ],
  },
  props,
  obstacles: [
    ...desks.map((d) => d.desk),
    boss.desk,
    props.bookshelf,
    props.rack,
    props.coffee,
    props.sofa,
    props.plantA,
    props.plantB,
  ],
};

export function walkableGrid(layout: Layout): boolean[][] {
  const grid = Array.from({ length: layout.rows }, (_, y) =>
    Array.from({ length: layout.cols }, () => y >= layout.wallRows),
  );
  for (const r of layout.obstacles)
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) {
        const row = grid[y];
        if (row) row[x] = false;
      }
  const doorRow = grid[layout.door.y];
  if (doorRow) doorRow[layout.door.x] = true;
  return grid;
}
