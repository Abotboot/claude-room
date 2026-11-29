import { describe, expect, it } from 'vitest';
import { hash, SHIRTS } from '../web/src/scene/palette';
import { pickShirt, ShirtPicker } from '../web/src/scene/shirts';
import { WORLDS } from '../web/src/worlds/index';

const PROJECTS = ['shop', 'api', 'mobile-app', 'web', 'docs', 'infra', 'billing', 'search'];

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
    expect(second.index).not.toBe(first.index);
    expect(second.index).toBe((first.index + 1) % 6);
  });

  it('remembers each project and never changes the map it was given', () => {
    const start = new Map<string, number>();
    const a = pickShirt(6, start, 'shop');
    expect(start.size).toBe(0);
    expect(pickShirt(6, a.taken, 'shop')).toEqual({ index: a.index, taken: a.taken });
  });

  it('shares a colour only once every colour is worn', () => {
    let taken: ReadonlyMap<string, number> = new Map();
    const seen: number[] = [];
    for (const p of PROJECTS.slice(0, 7)) {
      const r = pickShirt(6, taken, p);
      taken = r.taken;
      seen.push(r.index);
    }
    expect(new Set(seen.slice(0, 6)).size).toBe(6);
    expect(seen[6]).toBe(hash(PROJECTS[6] as string) % 6);
  });
});

describe('ShirtPicker', () => {
  it('never gives two projects the same shirt while the list has spare colours, in every world', () => {
    for (const entry of WORLDS) {
      const shirts = entry.world?.people.shirts ?? SHIRTS;
      const picker = new ShirtPicker();
      picker.setShirts(shirts);
      const worn = PROJECTS.slice(0, shirts.length).map((p) => picker.shirtFor(p));
      expect(new Set(worn).size).toBe(worn.length);
      expect(worn.every((c) => shirts.includes(c))).toBe(true);
    }
  });

  it('starts over with a new list, and falls back to the Classic shirts when given none', () => {
    const picker = new ShirtPicker();
    picker.setShirts([0x111111, 0x222222]);
    expect([picker.shirtFor('shop'), picker.shirtFor('api')].sort()).toEqual([0x111111, 0x222222]);
    picker.setShirts([]);
    expect(picker.shirtFor('shop')).toBe(SHIRTS[hash('shop') % SHIRTS.length]);
  });
});
