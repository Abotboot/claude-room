import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOOK,
  holidayFor,
  officeLayers,
  seasonFor,
  type Decor,
} from '../web/src/scene/office-look';

const at = (y: number, m: number, d: number) => new Date(y, m, d, 12);
const base: Decor = { season: null, upgrades: [], events: [], clutter: [] };

describe('seasonFor: the whole year', () => {
  it('spring 1 Mar – 31 May, summer 1 Jun – 21 Sep, quiet 7 Jan – end of Feb', () => {
    expect(seasonFor('auto', at(2026, 1, 28))).toBeNull();
    expect(seasonFor('auto', at(2026, 2, 1))).toBe('spring');
    expect(seasonFor('auto', at(2026, 4, 31))).toBe('spring');
    expect(seasonFor('auto', at(2026, 5, 1))).toBe('summer');
    expect(seasonFor('auto', at(2026, 8, 21))).toBe('summer');
    expect(seasonFor('auto', at(2026, 8, 22))).toBe('autumn');
  });

  it('spring and summer can be picked', () => {
    expect(seasonFor('spring', at(2026, 11, 20))).toBe('spring');
    expect(seasonFor('summer', at(2026, 0, 20))).toBe('summer');
  });
});

describe('holidayFor', () => {
  it('follows the calendar', () => {
    expect(holidayFor('auto', at(2026, 11, 31))).toBe('new-year');
    expect(holidayFor('auto', at(2027, 0, 2))).toBe('new-year');
    expect(holidayFor('auto', at(2027, 0, 3))).toBeNull();
    expect(holidayFor('auto', at(2027, 1, 10))).toBe('valentines');
    expect(holidayFor('auto', at(2027, 1, 14))).toBe('valentines');
    expect(holidayFor('auto', at(2027, 1, 15))).toBeNull();
    expect(holidayFor('auto', at(2026, 9, 25))).toBe('halloween');
    expect(holidayFor('auto', at(2026, 9, 31))).toBe('halloween');
    expect(holidayFor('auto', at(2026, 9, 24))).toBeNull();
  });

  it('Diwali moves with the lunar calendar: two days either side', () => {
    expect(holidayFor('auto', at(2026, 10, 6))).toBe('diwali');
    expect(holidayFor('auto', at(2026, 10, 8))).toBe('diwali');
    expect(holidayFor('auto', at(2026, 10, 10))).toBe('diwali');
    expect(holidayFor('auto', at(2026, 10, 11))).toBeNull();
    expect(holidayFor('auto', at(2028, 9, 17))).toBe('diwali');
    // Diwali comes first when it falls in Halloween week (2027: Diwali 29 Oct).
    expect(holidayFor('auto', at(2027, 9, 29))).toBe('diwali');
    expect(holidayFor('auto', at(2027, 9, 26))).toBe('halloween');
    expect(holidayFor('auto', at(2031, 9, 20))).toBeNull();
    expect(holidayFor('auto', at(2031, 10, 14))).toBe('diwali');
    expect(holidayFor('auto', at(2036, 9, 18))).toBe('diwali');
    expect(holidayFor('auto', at(2037, 9, 18))).toBeNull(); // past the table: no guessing
  });

  it('off means no holidays', () => {
    expect(holidayFor('off', at(2026, 11, 31))).toBeNull();
  });
});

describe('officeLayers with the wall and holidays', () => {
  it('stacks wall items after clutter, then seasonal, then the holiday', () => {
    expect(
      officeLayers('day', DEFAULT_LOOK, {
        ...base,
        season: 'spring',
        clutter: ['desk1-mugs'],
        wall: ['poster-1', 'employee-of-the-month'],
        holiday: 'valentines',
      }),
    ).toEqual([
      'kit/clutter/day/desk1-mugs.png',
      'kit/wall/day/employee-of-the-month.png',
      'kit/wall/day/poster-1.png',
      'kit/seasonal/day/blossom-branch.png',
      'kit/seasonal/day/birds.png',
      'kit/seasonal/day/flower-pots.png',
      'kit/holidays/day/valentines.png',
    ]);
  });

  it('summer brings the fan, the sunshade and the ice cream cart', () => {
    expect(officeLayers('night', DEFAULT_LOOK, { ...base, season: 'summer' })).toEqual([
      'kit/seasonal/night/desk-fan.png',
      'kit/seasonal/night/sunshade.png',
      'kit/seasonal/night/ice-cream-cart.png',
    ]);
  });

  it('the employee frame takes the trophy shelf spot; the deluxe coffee machine keeps its wall', () => {
    const layers = officeLayers('day', DEFAULT_LOOK, {
      ...base,
      upgrades: ['trophy-shelf', 'coffee-machine-deluxe'],
      wall: ['employee-of-the-month', 'poster-2'],
    });
    expect(layers).toEqual([
      'kit/upgrades/day/coffee-machine-deluxe.png',
      'kit/wall/day/employee-of-the-month.png',
    ]);
  });

  it('the trophy shelf stays when the frame is off', () => {
    expect(
      officeLayers('day', DEFAULT_LOOK, { ...base, upgrades: ['trophy-shelf'], wall: [] }),
    ).toEqual(['kit/upgrades/day/trophy-shelf.png']);
  });

  it('Halloween replaces the autumn pumpkin', () => {
    expect(
      officeLayers('night', DEFAULT_LOOK, { ...base, season: 'autumn', holiday: 'halloween' }),
    ).toEqual([
      'kit/seasonal/night/autumn-leaves.png',
      'kit/seasonal/night/scarf-coat-rack.png',
      'kit/holidays/night/halloween.png',
    ]);
  });

  it('the New Year banner clears the top of the wall', () => {
    expect(
      officeLayers('night', DEFAULT_LOOK, {
        ...base,
        upgrades: ['trophy-shelf'],
        wall: ['employee-of-the-month', 'poster-1', 'poster-2', 'poster-3'],
        holiday: 'new-year',
      }),
    ).toEqual(['kit/wall/night/poster-2.png', 'kit/holidays/night/new-year.png']);
  });

  it('a party owns the top of the wall while it lasts', () => {
    expect(
      officeLayers('day', DEFAULT_LOOK, { ...base, events: ['party'], holiday: 'diwali' }),
    ).toEqual(['kit/events/day/party.png']);
  });
});
