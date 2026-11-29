import { describe, expect, it } from 'vitest';
import { BOARD } from '../web/src/scene/board';
import { BASE_ITEMS } from '../web/src/scene/hotspots';
import { LAYOUT, type Rect } from '../web/src/scene/layout';
import { THEMES } from '../web/src/scene/office-look';
import { ALIEN_BULBS, drawDecor } from '../web/src/worlds/draw-decor';
import { forest, stars } from '../web/src/worlds/draw-outside';
import { DESK_LIP } from '../web/src/worlds/draw-furniture';
import { drawRoom, drawRoomArt } from '../web/src/worlds/draw-room';
import { signBoxes, statusLeds } from '../web/src/worlds/draw-signs';
import { glassBox } from '../web/src/worlds/draw-window';
import { WORLDS } from '../web/src/worlds/index';
import { createPixels, get, pixelHash } from '../web/src/worlds/pixels';
import { art, EXTRA_PLACES, PLACES } from '../web/src/worlds/places';
import type { World } from '../web/src/worlds/recipe';
import { checkRecipe } from '../web/src/worlds/validate';
import { cozyCabin } from '../web/src/worlds/recipes/cozy-cabin';
import { cyberpunkLoft } from '../web/src/worlds/recipes/cyberpunk-loft';
import { spaceStation } from '../web/src/worlds/recipes/space-station';

const CANVAS: Rect = { x: 0, y: 0, w: LAYOUT.width, h: LAYOUT.height };
const inside = (r: Rect, o: Rect) =>
  r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h;
const drawn = WORLDS.flatMap((w) => (w.world ? [w.world] : []));
const item = (id: string) => BASE_ITEMS.find((i) => i.id === id)?.rect;

describe('the three starter worlds', () => {
  it('are registered after Classic, each validating without a single note', () => {
    expect(WORLDS.map((w) => w.id)).toEqual([
      'classic',
      'space-station',
      'cozy-cabin',
      'cyberpunk-loft',
    ]);
    for (const r of [spaceStation, cozyCabin, cyberpunkLoft])
      expect(checkRecipe(r).problems).toEqual([]);
  });

  it('render every time of day at the size of the painted office, each one different', () => {
    for (const w of drawn) {
      const hashes = THEMES.map((t) => {
        const p = drawRoom(w, t);
        expect([p.w, p.h]).toEqual([LAYOUT.width, LAYOUT.height]);
        return pixelHash(p);
      });
      expect(new Set(hashes).size).toBe(THEMES.length);
    }
  });

  it('keep desks, door, board and click areas inside the canvas, where Classic has them', () => {
    expect(PLACES.desks).toBe(LAYOUT.desks);
    expect(PLACES.door).toEqual(item('door'));
    expect(PLACES.board).toEqual(item('whiteboard'));
    expect(PLACES.boardSurface).toEqual(BOARD);
    for (const i of BASE_ITEMS) expect(inside(i.rect, CANVAS)).toBe(true);
    for (const d of LAYOUT.desks) {
      expect(inside(d.front, CANVAS)).toBe(true);
      expect(inside(d.screen, CANVAS)).toBe(true);
      // The chair (where the worker sits) is between the desk front's ends.
      expect(d.chair.x).toBeGreaterThan(d.front.x);
      expect(d.chair.x).toBeLessThan(d.front.x + d.front.w);
    }
    for (const r of [...Object.values(EXTRA_PLACES), ...signBoxes()])
      expect(inside(r, CANVAS)).toBe(true);
  });

  it('keep each monitor dark and each desk front solid in every world, so people line up', () => {
    for (const w of drawn) {
      const p = drawRoom(w, 'day');
      for (const d of LAYOUT.desks) {
        expect(get(p, d.screen.x + 4, d.screen.y + 4)).not.toBe(w.floor.base);
        expect(get(p, d.front.x + 4, d.front.y + DESK_LIP * 2 + 8)).toBe(w.desks.front);
      }
    }
  });
});

describe('what each starter world adds', () => {
  const world = (id: string) => drawn.find((w) => w.id === id) as World;

  it('the space station hovers its desks and grows glowing alien plants', () => {
    const s = world('space-station');
    expect([s.desks.style, s.plants.kind]).toEqual(['hover', 'alien']);
    const p = createPixels(540, 405);
    drawDecor(p, s);
    const plant = art(PLACES.plants[0] as Rect);
    const [bx, by] = ALIEN_BULBS[0] as readonly [number, number];
    const cx = plant.x + Math.floor(plant.w / 2);
    expect(get(p, cx + bx, plant.y + plant.h - 12 + by)).toBe(s.plants.glow);
    // Lights on the status panel, all inside it.
    for (const led of statusLeds())
      expect(inside({ ...led, w: 4, h: 4 }, EXTRA_PLACES.statusPanel)).toBe(true);
  });

  it('the planet turns through the day and the forest gets snow only at night', () => {
    const box = glassBox();
    const view = (fn: typeof stars, t: (typeof THEMES)[number]) => {
      const p = createPixels(540, 405);
      fn(p, box, t);
      return pixelHash(p);
    };
    expect(new Set(THEMES.map((t) => view(stars, t))).size).toBe(4);
    expect(new Set(THEMES.map((t) => view(forest, t))).size).toBe(4);
    // Flakes are the only pure-snow pixels after dark (the ground there is shaded).
    const flakes = (t: (typeof THEMES)[number]) => {
      const p = createPixels(540, 405);
      forest(p, box, t);
      return Array.from(p.data).filter((c) => c === 0xf4f8ff).length;
    };
    expect(flakes('night')).toBeGreaterThan(20);
    expect(flakes('evening')).toBe(0);
  });

  it('the cyberpunk loft keeps its neon bright at night', () => {
    const c = world('cyberpunk-loft');
    const p = drawRoomArt(c, 'night');
    const [big] = signBoxes().map(art);
    let tubes = 0;
    for (let y = big!.y; y < big!.y + big!.h; y++)
      for (let x = big!.x; x < big!.x + big!.w; x++) if (get(p, x, y) === c.signs.main) tubes++;
    expect(tubes).toBeGreaterThan(20);
  });

  it('turns an unknown desk style or plant kind into a note and the default', () => {
    const { world: w, problems } = checkRecipe({
      id: 'odd',
      name: 'Odd',
      desks: { style: 'floating' },
      plants: { kind: 'cactus' },
    });
    expect([w.desks.style, w.plants.kind]).toEqual(['legs', 'leafy']);
    expect(problems).toHaveLength(2);
  });
});
