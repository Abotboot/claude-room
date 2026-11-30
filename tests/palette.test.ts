import { describe, expect, it } from 'vitest';
import {
  commandScore,
  fuzzyScore,
  moveActive,
  normalize,
  rankCommands,
} from '../web/src/ui/palette-filter';
import { paletteCommands, type PaletteInput } from '../web/src/ui/palette-commands';
import { isApple, shortcutFor, shortcutList, type ShortcutKey } from '../web/src/ui/shortcuts';

const c = (label: string, group = 'View', keywords: string[] = []) => ({ label, group, keywords });

describe('fuzzyScore', () => {
  it('matches characters in order, ignoring case and spaces', () => {
    expect(fuzzyScore('opset', 'Open settings')).not.toBeNull();
    expect(fuzzyScore('OPEN SET', 'open settings')).not.toBeNull();
    expect(fuzzyScore('stg', 'Settings')).not.toBeNull();
    expect(fuzzyScore('xyz', 'Open settings')).toBeNull();
    expect(fuzzyScore('gse', 'Settings')).toBeNull(); // out of order
  });

  it('matches everything with 0 for an empty query', () => {
    expect(fuzzyScore('', 'anything')).toBe(0);
    expect(fuzzyScore('   ', 'anything')).toBe(0);
  });

  it('prefers prefixes, then substrings, then word starts, then scattered letters', () => {
    const prefix = fuzzyScore('cl', 'Clock') as number;
    const inside = fuzzyScore('cl', 'Uncle') as number;
    const starts = fuzzyScore('cm', 'Coffee machine') as number;
    const scattered = fuzzyScore('cm', 'accompany') as number;
    expect(prefix).toBeGreaterThan(inside);
    expect(starts).toBeGreaterThan(scattered);
  });

  it('lets a shorter text win a tie', () => {
    expect(fuzzyScore('night', 'Night') as number).toBeGreaterThan(
      fuzzyScore('night', 'Night shift') as number,
    );
  });

  it('counts from a word start when the query sits there', () => {
    const ranked = rankCommands(
      [c('Office colours: Neon night', 'Look'), c('Lighting: Night', 'Look')],
      'nig',
    );
    expect(ranked[0]?.label).toBe('Lighting: Night');
  });

  it('normalizes runs of spaces', () => {
    expect(normalize('  A   b ')).toBe('a b');
  });
});

describe('commandScore', () => {
  it('finds a command by its group or keywords when the label does not match', () => {
    expect(commandScore('history', c('Open replay', 'View', ['history']))).not.toBeNull();
    expect(commandScore('look', c('Lighting: Night', 'Look'))).not.toBeNull();
    expect(commandScore('zzz', c('Open replay'))).toBeNull();
  });

  it('weighs a label match above the same match in keywords', () => {
    const byLabel = commandScore('stats', c('Open stats')) as number;
    const byKeyword = commandScore('stats', c('Open day', 'View', ['stats'])) as number;
    expect(byLabel).toBeGreaterThan(byKeyword);
  });
});

describe('rankCommands', () => {
  const list = [c('Open settings'), c('Open replay'), c("Open today's stats"), c('Watch Ada')];

  it('keeps every command in order for an empty query', () => {
    expect(rankCommands(list, '')).toEqual(list);
    expect(rankCommands(list, '')).not.toBe(list);
  });

  it('drops what does not match and puts the best first', () => {
    expect(rankCommands(list, 'ada').map((x) => x.label)).toEqual(['Watch Ada']);
    expect(rankCommands(list, 'stats')[0]?.label).toBe("Open today's stats");
    expect(rankCommands(list, 'nothing like it')).toEqual([]);
  });

  it('keeps the original order between equal scores', () => {
    const same = [c('Open a'), c('Open a')];
    const ranked = rankCommands(same, 'open');
    expect(ranked[0]).toBe(same[0]);
    expect(ranked[1]).toBe(same[1]);
  });
});

describe('moveActive', () => {
  it('wraps at both ends and starts from the right end', () => {
    expect(moveActive(0, 3, 1)).toBe(1);
    expect(moveActive(2, 3, 1)).toBe(0);
    expect(moveActive(0, 3, -1)).toBe(2);
    expect(moveActive(-1, 3, 1)).toBe(0);
    expect(moveActive(-1, 3, -1)).toBe(2);
    expect(moveActive(1, 3, 5)).toBe(0);
    expect(moveActive(0, 0, 1)).toBe(-1);
  });
});

const full: PaletteInput = {
  agents: [{ id: 'a1', name: 'Ada', project: 'shop' }],
  conversations: true,
  items: [{ id: 'clock', label: 'Clock' }],
  lighting: [
    { value: 'auto', label: 'Auto', current: true },
    { value: 'night', label: 'Night', current: false },
  ],
  pageThemes: [{ value: 'dark', label: 'Dark', current: false }],
  moods: [{ value: 'noir', label: 'Noir', current: true }],
  worlds: [{ value: 'cabin', label: 'Snowy cabin', current: false }],
  privacy: false,
  replay: false,
  stats: true,
  settings: true,
};

describe('paletteCommands', () => {
  it('offers agents, conversations, items, the view, the look and help', () => {
    const cmds = paletteCommands(full);
    expect(cmds.map((x) => x.label)).toEqual([
      'Watch Ada',
      'Conversation with Ada',
      'Clock',
      'Turn privacy mode on',
      'Open settings',
      'Open replay',
      "Open today's stats",
      'Lighting: Auto',
      'Lighting: Night',
      'Page theme: Dark',
      'Office colours: Noir',
      'Office world: Snowy cabin',
      'Show keyboard shortcuts',
    ]);
    expect(new Set(cmds.map((x) => x.key)).size).toBe(cmds.length);
    expect(cmds[0]?.action).toEqual({ kind: 'monitor', id: 'a1' });
    // The opt-ins, autostart among them, live in settings.
    expect(rankCommands(cmds, 'autostart')[0]?.label).toBe('Open settings');
    expect(cmds.find((x) => x.label === 'Lighting: Auto')?.hint).toBe('Now on');
    expect(cmds.find((x) => x.label === 'Lighting: Night')?.hint).toBe('');
    expect(cmds.find((x) => x.label === 'Office world: Snowy cabin')?.action).toEqual({
      kind: 'world',
      value: 'cabin',
    });
  });

  it('offers the away card where the page has one', () => {
    const cmds = paletteCommands({ ...full, away: true });
    expect(rankCommands(cmds, 'away')[0]?.label).toBe('What happened while I was away');
    expect(rankCommands(cmds, 'catch up')[0]?.action).toEqual({ kind: 'away' });
    expect(paletteCommands(full).some((x) => x.key === 'away')).toBe(false);
  });

  it('offers this week where the page has one', () => {
    const cmds = paletteCommands({ ...full, insights: true });
    expect(rankCommands(cmds, 'this week')[0]?.action).toEqual({ kind: 'insights' });
    expect(rankCommands(cmds, 'last week')[0]?.label).toBe('Open this week');
    expect(paletteCommands(full).some((x) => x.key === 'insights')).toBe(false);
  });

  it('offers the daily budget where the page has settings', () => {
    const cmds = paletteCommands({ ...full, budget: true });
    expect(rankCommands(cmds, 'budget')[0]?.action).toEqual({ kind: 'budget' });
    expect(rankCommands(cmds, 'spend')[0]?.label).toBe('Set a daily budget');
    expect(paletteCommands(full).some((x) => x.key === 'budget')).toBe(false);
  });

  it('opens the office level card and switches everything unlocked', () => {
    const cmds = paletteCommands({ ...full, level: true, unlockAll: false });
    expect(rankCommands(cmds, 'level')[0]?.action).toEqual({ kind: 'level' });
    expect(cmds.find((x) => x.key === 'unlock-all')?.label).toBe('Turn everything unlocked on');
    const on = paletteCommands({ ...full, unlockAll: true });
    expect(on.find((x) => x.key === 'unlock-all')?.label).toBe('Turn everything unlocked off');
    expect(on.some((x) => x.key === 'level')).toBe(false);
    expect(paletteCommands({ ...full, unlockAll: null }).some((x) => x.key === 'unlock-all')).toBe(
      false,
    );
  });

  it('turns games on and off, and opens the shop while they are on', () => {
    const off = paletteCommands({ ...full, games: false });
    expect(rankCommands(off, 'games')[0]?.label).toBe('Turn on games');
    expect(off.some((x) => x.key === 'shop')).toBe(false);
    const on = paletteCommands({ ...full, games: true, shop: true });
    expect(on.find((x) => x.key === 'games')?.label).toBe('Turn games off');
    expect(rankCommands(on, 'coins')[0]?.action).toEqual({ kind: 'shop' });
    expect(off.some((x) => x.key === 'arcade')).toBe(false);
    const arcade = paletteCommands({ ...full, games: true, arcade: true });
    expect(rankCommands(arcade, 'arcade')[0]?.action).toEqual({ kind: 'arcade' });
    expect(rankCommands(arcade, 'deploy dash')[0]?.label).toBe('Play arcade games');
    expect(off.some((x) => x.key === 'puzzle')).toBe(false);
    const puzzle = paletteCommands({ ...full, games: true, puzzle: true });
    expect(rankCommands(puzzle, 'daily puzzle')[0]?.action).toEqual({ kind: 'puzzle' });
    expect(rankCommands(puzzle, 'regex')[0]?.label).toBe("Solve today's puzzle");
    expect(paletteCommands({ ...full, games: null }).some((x) => x.key === 'games')).toBe(false);
    expect(
      paletteCommands({ ...full, bugHunt: true }).find((x) => x.key === 'bug-hunt')?.label,
    ).toBe('Turn bug hunt off');
    const bugsOff = paletteCommands({ ...full, bugHunt: false });
    expect(rankCommands(bugsOff, 'bug hunt')[0]?.action).toEqual({ kind: 'bug-hunt' });
  });

  it('names the switch the other way when privacy or replay is on', () => {
    const labels = paletteCommands({ ...full, privacy: true, replay: true }).map((x) => x.label);
    expect(labels).toContain('Turn privacy mode off');
    expect(labels).toContain('Leave replay');
  });

  it('leaves out what the page does not offer (a phone: no conversations or controls)', () => {
    const phone: PaletteInput = {
      ...full,
      conversations: false,
      lighting: [],
      pageThemes: [],
      moods: [],
      worlds: [],
      privacy: null,
      replay: null,
      stats: false,
      settings: false,
    };
    expect(paletteCommands(phone).map((x) => x.label)).toEqual([
      'Watch Ada',
      'Clock',
      'Show keyboard shortcuts',
    ]);
  });

  it('finds an agent by its project', () => {
    const ranked = rankCommands(paletteCommands(full), 'shop');
    expect(ranked[0]?.action.kind).toMatch(/monitor|conversation/);
  });
});

const key = (k: Partial<ShortcutKey>): ShortcutKey => ({
  key: 'k',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  typing: false,
  ...k,
});

describe('shortcutFor', () => {
  it('opens the palette with Ctrl+K or Cmd+K', () => {
    expect(shortcutFor(key({ ctrlKey: true }))).toBe('palette');
    expect(shortcutFor(key({ metaKey: true, key: 'K' }))).toBe('palette');
    expect(shortcutFor(key({}))).toBeNull();
    expect(shortcutFor(key({ ctrlKey: true, shiftKey: true }))).toBeNull();
  });

  it('shows the list with ?', () => {
    expect(shortcutFor(key({ key: '?', shiftKey: true }))).toBe('help');
    expect(shortcutFor(key({ key: '?', ctrlKey: true }))).toBeNull();
  });

  it('never fires while typing, on a held key or with Alt', () => {
    expect(shortcutFor(key({ ctrlKey: true, typing: true }))).toBeNull();
    expect(shortcutFor(key({ key: '?', typing: true }))).toBeNull();
    expect(shortcutFor(key({ ctrlKey: true, repeat: true }))).toBeNull();
    expect(shortcutFor(key({ ctrlKey: true, altKey: true }))).toBeNull();
  });
});

describe('shortcutList', () => {
  it('names the palette key the way the keyboard does', () => {
    expect(isApple('MacIntel')).toBe(true);
    expect(isApple('iPhone')).toBe(true);
    expect(isApple('Win32')).toBe(false);
    expect(shortcutList(true)[0]?.keys).toBe('Cmd K');
    expect(shortcutList(false)[0]?.keys).toBe('Ctrl K');
    expect(shortcutList(false).map((r) => r.keys)).toEqual(
      expect.arrayContaining(['?', 'P', 'Esc']),
    );
  });
});
