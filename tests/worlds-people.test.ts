import { describe, expect, it } from 'vitest';
import { ANIMS } from '../web/src/scene/sprites';
import { DEFAULT_FIGURES } from '../web/src/worlds/defaults';
import { drawPerson } from '../web/src/worlds/draw-people';
import { frameGeometry, PAINT } from '../web/src/worlds/figure-geometry';
import { lookKey, personLook, type PersonLook } from '../web/src/worlds/people-look';
import type { Figures } from '../web/src/worlds/recipe';
import { cozyCabin as cabin } from '../web/src/worlds/recipes/cozy-cabin';
import { cyberpunkLoft as neon } from '../web/src/worlds/recipes/cyberpunk-loft';
import { spaceStation as station } from '../web/src/worlds/recipes/space-station';
import { alphaAt, FRAME_W, rgbAt, SHEET_COLS, type Sheet } from '../web/src/worlds/sheet';
import { checkRecipe } from '../web/src/worlds/validate';
import { readPng } from './helpers/png';

const SPRITES = 'web/public/assets/sprites/';
const agent = readPng(`${SPRITES}agent-neutral.png`);
const mask = readPng(`${SPRITES}agent-mask.png`);
const junior = readPng(`${SPRITES}junior.png`);
const hat = readPng(`${SPRITES}hat-crown.png`);
const ROWS = Object.keys(ANIMS).length;

const figures = (people: Record<string, unknown>): Figures => {
  const f = checkRecipe({ id: 'test', name: 'Test', people }).world.people.figures;
  if (!f) throw new Error('expected drawn people');
  return f;
};

const plain: PersonLook = {
  kind: 'agent',
  skin: PAINT.skin,
  hair: PAINT.hair,
  hairStyle: 'short',
  bottom: PAINT.pants,
  pattern: 'plain',
  gear: 'none',
  accent: 0xff0000,
  helperTop: PAINT.helperShirt,
};

const alphaCount = (s: Sheet): number => {
  let n = 0;
  for (let i = 3; i < s.rgba.length; i += 4) if ((s.rgba[i] ?? 0) > 0) n++;
  return n;
};
const same = (a: Sheet, b: Sheet): boolean =>
  a.w === b.w && a.h === b.h && a.rgba.every((v, i) => v === b.rgba[i]);

describe('the painted sheets drawn people start from', () => {
  it('use 32-wide frames, six to a row, one row per animation', () => {
    expect(agent.w).toBe(FRAME_W * SHEET_COLS);
    expect(agent.h).toBe(48 * ROWS);
    expect(junior.h).toBe(40 * ROWS);
    expect(mask.w).toBe(agent.w);
    expect(mask.h).toBe(agent.h);
  });

  it('find the hair, the eyes and the shirt of a front-facing frame', () => {
    const g = frameGeometry(agent, mask, 0, 0, FRAME_W, 48);
    expect(g.hair).toEqual({ x0: 8, y0: 6, x1: 23, y1: 15 });
    expect(g.eyeY).toBe(15);
    expect(g.shirt?.y0).toBeGreaterThan(18);
    const back = frameGeometry(agent, mask, 0, ANIMS.walk_up.row * 48, FRAME_W, 48);
    expect(back.eyeY).toBeNull();
    const empty = frameGeometry(agent, mask, FRAME_W * 5, 0, FRAME_W, 48);
    expect(empty.hair).toBeNull();
    expect(empty.shirt).toBeNull();
  });
});

describe('drawPerson', () => {
  it('keeps the exact sheet size and frame layout (so hats still line up)', () => {
    for (const gear of ['none', 'helmet', 'winter', 'neon'] as const) {
      const look = { ...plain, gear, hairStyle: 'bun' as const, pattern: 'check' as const };
      const out = drawPerson(agent, mask, 48, look);
      expect([out.body.w, out.body.h]).toEqual([agent.w, agent.h]);
      expect([out.mask?.w, out.mask?.h]).toEqual([mask.w, mask.h]);
      expect([hat.w, hat.h]).toEqual([out.body.w, out.body.h]);
      const helper = drawPerson(junior, null, 40, { ...look, kind: 'helper' });
      expect([helper.body.w, helper.body.h]).toEqual([junior.w, junior.h]);
      expect(helper.mask).toBeNull();
    }
  });

  it('changes nothing for a look that matches the painted person', () => {
    const out = drawPerson(agent, mask, 48, plain);
    expect(same(out.body, agent)).toBe(true);
    expect(out.mask && same(out.mask, mask)).toBe(true);
  });

  it('re-colours skin, hair and trousers and never touches the painted props', () => {
    const look = { ...plain, skin: 0x6b4428, hair: 0xd9b26a, bottom: 0x3a4a6a };
    const out = drawPerson(agent, mask, 48, look);
    expect(alphaCount(out.body)).toBe(alphaCount(agent));
    expect(rgbAt(out.body, 12, 13)).toBe(0x6b4428);
    expect(rgbAt(out.body, 12, 7)).toBe(0xd9b26a);
    expect(rgbAt(out.body, 12, 36)).toBe(0x3a4a6a);
    // The coffee cup in the coffee row stays as painted.
    const cupY = ANIMS.coffee.row * 48 + 27;
    expect(rgbAt(out.body, 24, cupY)).toBe(rgbAt(agent, 24, cupY));
  });

  it('draws each world gear onto the frames', () => {
    const helmet = drawPerson(agent, mask, 48, { ...plain, gear: 'helmet' });
    expect(alphaCount(helmet.body)).toBeGreaterThan(alphaCount(agent));
    expect(rgbAt(helmet.body, 12, 15)).not.toBe(PAINT.outline); // visor over the eyes
    const winter = drawPerson(agent, mask, 48, { ...plain, gear: 'winter', accent: 0xc43a3a });
    expect(rgbAt(winter.body, 12, 7)).toBe(0xc43a3a); // beanie over the hair
    expect(alphaCount(winter.mask as Sheet)).toBeLessThan(alphaCount(mask)); // scarf over the shirt
    const glow = drawPerson(agent, mask, 48, { ...plain, gear: 'neon', accent: 0x3fe0ff });
    expect(rgbAt(glow.body, 12, 15)).toBe(0x3fe0ff);
    expect(alphaCount(glow.mask as Sheet)).toBeLessThan(alphaCount(mask));
  });

  it('cuts the hair and prints the shirt', () => {
    const bun = drawPerson(agent, mask, 48, { ...plain, hairStyle: 'bun' });
    expect(alphaAt(bun.body, 16, 3)).toBe(255);
    expect(alphaAt(agent, 16, 3)).toBe(0);
    const long = drawPerson(agent, mask, 48, { ...plain, hairStyle: 'long' });
    expect(alphaCount(long.body)).toBeGreaterThan(alphaCount(agent));
    const buzz = drawPerson(agent, mask, 48, { ...plain, hairStyle: 'buzz', hair: 0x000000 });
    expect(rgbAt(buzz.body, 12, 7)).not.toBe(0x000000);
    for (const pattern of ['stripes', 'check', 'zip'] as const) {
      const out = drawPerson(agent, mask, 48, { ...plain, pattern });
      expect(same(out.mask as Sheet, mask)).toBe(false);
      const helper = drawPerson(junior, null, 40, { ...plain, kind: 'helper', pattern });
      expect(same(helper.body, junior)).toBe(false);
    }
  });

  it('gives helpers the world helper shirt', () => {
    const out = drawPerson(junior, null, 40, { ...plain, kind: 'helper', helperTop: 0xff00ff });
    let found = false;
    for (let y = 0; y < 40 && !found; y++)
      for (let x = 0; x < FRAME_W; x++) if (rgbAt(out.body, x, y) === 0xff00ff) found = true;
    expect(found).toBe(true);
  });

  it('draws the same pixels every time for the same agent', () => {
    const f = checkRecipe(neon).world.people.figures as Figures;
    const a = drawPerson(agent, mask, 48, personLook('agent-7', f, 'agent'));
    const b = drawPerson(agent, mask, 48, personLook('agent-7', f, 'agent'));
    expect(same(a.body, b.body)).toBe(true);
  });
});

describe('personLook', () => {
  it('is stable per agent id and varies across agents', () => {
    const f = figures({ gear: 'winter' });
    expect(personLook('a', f, 'agent')).toEqual(personLook('a', f, 'agent'));
    const keys = new Set(
      Array.from({ length: 40 }, (_, i) => lookKey(personLook(`agent-${i}`, f, 'agent'))),
    );
    expect(keys.size).toBeGreaterThan(10);
    const look = personLook('a', f, 'helper');
    expect(look.kind).toBe('helper');
    expect(f.skins).toContain(look.skin);
    expect(look.gear).toBe('winter');
  });
});

describe('the people part of a recipe', () => {
  it('keeps the painted people when there is no people part, or only shirts', () => {
    expect(checkRecipe({ id: 'a', name: 'A' }).world.people.figures).toBeNull();
    const shirts = checkRecipe({ id: 'a', name: 'A', people: { shirts: ['#112233'] } });
    expect(shirts.world.people).toEqual({ shirts: [0x112233], figures: null });
    expect(shirts.problems).toEqual([]);
  });

  it('fills a partly written people part from the defaults', () => {
    const f = figures({ gear: 'helmet', skins: ['#101010'] });
    expect(f).toEqual({ ...DEFAULT_FIGURES, gear: 'helmet', skins: [0x101010] });
  });

  it('gives every shipped world its own drawn people', () => {
    const gear = [cabin, station, neon].map((r) => checkRecipe(r).world.people.figures?.gear);
    expect(gear).toEqual(['winter', 'helmet', 'neon']);
  });

  it('turns mistakes into friendly notes', () => {
    const { world, problems } = checkRecipe({
      id: 'a',
      name: 'A',
      people: {
        gear: 'jetpack',
        hairStyles: ['short', 'mullet'],
        pattern: 'dots',
        helperTop: 'nope',
        skins: 'brown',
        hats: true,
      },
    });
    const f = world.people.figures as Figures;
    expect(f.gear).toBe('none');
    expect(f.hairStyles).toEqual(['short']);
    expect(f.pattern).toBe('plain');
    expect(f.helperTop).toBe(DEFAULT_FIGURES.helperTop);
    expect(f.skins).toEqual(DEFAULT_FIGURES.skins);
    expect(problems).toHaveLength(6);
    expect(problems.join('\n')).toMatch(/people\.hats: not something people have/);
    const bad = checkRecipe({ id: 'a', name: 'A', people: 'everyone' });
    expect(bad.world.people.figures).toBeNull();
    expect(bad.problems).toEqual(['people: should be a group of settings; using the default.']);
    const none = checkRecipe({ id: 'a', name: 'A', people: { hairStyles: ['x'] } });
    expect(none.world.people.figures?.hairStyles).toEqual(DEFAULT_FIGURES.hairStyles);
  });
});
