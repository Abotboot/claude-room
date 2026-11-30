import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../web/src/scene/layout';
import { C } from '../web/src/scene/palette';
import { CLASSIC_BOARD } from '../web/src/scene/Whiteboard';
import { DEFAULT_WORLD } from '../web/src/worlds/defaults';
import { DESK_LIP, deskRims, deskTop } from '../web/src/worlds/draw-furniture';
import { drawPerson } from '../web/src/worlds/draw-people';
import { deskProp } from '../web/src/worlds/draw-props';
import { drawRoomArt } from '../web/src/worlds/draw-room';
import { hazardTrim } from '../web/src/worlds/draw-signs';
import { PAINT } from '../web/src/worlds/figure-geometry';
import { WORLDS } from '../web/src/worlds/index';
import type { PersonLook } from '../web/src/worlds/people-look';
import { createPixels, get, halo, pixelHash, wedge } from '../web/src/worlds/pixels';
import { art, PLACES } from '../web/src/worlds/places';
import { DESK_PROPS, type World } from '../web/src/worlds/recipe';
import { alphaAt, rgbAt } from '../web/src/worlds/sheet';
import { checkRecipe } from '../web/src/worlds/validate';
import { readPng } from './helpers/png';

const world = (id: string) => WORLDS.find((w) => w.id === id)?.world as World;
const changed = (a: ReturnType<typeof createPixels>, fill: number) =>
  a.data.reduce((n, c) => n + (c === fill ? 0 : 1), 0);

describe('the new recipe settings', () => {
  it('default to how the office looked before', () => {
    expect(DEFAULT_WORLD.desks.rim).toBeNull();
    expect(DEFAULT_WORLD.desks.props).toEqual(['mug']);
    expect(DEFAULT_WORLD.window.light).toBe('sun');
    expect(DEFAULT_WORLD.window.beam).toBeNull();
    expect(DEFAULT_WORLD.machines.rack).toBe('metal');
    expect(DEFAULT_WORLD.board).toEqual({ frame: 0x9aa3ad, ...CLASSIC_BOARD });
    expect(CLASSIC_BOARD).toEqual({ surface: C.board, lines: C.boardLine, text: C.inkSoft });
  });

  it('read good values and palette names', () => {
    const { world: w, problems } = checkRecipe({
      id: 'try',
      name: 'Try',
      palette: { glow: '#00ffcc' },
      desks: { rim: 'glow', props: ['candle', 'tool'] },
      window: { light: 'neon', beam: '#ffd890' },
      machines: { rack: 'wood' },
      board: { surface: '#101820', lines: '#203040', text: 'glow' },
      extras: ['hazard-trim'],
    });
    expect(problems).toEqual([]);
    expect([w.desks.rim, w.desks.props]).toEqual([0x00ffcc, ['candle', 'tool']]);
    expect([w.window.light, w.window.beam, w.machines.rack]).toEqual(['neon', 0xffd890, 'wood']);
    expect(w.board).toEqual({
      frame: 0x9aa3ad,
      surface: 0x101820,
      lines: 0x203040,
      text: 0x00ffcc,
    });
    expect(w.extras).toEqual(['hazard-trim']);
  });

  it('turn mistakes into plain notes and fall back', () => {
    const { world: w, problems } = checkRecipe({
      id: 'try',
      name: 'Try',
      desks: { rim: 'glowing', props: ['mug', 'sofa'] },
      window: { light: 'moon', beam: 12 },
      machines: { rack: 'glass' },
    });
    expect(w.desks.rim).toBeNull();
    expect(w.desks.props).toEqual(['mug']);
    expect([w.window.light, w.window.beam, w.machines.rack]).toEqual(['sun', null, 'metal']);
    expect(problems).toHaveLength(5);
    expect(problems.join(' ')).toMatch(/desks\.props.*kept the good ones/);
  });
});

describe('desks', () => {
  it('draw every prop as a few pixels standing on the desk', () => {
    for (const prop of DESK_PROPS) {
      const p = createPixels(30, 20, 0x123456);
      deskProp(p, DEFAULT_WORLD, prop, 10, 15);
      const n = changed(p, 0x123456);
      expect(n, prop).toBeGreaterThan(6);
      for (let x = 0; x < 30; x++) expect(get(p, x, 16), prop).toBe(0x123456);
    }
  });

  it('give each desk the prop for its number, taken in turn', () => {
    const one = { ...DEFAULT_WORLD, desks: { ...DEFAULT_WORLD.desks, props: ['mug'] as const } };
    const two = {
      ...DEFAULT_WORLD,
      desks: { ...DEFAULT_WORLD.desks, props: ['mug', 'book'] as const },
    };
    expect(pixelHash(drawRoomArt(one, 'day'))).not.toBe(pixelHash(drawRoomArt(two, 'day')));
  });

  it('put the keyboard on the desk-top lip, inside the box drawn over seated people', () => {
    for (const d of LAYOUT.desks) {
      const top = deskTop(d);
      const front = art(d.front);
      expect(top.y + top.h).toBe(front.y + DESK_LIP);
    }
    const p = drawRoomArt(DEFAULT_WORLD, 'day');
    const d = LAYOUT.desks[0] as (typeof LAYOUT.desks)[number];
    const keys = get(p, Math.round(d.chair.x / 2) - 8, art(d.front).y + 1);
    expect(keys).not.toBe(DEFAULT_WORLD.desks.top);
  });

  it('keep a lit rim along the desk tops at night in the cyberpunk loft only', () => {
    const neon = world('cyberpunk-loft');
    const night = drawRoomArt(neon, 'night');
    for (const d of LAYOUT.desks) {
      const top = deskTop(d);
      expect(get(night, top.x + 3, top.y + top.h - 1)).toBe(neon.desks.rim);
    }
    const plain = createPixels(540, 405, 7);
    deskRims(plain, DEFAULT_WORLD);
    expect(changed(plain, 7)).toBe(0);
  });
});

describe('light', () => {
  it('pools a halo in stepped rings and leaves everything outside it alone', () => {
    const p = createPixels(40, 40, 0x202020);
    halo(p, 20, 20, 10, 0xffffff, 1);
    expect(get(p, 20, 20)).not.toBe(0x202020);
    expect(get(p, 2, 2)).toBe(0x202020);
    // The outer rings are dithered: some pixels there stay dark.
    const ring = [...Array(40).keys()].map((x) => get(p, x, 20 - 8));
    expect(ring.filter((c) => c === 0x202020).length).toBeGreaterThan(0);
  });

  it('spills monitor light as a widening wedge that fades out', () => {
    const p = createPixels(40, 12, 0x101010);
    wedge(p, 20, 2, 5, 6, 0xffffff, 1);
    expect(get(p, 20, 2)).not.toBe(0x101010);
    expect(get(p, 20, 1)).toBe(0x101010);
    expect(get(p, 20, 8)).toBe(0x101010);
    const lit = (y: number) => [...Array(40).keys()].filter((x) => get(p, x, y) !== 0x101010);
    expect(Math.max(...lit(2))).toBeLessThan(Math.max(...lit(4)) + 1);
  });

  it('throws neon bands, not a sunbeam, on the cyberpunk floor', () => {
    const neon = world('cyberpunk-loft');
    const sun = { ...neon, window: { ...neon.window, light: 'sun' as const } };
    expect(pixelHash(drawRoomArt(neon, 'day'))).not.toBe(pixelHash(drawRoomArt(sun, 'day')));
  });
});

describe('room parts that follow the world', () => {
  it('paints the board surface in the world colour', () => {
    for (const id of ['space-station', 'cozy-cabin', 'cyberpunk-loft']) {
      const w = world(id);
      const s = art(PLACES.boardSurface);
      const lit = {
        ...w,
        lighting: { ...w.lighting, day: { ...w.lighting.day, ambientStrength: 0 } },
      };
      expect(get(drawRoomArt(lit, 'day'), s.x + 10, s.y + 10)).toBe(w.board.surface);
    }
  });

  it('gives the cabin a wooden cabinet in place of the metal rack', () => {
    const cabin = world('cozy-cabin');
    expect(cabin.machines.rack).toBe('wood');
    const metal = { ...cabin, machines: { ...cabin.machines, rack: 'metal' as const } };
    expect(pixelHash(drawRoomArt(cabin, 'day'))).not.toBe(pixelHash(drawRoomArt(metal, 'day')));
  });

  it('runs warning stripes along the skirting board', () => {
    const p = createPixels(540, 405, 0);
    hazardTrim(p, world('space-station'));
    const wall = art(PLACES.wall);
    const row = [...Array(wall.w).keys()].map((x) => get(p, x, wall.h - 4));
    expect(new Set(row).size).toBe(2);
  });
});

describe('the space helmet', () => {
  it('is a rounded dome with a glint, not a box', () => {
    const agent = readPng('web/public/assets/sprites/agent-neutral.png');
    const mask = readPng('web/public/assets/sprites/agent-mask.png');
    const look: PersonLook = {
      kind: 'agent',
      skin: PAINT.skin,
      hair: PAINT.hair,
      hairStyle: 'short',
      bottom: PAINT.pants,
      pattern: 'plain',
      gear: 'helmet',
      accent: 0xf0c040,
      helperTop: PAINT.helperShirt,
    };
    const { body } = drawPerson(agent, mask, 48, look);
    // Idle frame: hair 8..23 from row 6, so the dome runs 6..25 from row 3.
    expect(alphaAt(body, 6, 3)).toBe(0);
    expect(alphaAt(body, 7, 3)).toBe(0);
    expect(alphaAt(body, 6, 4)).toBe(0);
    expect(alphaAt(body, 7, 4)).toBeGreaterThan(0);
    expect(rgbAt(body, 9, 4)).toBe(0xffffff);
  });
});
