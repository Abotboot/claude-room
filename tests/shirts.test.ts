import { describe, expect, it } from 'vitest';
import { hash, pickBy, SHIRTS } from '../web/src/scene/palette';
import { assignShirts, pickShirt, ShirtPicker } from '../web/src/scene/shirts';
import { WORLDS } from '../web/src/worlds/index';

const PROJECTS = ['shop', 'api', 'mobile-app', 'web', 'docs', 'infra', 'billing', 'search'];
const DRAWN = WORLDS.filter((w) => w.world !== null);

describe('pickShirt', () => {
  it('keeps the colour a project hashes to while nobody else wears it', () => {
    const { index } = pickShirt(SHIRTS.length, new Map(), 'shop');
    expect(index).toBe(hash('shop') % SHIRTS.length);
  });

  it('moves on to the next free colour when the hashed one is taken', () => {
    // 'shop' and 'api' hash to the same colour with six shirts.
    expect(hash('shop') % 6).toBe(hash('api') % 6);
    const first = pickShirt(6, new Map(), 'shop');
    const second = pickShirt(6, first.taken, 'api');
    expect(second.index).toBe((first.index + 1) % 6);
  });

  it('remembers each project and never changes the map it was given', () => {
    const start = new Map<string, number>();
    const a = pickShirt(6, start, 'shop');
    expect(start.size).toBe(0);
    expect(pickShirt(6, a.taken, 'shop')).toEqual({ index: a.index, taken: a.taken });
  });
});

describe('assignShirts', () => {
  it('gives the same colours whatever order the projects come in', () => {
    const forward = assignShirts(6, PROJECTS);
    const backward = assignShirts(6, [...PROJECTS].reverse());
    const repeated = assignShirts(6, [...PROJECTS, 'shop', 'api']);
    for (const p of PROJECTS) {
      expect(backward.get(p)).toBe(forward.get(p));
      expect(repeated.get(p)).toBe(forward.get(p));
    }
  });

  it('shares a colour only once every colour is worn', () => {
    const taken = assignShirts(6, PROJECTS.slice(0, 6));
    expect(new Set(taken.values()).size).toBe(6);
  });
});

describe('ShirtPicker', () => {
  it('keeps the Classic rule exactly: every project wears the colour its name hashes to', () => {
    const picker = new ShirtPicker();
    picker.setShirts(SHIRTS, false);
    expect(picker.setProjects(PROJECTS)).toBe(false);
    for (const p of PROJECTS) expect(picker.shirtFor(p)).toBe(pickBy(SHIRTS, p));
  });

  it('never gives two projects in the office the same shirt in a drawn world with spare colours', () => {
    for (const entry of DRAWN) {
      const shirts = entry.world?.people.shirts ?? SHIRTS;
      const picker = new ShirtPicker();
      picker.setShirts(shirts, true);
      const here = PROJECTS.slice(0, shirts.length);
      picker.setProjects(here);
      const worn = here.map((p) => picker.shirtFor(p));
      expect(new Set(worn).size).toBe(worn.length);
      expect(worn.every((c) => shirts.includes(c))).toBe(true);
    }
  });

  it('two views asking in different orders see the same colours', () => {
    const a = new ShirtPicker();
    const b = new ShirtPicker();
    a.setShirts([1, 2, 3, 4, 5, 6], true);
    b.setShirts([1, 2, 3, 4, 5, 6], true);
    a.setProjects(['shop', 'api', 'web']);
    b.setProjects(['web', 'api', 'shop']);
    const order = ['api', 'web', 'shop'];
    const fromA = order.map((p) => a.shirtFor(p));
    const fromB = [...order]
      .reverse()
      .map((p) => b.shirtFor(p))
      .reverse();
    expect(fromA).toEqual(fromB);
  });

  it('keeps the colours across a world round trip', () => {
    const picker = new ShirtPicker();
    picker.setShirts([1, 2, 3, 4, 5, 6], true);
    picker.setProjects(['shop', 'api']);
    const before = ['shop', 'api'].map((p) => picker.shirtFor(p));
    picker.setShirts(SHIRTS, false);
    picker.setShirts([1, 2, 3, 4, 5, 6], true);
    expect(['api', 'shop'].map((p) => picker.shirtFor(p)).reverse()).toEqual(before);
  });

  it('says when the office changed colours, and only then', () => {
    const picker = new ShirtPicker();
    picker.setShirts([1, 2, 3], true);
    expect(picker.setProjects(['shop'])).toBe(true);
    expect(picker.setProjects(['shop', 'shop'])).toBe(false);
    expect(picker.setProjects(['shop', 'api'])).toBe(true);
  });

  it('a project only in the log wears its hashed colour and takes no one else’s', () => {
    const picker = new ShirtPicker();
    picker.setShirts([1, 2, 3, 4, 5, 6], true);
    picker.setProjects(['shop']);
    expect(picker.shirtFor('api')).toBe([1, 2, 3, 4, 5, 6][hash('api') % 6]);
    expect(picker.shirtFor('shop')).toBe([1, 2, 3, 4, 5, 6][hash('shop') % 6]);
  });

  it('falls back to the Classic shirts when given none', () => {
    const picker = new ShirtPicker();
    picker.setShirts([], true);
    expect(picker.shirtFor('shop')).toBe(SHIRTS[hash('shop') % SHIRTS.length]);
  });
});
