import { describe, expect, it } from 'vitest';
import { THEMES } from '../web/src/scene/office-look';
import { SHIRTS } from '../web/src/scene/palette';
import { DEFAULT_LIGHTING, DEFAULT_WORLD } from '../web/src/worlds/defaults';
import { lightingFor } from '../web/src/worlds/draw-light';
import { buildRegistry, CLASSIC, pickWorld, worldById, WORLDS } from '../web/src/worlds/index';
import { cozyCabin as cabin } from '../web/src/worlds/recipes/cozy-cabin';
import { cyberpunkLoft as neon } from '../web/src/worlds/recipes/cyberpunk-loft';
import { spaceStation as station } from '../web/src/worlds/recipes/space-station';
import { checkRecipe, parseColour } from '../web/src/worlds/validate';

describe('parseColour', () => {
  it('reads #rrggbb and palette names, and nothing else', () => {
    expect(parseColour('#ff8000')).toBe(0xff8000);
    expect(parseColour('wood', { wood: '#8a5a36' })).toBe(0x8a5a36);
    expect(parseColour('wood')).toBeNull();
    expect(parseColour('#fff')).toBeNull();
    expect(parseColour(0xff0000)).toBeNull();
    expect(parseColour('bad', { bad: 'red' })).toBeNull();
  });
});

describe('checkRecipe', () => {
  it('accepts every shipped world without a single problem', () => {
    for (const r of [cabin, station, neon]) expect(checkRecipe(r).problems).toEqual([]);
    expect(WORLDS.map((w) => w.id)).toEqual([
      CLASSIC,
      'space-station',
      'cozy-cabin',
      'cyberpunk-loft',
    ]);
  });

  it('resolves palette names to colours', () => {
    const { world } = checkRecipe(cabin);
    expect(world.wall.base).toBe(0xa8693c);
    expect(world.wall.pattern).toBe('logs');
    expect(world.window.outside).toBe('forest-snow');
    expect(world.extras).toEqual(['fireplace-glow', 'blinking-lights']);
  });

  it('fills a half-written world from the defaults', () => {
    const { world, problems } = checkRecipe({
      id: 'tiny',
      name: 'Tiny',
      wall: { base: '#102030' },
    });
    expect(problems).toEqual([]);
    expect(world.id).toBe('tiny');
    expect(world.wall).toEqual({ ...DEFAULT_WORLD.wall, base: 0x102030 });
    expect(world.floor).toEqual(DEFAULT_WORLD.floor);
    expect(world.window).toEqual(DEFAULT_WORLD.window);
    expect(world.people.shirts).toEqual(SHIRTS);
    expect(world.lighting).toEqual(DEFAULT_LIGHTING);
  });

  it('turns every mistake into a friendly note and falls back', () => {
    const { world, problems } = checkRecipe({
      id: 'Bad ID!',
      name: '',
      palette: { ok: '#010203', nope: 'blue' },
      wall: { pattern: 'wallpaper', base: 'ok', glitter: true },
      floor: 'shiny',
      shelves: { books: ['#ff0000', 'nope'] },
      rug: { base: 42 },
      people: { shirts: 'red' },
      window: { outside: 'ocean', frame: '#zzzzzz', sky: { night: ['#000000'] } },
      extras: ['steam', 'dragons', 'steam'],
      lighting: {
        night: { ambientStrength: 3, lampGlow: 'bright', ambient: 'nope' },
        day: 'sunny',
      },
      roof: {},
    });
    expect(world.id).toBe(DEFAULT_WORLD.id);
    expect(world.name).toBe(DEFAULT_WORLD.id);
    expect(world.wall.pattern).toBe(DEFAULT_WORLD.wall.pattern);
    expect(world.wall.base).toBe(0x010203);
    expect(world.floor).toEqual(DEFAULT_WORLD.floor);
    expect(world.shelves.books).toEqual([0xff0000]);
    expect(world.rug.base).toBe(DEFAULT_WORLD.rug.base);
    expect(world.people.shirts).toEqual(DEFAULT_WORLD.people.shirts);
    expect(world.window.outside).toBe('city');
    expect(world.window.frame).toBe(DEFAULT_WORLD.window.frame);
    expect(world.window.sky.night).toEqual(DEFAULT_WORLD.window.sky.night);
    expect(world.extras).toEqual(['steam']);
    expect(world.lighting.night).toEqual(DEFAULT_LIGHTING.night);
    expect(world.lighting.day).toEqual(DEFAULT_LIGHTING.day);
    const text = problems.join('\n');
    for (const bit of [
      'id:',
      'name:',
      'palette.nope',
      'wall.pattern',
      'wall.glitter',
      'floor: should be a group',
      'shelves.books',
      'rug.base',
      'people.shirts',
      'window.outside',
      'window.frame',
      'window.sky.night',
      '"dragons"',
      'lighting.night.ambientStrength',
      'lighting.night.lampGlow',
      'lighting.night.ambient',
      'roof: not a part',
    ])
      expect(text).toContain(bit);
    expect(problems.every((p) => p.length < 160)).toBe(true);
  });

  it('draws the default world for something that is not a recipe at all', () => {
    for (const raw of [null, 'cabin', 42, []]) {
      const { world, problems } = checkRecipe(raw);
      expect(world).toBe(DEFAULT_WORLD);
      expect(problems).toHaveLength(1);
    }
  });

  it('ignores a palette or lighting or extras of the wrong shape', () => {
    const { world, problems } = checkRecipe({
      id: 'x',
      name: 'X',
      palette: 'warm',
      lighting: 'dark',
      extras: 'steam',
      window: 'big',
    });
    expect(world.lighting).toEqual(DEFAULT_LIGHTING);
    expect(world.extras).toEqual([]);
    expect(world.window).toEqual(DEFAULT_WORLD.window);
    expect(problems).toHaveLength(4);
  });
});

describe('lighting table', () => {
  it('has all four times of day, darkest at night', () => {
    expect(Object.keys(DEFAULT_LIGHTING)).toEqual([...THEMES]);
    expect(DEFAULT_LIGHTING.night.ambientStrength).toBeGreaterThan(
      DEFAULT_LIGHTING.day.ambientStrength,
    );
    expect(DEFAULT_LIGHTING.night.lampGlow).toBeGreaterThan(DEFAULT_LIGHTING.morning.lampGlow);
    expect(DEFAULT_LIGHTING.day.windowLight).toBeGreaterThan(DEFAULT_LIGHTING.night.windowLight);
  });

  it('lets a recipe change one time of day and keeps the rest', () => {
    const { world } = checkRecipe({ id: 'l', name: 'L', lighting: { evening: { lampGlow: 1 } } });
    expect(lightingFor(world, 'evening')).toEqual({ ...DEFAULT_LIGHTING.evening, lampGlow: 1 });
    expect(lightingFor(world, 'night')).toEqual(DEFAULT_LIGHTING.night);
  });
});

describe('world registry', () => {
  it('starts with Classic (the painted office) and has unique ids', () => {
    expect(WORLDS[0]).toEqual({ id: CLASSIC, name: 'Classic', world: null });
    expect(new Set(WORLDS.map((w) => w.id)).size).toBe(WORLDS.length);
    expect(WORLDS.length).toBeGreaterThan(1);
  });

  it('leaves out a recipe whose id is taken', () => {
    const reg = buildRegistry([cabin, { ...cabin, name: 'Copy' }, { id: 'classic', name: 'No' }]);
    expect(reg.map((w) => w.name)).toEqual(['Classic', 'Cozy cabin']);
  });

  it('falls back to Classic for an unknown id', () => {
    expect(worldById('nope').id).toBe(CLASSIC);
    expect(worldById(null).id).toBe(CLASSIC);
    expect(worldById('cozy-cabin').world?.name).toBe('Cozy cabin');
  });

  it('lets ?world= win over the saved world, unless it is unknown', () => {
    expect(pickWorld('?world=space-station', 'cozy-cabin').id).toBe('space-station');
    expect(pickWorld('?world=moon', 'cozy-cabin').id).toBe('cozy-cabin');
    expect(pickWorld('', 'cyberpunk-loft').id).toBe('cyberpunk-loft');
    expect(pickWorld('', null).id).toBe(CLASSIC);
  });
});
