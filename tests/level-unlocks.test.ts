import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  coveredDesks,
  decorAt,
  desksOpen,
  joinUnlocks,
  shownLevel,
  unlocksAt,
  worldOpen,
} from '../src/shared/level-unlocks';
import { emptyTally, levelView, MAX_LEVEL } from '../src/shared/levels';
import { fetchLevel } from '../web/src/net/level';
import {
  badgeLabel,
  badgeText,
  ladder,
  levelUpNote,
  percent,
  pointsHint,
  progressLine,
  statLines,
} from '../web/src/ui/level-text';
import {
  loadSeenLevel,
  loadUnlockAll,
  migrateToLevels,
  predatesLevels,
  saveSeenLevel,
  saveUnlockAll,
} from '../web/src/ui/level-prefs';
import { keepWorlds, loadKept, parseKept, withKept } from '../web/src/worlds/kept-worlds';
import { lockWorlds } from '../web/src/worlds/world-picker';

const name = (id: string) =>
  ({ 'cozy-cabin': 'Cozy cabin', 'space-station': 'Space station' })[id] ?? id;

describe('what each level opens', () => {
  it('opens three desks in the garage and one more a level up to six', () => {
    expect([1, 2, 3, 4, 5, 6].map(desksOpen)).toEqual([3, 4, 5, 6, 6, 6]);
  });

  it('covers closed desks nobody sits at', () => {
    expect(coveredDesks(1, new Set())).toEqual([3, 4, 5]);
    expect(coveredDesks(1, new Set([4]))).toEqual([3, 5]);
    expect(coveredDesks(4, new Set())).toEqual([]);
  });

  it('has boxes in the garage only and adds decor level by level', () => {
    expect(decorAt(1)).toEqual(['boxes']);
    expect(decorAt(2)).toEqual(['plants']);
    expect(decorAt(6)).toEqual(['plants', 'pet', 'coffee-bar', 'plant-wall', 'jukebox']);
  });

  it('shows everything when unlocked or when no level is known', () => {
    expect(shownLevel(2, true)).toBe(MAX_LEVEL);
    expect(shownLevel(null, false)).toBe(MAX_LEVEL);
    expect(shownLevel(2, false)).toBe(2);
  });

  it('opens worlds at their level, keeps the picked one and Classic always', () => {
    const none = new Set<string>();
    expect(worldOpen('classic', 1, false, none)).toBe(true);
    expect(worldOpen('cozy-cabin', 2, false, none)).toBe(false);
    expect(worldOpen('cozy-cabin', 3, false, none)).toBe(true);
    expect(worldOpen('cyberpunk-loft', 1, false, new Set(['cyberpunk-loft']))).toBe(true);
    expect(worldOpen('cyberpunk-loft', 1, true, none)).toBe(true);
    expect(worldOpen('my-own-world', 1, false, none)).toBe(true);
  });

  it('keeps a picked world open after switching away', () => {
    // Space station was saved before levels, then the viewer went back to Classic.
    const kept = new Set(withKept([], ['space-station', 'classic']));
    expect(worldOpen('space-station', 2, false, kept)).toBe(true);
    expect(worldOpen('cyberpunk-loft', 2, false, kept)).toBe(false);
  });

  it('says what a level adds in plain words', () => {
    expect(unlocksAt(3, name)).toEqual(['one more desk', 'an office dog', 'the Cozy cabin world']);
    expect(unlocksAt(1, name)).toEqual([]);
    expect(joinUnlocks(['a', 'b', 'c'])).toBe('a, b and c');
    expect(joinUnlocks(['a'])).toBe('a');
    expect(joinUnlocks([])).toBe('');
  });
});

describe('level words', () => {
  const v = levelView(
    { ...emptyTally(), slots: 40, tasksDone: 1, sessions: 1, streak: 1, bestStreak: 2 },
    false,
  );

  it('labels the badge', () => {
    expect(badgeText(v)).toBe('Lv 1');
    expect(badgeLabel(v)).toBe(`Office level 1, Garage: ${percent(v)}% of the way to Spare room`);
    const top = levelView({ ...emptyTally(), prsMerged: 1e5 }, true);
    expect(badgeLabel(top)).toBe('Office level 6, Studio: top level');
    expect(progressLine(top)).toContain('The top level');
  });

  it('says how far to go and what counted', () => {
    expect(progressLine(v)).toBe(`${v.points} of 250 points to level 2, Spare room.`);
    expect(statLines(v)).toEqual([
      '10 hours with agents at work',
      '1 task done',
      '1 session',
      'Longest streak: 2 days in a row (now 1)',
      'Merged pull requests count once GitHub is on',
    ]);
    const gh = levelView(
      { ...emptyTally(), slots: 4, streak: 3, bestStreak: 3, prsMerged: 2 },
      true,
    );
    expect(statLines(gh)).toContain('Streak: 3 days in a row');
    expect(statLines(gh)).toContain('2 pull requests merged');
    expect(statLines(gh)[0]).toBe('1 hour with agents at work');
    expect(pointsHint()).toContain('a merged pull request');
  });

  it('lists every level with what it brings', () => {
    const rows = ladder(2, name);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toMatchObject({
      reached: true,
      unlocks: 'Three desks, boxes and the Classic office',
    });
    expect(rows[2]).toMatchObject({ reached: false, title: 'Level 3 · Small office' });
    expect(rows[2]?.unlocks).toBe('One more desk, an office dog and the Cozy cabin world');
  });

  it('writes the level-up note', () => {
    expect(levelUpNote(4, 'Office', name)).toBe(
      'The office grew to level 4, Office! New: one more desk, a coffee bar and the Space station world.',
    );
  });
});

describe('level in the browser', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches and checks the level, null on any trouble', async () => {
    const v = levelView(emptyTally(), false);
    const ok = (body: unknown) => () =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);
    expect(await fetchLevel(ok(v))).toEqual(v);
    expect(await fetchLevel(ok({ level: 'x' }))).toBeNull();
    expect(await fetchLevel(() => Promise.resolve({ ok: false } as Response))).toBeNull();
    expect(await fetchLevel(() => Promise.reject(new Error('offline')))).toBeNull();
  });

  it('remembers its switches, and copes without storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, val: string) => void store.set(k, val),
    });
    expect(loadUnlockAll()).toBe(false);
    saveUnlockAll(true);
    expect(loadUnlockAll()).toBe(true);
    expect(loadSeenLevel()).toBeNull();
    saveSeenLevel(3);
    expect(loadSeenLevel()).toBe(3);
    const broken = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: broken, setItem: broken });
    expect(loadUnlockAll()).toBe(false);
    expect(loadSeenLevel()).toBeNull();
    expect(() => saveUnlockAll(true)).not.toThrow();
    expect(() => saveSeenLevel(2)).not.toThrow();
  });

  it('remembers every world picked, and drops anything malformed', () => {
    expect(parseKept(null)).toEqual([]);
    expect(parseKept('not json')).toEqual([]);
    expect(parseKept('{"a":1}')).toEqual([]);
    expect(parseKept('["cozy-cabin", 3, "Bad Id", "cozy-cabin"]')).toEqual(['cozy-cabin']);
    expect(withKept(['classic'], ['space-station', null, 'classic'])).toEqual([
      'classic',
      'space-station',
    ]);
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, val: string) => void store.set(k, val),
    });
    keepWorlds(['space-station']);
    keepWorlds(['classic']);
    expect([...loadKept()]).toEqual(['space-station', 'classic']);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(loadKept().size).toBe(0);
    expect(() => keepWorlds(['classic'])).not.toThrow();
  });

  it('lets a browser from before levels keep what it had, once', () => {
    const get = (o: Record<string, string>) => (k: string) => o[k] ?? null;
    expect(predatesLevels(get({}))).toBe(false);
    expect(predatesLevels(get({ 'claude-room.world': 'space-station' }))).toBe(true);
    expect(predatesLevels(get({ 'claude-room.welcomed': '1' }))).toBe(true);
    expect(
      predatesLevels(get({ 'claude-room.welcomed': '1', 'claude-room.level-seen': '2' })),
    ).toBe(false);
    const store = new Map<string, string>([['claude-room.world', 'cozy-cabin']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, val: string) => void store.set(k, val),
    });
    expect(migrateToLevels()).toBe(true);
    expect(migrateToLevels()).toBe(false);
    store.clear();
    expect(migrateToLevels()).toBe(false);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(migrateToLevels()).toBe(false);
  });

  it('greys out locked worlds but never the one picked', () => {
    const option = (value: string) => ({ value, disabled: false, textContent: '' });
    const options = [
      option('classic'),
      option('cozy-cabin'),
      option('cyberpunk-loft'),
      option('gone'),
    ];
    const select = { value: 'cyberpunk-loft', options };
    class FakeSelect {}
    Object.setPrototypeOf(select, FakeSelect.prototype);
    vi.stubGlobal('HTMLSelectElement', FakeSelect);
    vi.stubGlobal('document', { getElementById: () => select });
    lockWorlds(
      (id, current) => worldOpen(id, 1, false, new Set([current])),
      (id) => (id === 'cozy-cabin' ? 3 : 5),
    );
    expect(options.map((o) => o.disabled)).toEqual([false, true, false, false]);
    expect(options[1]?.textContent).toBe('Cozy cabin (level 3)');
    vi.stubGlobal('document', { getElementById: () => null });
    expect(() =>
      lockWorlds(
        () => true,
        () => 1,
      ),
    ).not.toThrow();
  });
});
