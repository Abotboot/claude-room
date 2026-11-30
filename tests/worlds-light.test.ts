import { describe, expect, it } from 'vitest';
import { rackWoodFor } from '../web/src/scene/GithubProps';
import { DEFAULT_WORLD } from '../web/src/worlds/defaults';
import { bossLamp, bossTop } from '../web/src/worlds/draw-boss';
import { onGlobe } from '../web/src/worlds/draw-fixtures';
import { drawRoomArt } from '../web/src/worlds/draw-room';
import { lampPool, lightPools, shadowPass } from '../web/src/worlds/draw-shadow';
import { WORLDS } from '../web/src/worlds/index';
import { createPixels, get, pixelHash } from '../web/src/worlds/pixels';
import { art, PLACES } from '../web/src/worlds/places';
import type { Lighting, World } from '../web/src/worlds/recipe';
import { checkRecipe } from '../web/src/worlds/validate';

const world = (id: string) => WORLDS.find((w) => w.id === id)?.world as World;
const drawn = WORLDS.flatMap((w) => (w.world ? [w.world] : []));
const luma = (c: number) => ((c >> 16) & 0xff) * 0.3 + ((c >> 8) & 0xff) * 0.59 + (c & 0xff) * 0.11;
/** Average brightness of a box of art pixels. */
const meanLuma = (
  p: ReturnType<typeof drawRoomArt>,
  x: number,
  y: number,
  w: number,
  h: number,
) => {
  let sum = 0;
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) sum += luma(get(p, xx, yy));
  return sum / (w * h);
};

describe('night and evening shadow', () => {
  const dark: Lighting = {
    ambient: 0x283060,
    ambientStrength: 0,
    lampGlow: 0,
    windowLight: 0,
    shadow: 0.4,
  };

  it('darkens the floor far from any light by about the shadow amount', () => {
    const p = createPixels(540, 405, 0x808080);
    shadowPass(p, DEFAULT_WORLD, dark);
    // Bottom-left corner of the floor: no lamp, desk or fire near it.
    const drop = 1 - luma(get(p, 12, 395)) / luma(0x808080);
    expect(drop).toBeGreaterThan(0.3);
    expect(drop).toBeLessThan(0.5);
  });

  it('leaves the middle of each pool of light untouched', () => {
    const p = createPixels(540, 405, 0x808080);
    shadowPass(p, DEFAULT_WORLD, dark);
    for (const pool of lightPools(DEFAULT_WORLD)) expect(get(p, pool.x, pool.y)).toBe(0x808080);
  });

  it('does nothing by day', () => {
    const p = createPixels(540, 405, 0x808080);
    shadowPass(p, DEFAULT_WORLD, { ...dark, shadow: 0 });
    expect(p.data.every((c) => c === 0x808080)).toBe(true);
  });

  it('every drawn world is clearly darker at night, and darker in the evening than by day', () => {
    for (const w of drawn) {
      const room = art(PLACES.room);
      const at = (t: 'day' | 'evening' | 'night') =>
        meanLuma(drawRoomArt(w, t), 0, art(PLACES.wall).h, room.w, room.h - art(PLACES.wall).h);
      expect(at('night')).toBeLessThan(at('day') * 0.75);
      expect(at('evening')).toBeLessThan(at('day'));
      expect(w.lighting.night.shadow).toBeGreaterThanOrEqual(0.35);
      expect(w.lighting.evening.shadow).toBeGreaterThan(0);
    }
  });

  it('morning looks different from day in every drawn world', () => {
    for (const w of drawn)
      expect(pixelHash(drawRoomArt(w, 'morning'))).not.toBe(pixelHash(drawRoomArt(w, 'day')));
  });

  it('a lit lamp keeps its pole visible over its glow', () => {
    for (const w of drawn) {
      const p = drawRoomArt(w, 'night');
      const box = art(PLACES.lamps[0] as (typeof PLACES.lamps)[number]);
      const pool = lampPool(PLACES.lamps[0] as (typeof PLACES.lamps)[number]);
      // Half way down the pole: the pole colour (or its lit edge), not glow.
      const mid = box.y + Math.floor(box.h / 2);
      expect([pool.x - 1, pool.x].map((x) => get(p, x, mid))).toContain(w.lamps.pole);
    }
  });

  it('reads and checks the shadow setting', () => {
    const good = checkRecipe({ id: 'a', name: 'A', lighting: { night: { shadow: 0.3 } } });
    expect(good.world.lighting.night.shadow).toBe(0.3);
    const bad = checkRecipe({ id: 'b', name: 'B', lighting: { night: { shadow: 2 } } });
    expect(bad.world.lighting.night.shadow).toBe(DEFAULT_WORLD.lighting.night.shadow);
    expect(bad.problems.join(' ')).toMatch(/lighting\.night\.shadow/);
  });
});

describe('chairs, monitors, the rug and the boss desk', () => {
  it('reads chair edges, monitor edges and standby colours, none by default', () => {
    expect(DEFAULT_WORLD.chairs.edge).toBeNull();
    expect(DEFAULT_WORLD.monitors).toMatchObject({ edge: null, standby: null });
    const { world: w, problems } = checkRecipe({
      id: 'c',
      name: 'C',
      chairs: { edge: '#00ffff' },
      monitors: { edge: '#ff00ff', standby: '#102030' },
    });
    expect(problems).toEqual([]);
    expect(w.chairs.edge).toBe(0x00ffff);
    expect(w.monitors).toMatchObject({ edge: 0xff00ff, standby: 0x102030 });
  });

  it('draws the monitor edge and the standby screen', () => {
    const w = world('space-station');
    const p = drawRoomArt(
      { ...w, lighting: { ...w.lighting, day: DEFAULT_WORLD.lighting.day } },
      'day',
    );
    const s = art((PLACES.desks[0] as (typeof PLACES.desks)[number]).screen);
    expect(get(p, s.x - 2, s.y + 4)).toBe(w.monitors.edge);
    expect(get(p, s.x + 4, s.y + 4)).toBe(w.monitors.standby);
  });

  it('draws the deck-plate rug with a striped edge, ending above the first chair backs', () => {
    const w = world('space-station');
    expect(w.rug.pattern).toBe('deck');
    const r = art(PLACES.rug);
    const chairTop = Math.min(
      ...PLACES.desks.slice(0, 3).map((d) => Math.round(d.chair.y / 2) - 21),
    );
    expect(r.y + r.h).toBeLessThan(chairTop);
    const p = drawRoomArt(
      { ...w, lighting: { ...w.lighting, day: DEFAULT_WORLD.lighting.day } },
      'day',
    );
    const edge = new Set([0, 1, 2, 3, 4, 5].map((i) => get(p, r.x + i, r.y + 1)));
    expect(edge.size).toBeGreaterThan(1);
  });

  it('puts a lamp, a screen and a prop on the boss desk', () => {
    for (const w of drawn) {
      const plain = { ...w, desks: { ...w.desks, props: [] } };
      expect(pixelHash(drawRoomArt(w, 'day'))).not.toBe(pixelHash(drawRoomArt(plain, 'day')));
      const t = bossTop();
      const l = bossLamp();
      expect(l.x).toBeGreaterThan(t.x);
      expect(l.x).toBeLessThan(t.x + t.w);
    }
  });

  it('keeps the globe out of the window light', () => {
    const g = art(PLACES.globe);
    expect(onGlobe(g.x + Math.floor(g.w / 2), g.y + 9)).toBe(true);
    expect(onGlobe(g.x - 20, g.y + 9)).toBe(false);
  });

  it('dresses the GitHub rack as a wooden chest only in a wooden world', () => {
    expect(rackWoodFor(null)).toBeNull();
    expect(rackWoodFor(world('space-station'))).toBeNull();
    const cabin = world('cozy-cabin');
    expect(rackWoodFor(cabin)).toEqual({ wood: cabin.shelves.wood, handle: cabin.door.handle });
  });
});
