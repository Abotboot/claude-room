import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOOK,
  clutterFor,
  officeLayers,
  seasonFor,
  upgradesFor,
} from '../web/src/scene/office-look';
import type { Agent } from '../src/shared/state';
import { emptyProgress } from '../src/shared/achievements';

const at = (m: number, d: number) => new Date(2026, m, d, 12);

describe('seasonFor', () => {
  it('auto: autumn 22 Sep – 30 Nov, winter 1 Dec – 6 Jan, plain after that', () => {
    expect(seasonFor('auto', at(8, 21))).toBe('summer');
    expect(seasonFor('auto', at(8, 22))).toBe('autumn');
    expect(seasonFor('auto', at(10, 30))).toBe('autumn');
    expect(seasonFor('auto', at(11, 1))).toBe('winter');
    expect(seasonFor('auto', at(0, 6))).toBe('winter');
    expect(seasonFor('auto', at(0, 7))).toBeNull();
  });

  it('a picked season or off always wins', () => {
    expect(seasonFor('winter', at(6, 1))).toBe('winter');
    expect(seasonFor('autumn', at(11, 20))).toBe('autumn');
    expect(seasonFor('off', at(11, 20))).toBeNull();
  });
});

describe('upgradesFor', () => {
  const p = emptyProgress();
  it('starts with none and grows with real work', () => {
    expect(upgradesFor(p)).toEqual([]);
    const grown = {
      ...p,
      totals: { ...p.totals, tools: 2_000, testsPassed: 500 },
      days: 7,
      earned: ['open', 'green-day', 'night-owl'],
    };
    expect(upgradesFor(grown)).toEqual([
      'trophy-shelf',
      'bookshelf-big',
      'coffee-machine-deluxe',
      'plant-boss-big',
    ]);
  });
});

describe('clutterFor', () => {
  const agent = (over: Partial<Agent>): Agent =>
    ({ id: 'a', deskIndex: 2, todos: [], createdAt: 0, status: 'working', ...over }) as Agent;
  const todo = (status: 'pending' | 'in_progress' | 'completed', i: number) => ({
    id: String(i),
    text: 't',
    status,
  });

  it('piles papers with open tasks and mugs on long sessions, at that desk', () => {
    const open3 = [0, 1, 2].map((i) => todo('pending', i));
    const open6 = [0, 1, 2, 3, 4, 5].map((i) => todo('in_progress', i));
    expect(clutterFor([agent({ todos: open3 })], 1_000)).toEqual(['desk3-papers-1']);
    expect(clutterFor([agent({ todos: open6 })], 1_000)).toEqual(['desk3-papers-2']);
    expect(clutterFor([agent({ createdAt: 0 })], 3 * 60 * 60_000)).toEqual(['desk3-mugs']);
  });

  it('finished tasks clear the desk; agents without a desk add nothing', () => {
    const done = [0, 1, 2, 3].map((i) => todo('completed', i));
    expect(clutterFor([agent({ todos: done })], 1_000)).toEqual([]);
    expect(clutterFor([agent({ deskIndex: -1, createdAt: 0 })], 9e9)).toEqual([]);
  });
});

describe('officeLayers', () => {
  it('stacks in the kit order: patches and upgrades, events, clutter, then seasonal', () => {
    expect(
      officeLayers('day', DEFAULT_LOOK, {
        season: 'autumn',
        upgrades: ['trophy-shelf'],
        events: ['party'],
        clutter: ['desk1-mugs'],
      }),
    ).toEqual([
      'kit/upgrades/day/trophy-shelf.png',
      'kit/events/day/party.png',
      'kit/clutter/day/desk1-mugs.png',
      'kit/seasonal/day/autumn-leaves.png',
      'kit/seasonal/day/scarf-coat-rack.png',
      'kit/seasonal/day/pumpkin.png',
    ]);
  });
});

describe('clutterFor hysteresis', () => {
  const agent = (open: number) =>
    ({
      id: 'a',
      deskIndex: 0,
      createdAt: 0,
      status: 'working',
      todos: Array.from({ length: open }, (_, i) => ({
        id: String(i),
        text: 't',
        status: 'pending',
      })),
    }) as unknown as Agent;

  it('keeps a pile while the count only dips by one, so it does not flicker', () => {
    expect(clutterFor([agent(2)], 1_000, ['desk1-papers-1'])).toEqual(['desk1-papers-1']);
    expect(clutterFor([agent(1)], 1_000, ['desk1-papers-1'])).toEqual([]);
    expect(clutterFor([agent(5)], 1_000, ['desk1-papers-2'])).toEqual(['desk1-papers-2']);
    expect(clutterFor([agent(4)], 1_000, ['desk1-papers-2'])).toEqual(['desk1-papers-1']);
    expect(clutterFor([agent(2)], 1_000, [])).toEqual([]);
  });
});
