import { describe, expect, it } from 'vitest';
import { BASE_ITEMS } from '../web/src/scene/hotspots';
import { LAYOUT } from '../web/src/scene/layout';
import { THEMES } from '../web/src/scene/office-look';
import { DEFAULT_WORLD } from '../web/src/worlds/defaults';
import { DESK_LIP } from '../web/src/worlds/draw-furniture';
import { drawRoom, drawRoomArt } from '../web/src/worlds/draw-room';
import { seeded } from '../web/src/worlds/draw-window';
import { bulbs, hearth, screens, steamVents } from '../web/src/worlds/extras';
import { WORLDS } from '../web/src/worlds/index';
import {
  bayer,
  bevel,
  createPixels,
  get,
  glow,
  gradient,
  highlight,
  mix,
  multiply,
  outline,
  pixelHash,
  rect,
  screen,
  shade,
  toRgba,
  upscale2,
} from '../web/src/worlds/pixels';
import { art, EXTRA_PLACES, PLACES } from '../web/src/worlds/places';
import type { World } from '../web/src/worlds/recipe';
import { checkRecipe } from '../web/src/worlds/validate';

const drawn = WORLDS.flatMap((w) => (w.world ? [w.world] : []));
const inside = (r: { x: number; y: number; w: number; h: number }, o: typeof r) =>
  r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h;

describe('pixel toolkit', () => {
  it('mixes, shades and lights colours', () => {
    expect(mix(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mix(0x102030, 0x405060, 0)).toBe(0x102030);
    expect(mix(0x102030, 0x405060, 2)).toBe(0x405060);
    expect(shade(0x808080, 1)).toBe(0);
    expect(highlight(0x808080, 1)).toBe(0xffffff);
    expect(multiply(0xff8040, 0x808080)).toBe(0x804020);
    expect(screen(0x000000, 0x123456)).toBe(0x123456);
    expect(screen(0xffffff, 0x123456)).toBe(0xffffff);
  });

  it('fills, outlines and clips to the buffer', () => {
    const p = createPixels(8, 6, 1);
    rect(p, -2, -2, 4, 4, 7);
    expect(get(p, 0, 0)).toBe(7);
    expect(get(p, 1, 1)).toBe(7);
    expect(get(p, 2, 2)).toBe(1);
    expect(get(p, 99, 99)).toBe(0);
    outline(p, 2, 1, 5, 4, 9);
    expect([get(p, 2, 1), get(p, 6, 4), get(p, 4, 2)]).toEqual([9, 9, 1]);
    bevel(p, 1, 1, 4, 3, 0x808080, 0x111111);
    expect(get(p, 2, 1)).toBe(highlight(0x808080, 0.25));
    expect(get(p, 0, 0)).toBe(0x111111);
  });

  it('dithers a gradient between its two ends only', () => {
    const p = createPixels(4, 32);
    gradient(p, 0, 0, 4, 32, 0x000000, 0xffffff);
    expect(get(p, 0, 0)).toBe(0);
    const levels = new Set(p.data);
    expect(levels.size).toBeGreaterThan(3);
    expect(levels.size).toBeLessThanOrEqual(7);
    expect(bayer(0, 0)).toBe(0);
    expect(bayer(4, 4)).toBe(0);
  });

  it('glows brightest in the middle and leaves the far corners alone', () => {
    const p = createPixels(21, 21, 0x202020);
    glow(p, 10, 10, 8, 0xffcc66, 1);
    expect(get(p, 10, 10)).not.toBe(0x202020);
    expect(get(p, 0, 0)).toBe(0x202020);
    glow(p, 10, 10, 8, 0xffcc66, 0);
    glow(p, 10, 10, 0, 0xffcc66, 1);
  });

  it('upscales each pixel into a 2×2 block and hashes the same picture the same way', () => {
    const p = createPixels(2, 1);
    rect(p, 1, 0, 1, 1, 0xabcdef);
    const big = upscale2(p);
    expect([big.w, big.h]).toEqual([4, 2]);
    expect([get(big, 2, 0), get(big, 3, 1), get(big, 1, 1)]).toEqual([0xabcdef, 0xabcdef, 0]);
    expect(pixelHash(big)).toBe(pixelHash(upscale2(p)));
    expect(pixelHash(big)).not.toBe(pixelHash(p));
    expect([...toRgba(p).slice(4)]).toEqual([0xab, 0xcd, 0xef, 255]);
  });

  it('draws the same random scene for the same seed', () => {
    const a = seeded(3);
    const b = seeded(3);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});

describe('drawRoom', () => {
  it('is 1080×810, the size of the painted office', () => {
    const p = drawRoom(DEFAULT_WORLD, 'day');
    expect([p.w, p.h]).toEqual([LAYOUT.width, LAYOUT.height]);
  });

  it('is deterministic: the same world and time of day give the same pixels', () => {
    for (const w of drawn)
      for (const t of THEMES)
        expect(pixelHash(drawRoomArt(w, t))).toBe(pixelHash(drawRoomArt(w, t)));
  });

  it('looks different at each time of day and in each world', () => {
    const hashes = drawn.flatMap((w) => THEMES.map((t) => pixelHash(drawRoomArt(w, t))));
    expect(new Set(hashes).size).toBe(hashes.length);
  });

  it('is crisp 2x pixel art: every 2×2 block is one colour', () => {
    const p = drawRoom(drawn[0] as World, 'night');
    for (let y = 0; y < p.h; y += 2)
      for (let x = 0; x < p.w; x += 7 * 2) {
        const c = get(p, x, y);
        expect([get(p, x + 1, y), get(p, x, y + 1), get(p, x + 1, y + 1)]).toEqual([c, c, c]);
      }
  });

  it('draws even a half-written world', () => {
    const { world } = checkRecipe({ id: 'half', name: 'Half', floor: { pattern: 'tiles' } });
    for (const t of THEMES) expect(drawRoomArt(world, t).data.length).toBe(540 * 405);
  });

  it('draws every pattern, view and extra', () => {
    const kinds: Array<Partial<World>> = [
      {
        wall: { ...DEFAULT_WORLD.wall, pattern: 'planks' },
        floor: { ...DEFAULT_WORLD.floor, pattern: 'carpet' },
      },
      {
        wall: { ...DEFAULT_WORLD.wall, pattern: 'neon-grid' },
        floor: { ...DEFAULT_WORLD.floor, pattern: 'grid' },
      },
      {
        wall: { ...DEFAULT_WORLD.wall, pattern: 'plain' },
        rug: { ...DEFAULT_WORLD.rug, pattern: 'plain' },
      },
      { extras: ['steam', 'floating-screens', 'fireplace-glow', 'blinking-lights'] },
    ];
    const hashes = kinds.map((k) => pixelHash(drawRoomArt({ ...DEFAULT_WORLD, ...k }, 'evening')));
    expect(new Set([...hashes, pixelHash(drawRoomArt(DEFAULT_WORLD, 'evening'))]).size).toBe(5);
  });
});

describe('drawn worlds line up with the office', () => {
  const day = (w: World) =>
    drawRoom(
      {
        ...w,
        lighting: {
          ...w.lighting,
          day: { ambient: 0xffffff, ambientStrength: 0, lampGlow: 0, windowLight: 0, shadow: 0 },
        },
      },
      'day',
    );

  it('keeps every desk front an opaque panel in the desk colour, under the desk-top lip', () => {
    for (const w of drawn) {
      const p = day(w);
      for (const d of LAYOUT.desks) {
        // The lip (the front of the desk top) is solid too: it covers the worker's lap.
        expect(get(p, d.front.x + 4, d.front.y + 2)).not.toBe(w.floor.base);
        const midY = d.front.y + DESK_LIP * 2 + 8;
        expect(get(p, d.front.x + 4, midY)).toBe(w.desks.front);
        expect(get(p, d.front.x + d.front.w - 4, midY)).toBe(w.desks.front);
      }
    }
  });

  it('leaves each monitor screen dark for the code to draw on', () => {
    const p = day(DEFAULT_WORLD);
    for (const d of LAYOUT.desks) expect(get(p, d.screen.x + 4, d.screen.y + 4)).toBe(0x181e26);
  });

  it('shows the sky through the window panes', () => {
    for (const w of drawn) {
      const p = day(w);
      const [top, bottom] = w.window.sky.day;
      const sky = new Set(Array.from({ length: 7 }, (_, k) => mix(top, bottom, k / 6)));
      let seen = 0;
      let all = 0;
      for (const pane of PLACES.panes)
        for (let y = pane.y; y < pane.y + pane.h; y += 2)
          for (let x = pane.x; x < pane.x + pane.w; x += 2, all++)
            if (sky.has(get(p, x, y))) seen++;
      expect(seen / all).toBeGreaterThan(0.3);
    }
  });

  it('takes every place from the office geometry', () => {
    expect(PLACES.door).toEqual(BASE_ITEMS.find((i) => i.id === 'door')?.rect);
    expect(PLACES.desks).toBe(LAYOUT.desks);
    expect(art(PLACES.room)).toEqual({ x: 0, y: 0, w: 540, h: 405 });
    for (const r of Object.values(EXTRA_PLACES)) expect(inside(r, PLACES.room)).toBe(true);
  });

  it('puts the extras inside their places', () => {
    for (const b of bulbs()) expect((b.x % 2) + (b.x >= EXTRA_PLACES.lights.x ? 0 : 1)).toBe(0);
    for (const s of screens()) expect(inside(s, EXTRA_PLACES.screens)).toBe(true);
    expect(inside(hearth(), EXTRA_PLACES.fireplace)).toBe(true);
    for (const v of steamVents()) expect(v.y).toBeLessThan(EXTRA_PLACES.radiator.y);
  });
});
