import { describe, expect, it } from 'vitest';
import type { LogEntry } from '../src/shared/log';
import {
  LONG_TEST_MS,
  RECENT_MS,
  talkFacts,
  topicOf,
  type TalkFacts,
} from '../web/src/scene/coffee-facts';
import {
  CHIT_CHAT,
  REPLIES,
  candidates,
  exchange,
  lineFor,
  replyFor,
  ME_TOO,
} from '../web/src/scene/coffee-lines';
import {
  PAIR_COOLDOWN_MS,
  SETTLE_MS,
  nextPair,
  pairKey,
  prune,
  seedOf,
  type Talker,
} from '../web/src/scene/coffee-talk';
import { CoffeeTalk, LINE_MS, type TalkActor } from '../web/src/scene/CoffeeTalk';
import { paletteCommands, type PaletteInput } from '../web/src/ui/palette-commands';

const NOW = 1_700_000_000_000;
const row = (over: Partial<LogEntry>): LogEntry => ({
  at: NOW - 60_000,
  agentId: 'a',
  agentName: 'Ada',
  project: 'shop',
  kind: 'tool_start',
  text: 'Working',
  activityKind: null,
  ...over,
});
const none: TalkFacts = {
  finished: 0,
  files: 0,
  commits: 0,
  pushes: 0,
  buildsOk: 0,
  testsPassed: 0,
  fixedTests: false,
  retries: null,
  stillFailing: null,
  longTestMin: 0,
};
const allTexts = (f: TalkFacts) => candidates(f).flatMap((c) => c.texts);
const chit = CHIT_CHAT.flat();

describe('topicOf', () => {
  it('keeps a short file name, a chore word or a safe fallback, never the raw command', () => {
    expect(topicOf('Editing cart.ts')).toBe('cart.ts');
    expect(topicOf('$ pnpm test --run src/cart')).toBe('the tests');
    expect(topicOf('$ curl -H "secret" https://x.y')).toBe('that command');
    expect(topicOf('Run database migration')).toBe('that migration');
    expect(topicOf('Check the weather')).toBe('that step');
    expect(topicOf(`Editing ${'x'.repeat(60)}.ts`).length).toBeLessThanOrEqual(22);
  });

  it('hides secret-looking file names', () => {
    expect(topicOf('Editing ghp_abcdefghijklmnopqrstuvwxyz0123456789')).not.toContain('ghp_abc');
  });
});

describe('talkFacts', () => {
  it('counts only this agent and only recent rows', () => {
    const log = [
      row({ kind: 'stop', text: 'Finished the task' }),
      row({ kind: 'stop', text: 'Finished the task', agentId: 'b' }),
      row({ kind: 'stop', text: 'Finished the task', at: NOW - RECENT_MS - 1 }),
    ];
    expect(talkFacts(log, 'a', NOW).finished).toBe(1);
  });

  it('counts different files edited', () => {
    const edit = (f: string) => row({ text: `Editing ${f}`, activityKind: 'typing' });
    const log = [
      edit('a.ts'),
      edit('b.ts'),
      edit('a.ts'),
      edit('a file'),
      row({ text: 'Reading c.ts', activityKind: 'reading' }),
    ];
    expect(talkFacts(log, 'a', NOW).files).toBe(2);
  });

  it('sees tests fixed after a failure, retries and long test runs', () => {
    const log = [
      row({ at: NOW - 600_000, text: '$ pnpm test' }),
      row({ at: NOW - 600_000 + LONG_TEST_MS + 1, kind: 'tool_fail', text: 'Failed: $ pnpm test' }),
      row({ at: NOW - 300_000, kind: 'tool_fail', text: 'Failed: $ pnpm test' }),
      row({ at: NOW - 100_000, kind: 'tool_end', text: 'Tests passed' }),
    ];
    const f = talkFacts(log, 'a', NOW);
    expect(f.fixedTests).toBe(true);
    expect(f.retries).toEqual({ count: 2, topic: 'the tests' });
    expect(f.stillFailing).toBeNull();
    expect(f.longTestMin).toBe(2);
    expect(f.testsPassed).toBe(1);
  });

  it('knows when the latest failure is still open', () => {
    const log = [row({ kind: 'tool_fail', text: 'Failed: Run database migration' })];
    expect(talkFacts(log, 'a', NOW).stillFailing).toBe('that migration');
  });
});

describe('template selection', () => {
  it('puts the best news first', () => {
    const f = { ...none, fixedTests: true, files: 12, finished: 3 };
    expect(candidates(f)[0]?.texts).toContain('Finally got the tests green');
    expect(allTexts(f)).toContain('Touched 12 files today');
    expect(allTexts(f)).toContain('Wrapped up 3 tasks so far');
  });

  it('counts tries in words while still failing', () => {
    const f = {
      ...none,
      stillFailing: 'that migration',
      retries: { count: 3, topic: 'that migration' },
    };
    expect(lineFor(f, 0)).toEqual({ text: 'Third try on that migration…', tone: 'tough' });
    const lots = { ...f, retries: { count: 9, topic: 'that migration' } };
    expect(lineFor(lots, 0).text).toBe('Lost count of tries on that migration');
    expect(lineFor({ ...none, stillFailing: 'the build' }, 0).text).toBe(
      'Still fighting the build',
    );
  });

  it('mentions a fixed retry, a long run, pushes, commits and builds', () => {
    const f = {
      ...none,
      retries: { count: 2, topic: 'the build' },
      longTestMin: 4,
      pushes: 1,
      commits: 2,
      buildsOk: 1,
      testsPassed: 1,
      finished: 1,
    };
    const texts = allTexts(f);
    expect(texts).toContain('Took 2 tries on the build');
    expect(texts).toContain('That test run took 4 minutes');
    expect(texts).toContain('Pushed my work. Feels good');
    expect(texts).toContain('Made 2 commits');
    expect(texts).toContain('The build is green');
    expect(texts).toContain('Tests passed, nice and calm');
    expect(texts).toContain('Just finished a task');
    expect(allTexts({ ...none, commits: 1, longTestMin: 1 })).toEqual([
      'That test run took 1 minute',
      'Made a commit',
    ]);
  });

  it('skips small counts that are not news', () => {
    expect(candidates({ ...none, files: 2 })).toEqual([]);
  });

  it('picks the best news most often', () => {
    const f = { ...none, fixedTests: true, finished: 1, files: 4 };
    const best = Array.from({ length: 40 }, (_, seed) => lineFor(f, seed).text).filter((t) =>
      candidates(f)[0]?.texts.includes(t),
    );
    expect(best.length).toBe(20);
  });

  it('only picks among the top three lines', () => {
    const f = { ...none, fixedTests: true, longTestMin: 3, pushes: 1, files: 5, finished: 4 };
    const top = candidates(f)
      .slice(0, 3)
      .flatMap((c) => c.texts);
    for (let seed = 0; seed < 50; seed++) expect(top).toContain(lineFor(f, seed).text);
  });

  it('falls back to chit-chat without facts', () => {
    expect(chit).toContain(lineFor(null, 3).text);
    expect(chit).toContain(lineFor(none, 3).text);
  });

  it('replies with own news, or to the tone of the first line', () => {
    const tough = { text: 'Still fighting the build', tone: 'tough' as const };
    expect(REPLIES.tough).toContain(replyFor(tough, null, 1).text);
    expect(replyFor(tough, { ...none, pushes: 1 }, 1).text).toMatch(/push/i);
  });

  it('never repeats the same news back', () => {
    const done = { ...none, finished: 1 };
    const first = lineFor(done, 0);
    expect(first.text).toBe('Just finished a task');
    expect(replyFor(first, done, 1).text).toBe(ME_TOO);
    expect(replyFor(first, { ...done, commits: 1 }, 1).text).toBe('Made a commit');
    for (let seed = 0; seed < 20; seed++) {
      const ex = exchange(done, { ...done, pushes: 1 }, seed);
      expect(ex.lines[0]).not.toBe(ex.lines[1]);
    }
  });
});

describe('exchange', () => {
  it('is pure chit-chat in privacy mode (no facts at all)', () => {
    for (let seed = 0; seed < 12; seed++) {
      const ex = exchange(null, null, seed);
      expect(CHIT_CHAT).toContainEqual(ex.lines);
      expect(ex.opener).toBe(0);
    }
  });

  it('lets the agent with news open', () => {
    const ex = exchange(none, { ...none, fixedTests: true }, 0);
    expect(ex.opener).toBe(1);
    expect(ex.lines[0]).toMatch(/tests|green/i);
    expect(REPLIES.proud).toContain(ex.lines[1]);
    expect(exchange({ ...none, pushes: 1 }, none, 0).opener).toBe(0);
  });
});

describe('nextPair', () => {
  const t = (id: string, x: number, over: Partial<Talker> = {}): Talker => ({
    id,
    point: { x, y: 200 },
    pose: 'coffee',
    walking: false,
    dwellMs: SETTLE_MS,
    helper: false,
    ...over,
  });

  it('pairs two settled agents on a break standing close', () => {
    expect(nextPair([t('b', 935), t('a', 880)], new Map(), NOW)).toEqual(['a', 'b']);
  });

  it('skips walkers, helpers, workers, newcomers and agents far apart', () => {
    const a = t('a', 880);
    expect(nextPair([a, t('b', 935, { walking: true })], new Map(), NOW)).toBeNull();
    expect(nextPair([a, t('b', 935, { helper: true })], new Map(), NOW)).toBeNull();
    expect(nextPair([a, t('b', 935, { pose: 'sit-type' })], new Map(), NOW)).toBeNull();
    expect(nextPair([a, t('b', 935, { dwellMs: 10 })], new Map(), NOW)).toBeNull();
    expect(nextPair([a, t('b', 1500)], new Map(), NOW)).toBeNull();
  });

  it('waits 5 minutes per pair and gives the longest-quiet pair a turn first', () => {
    const talkers = [t('a', 880), t('b', 935), t('c', 990)];
    const last = new Map([
      [pairKey('a', 'b'), NOW - 1_000],
      [pairKey('a', 'c'), NOW - PAIR_COOLDOWN_MS - 5],
    ]);
    expect(nextPair(talkers, last, NOW)).toEqual(['b', 'c']);
    const busy = new Map([...last, [pairKey('b', 'c'), NOW - PAIR_COOLDOWN_MS]]);
    expect(nextPair(talkers, busy, NOW)).toEqual(['a', 'c']);
    expect(pairKey('b', 'a')).toBe(pairKey('a', 'b'));
  });

  it('prunes old pairs and makes stable seeds', () => {
    const last = new Map([
      ['x', NOW - PAIR_COOLDOWN_MS],
      ['y', NOW - 10],
    ]);
    expect([...prune(last, NOW).keys()]).toEqual(['y']);
    expect(seedOf('a|b')).toBe(seedOf('a|b'));
    expect(seedOf('a|b')).not.toBe(seedOf('a|c'));
  });
});

describe('CoffeeTalk runner', () => {
  const actor = (x: number, said: (string | null)[]): TalkActor & { walking: boolean } => ({
    point: { x, y: 200 },
    pose: 'rest',
    walking: false,
    dwellMs: SETTLE_MS,
    helper: false,
    bubble: { setSpeech: (s) => said.push(s) },
  });
  const setup = (opts: { hidden?: boolean; on?: boolean; log?: LogEntry[] } = {}) => {
    const saidA: (string | null)[] = [];
    const saidB: (string | null)[] = [];
    const actors = new Map([
      ['a', actor(900, saidA)],
      ['b', actor(960, saidB)],
    ]);
    const talk = new CoffeeTalk();
    const state = { hidden: opts.hidden ?? false, on: opts.on ?? true };
    talk.setSource({
      log: () => opts.log ?? [],
      hidden: () => state.hidden,
      enabled: () => state.on,
    });
    return { talk, actors, saidA, saidB, state };
  };
  const fixed = [
    row({ at: NOW - 9_000, kind: 'tool_fail', text: 'Failed: $ pnpm test', agentId: 'b' }),
    row({ at: NOW - 5_000, kind: 'tool_end', text: 'Tests passed', agentId: 'b' }),
  ];

  it('does nothing without a source or while off', () => {
    const bare = new CoffeeTalk();
    bare.update(2_000, new Map(), NOW);
    expect(bare.current).toBeNull();
    const { talk, actors } = setup({ on: false });
    talk.update(2_000, actors, NOW);
    expect(talk.current).toBeNull();
  });

  it('plays one line each, then goes quiet for the pair', () => {
    const { talk, actors, saidA, saidB } = setup({ log: fixed });
    talk.update(1_000, actors, NOW);
    expect(talk.current?.id).toBe('b');
    expect(saidB[0]).toMatch(/tests|green/i);
    talk.update(LINE_MS, actors, NOW);
    expect(talk.current?.id).toBe('a');
    expect(saidA.at(-1)).toBeTruthy();
    expect(saidB.at(-1)).toBeNull();
    talk.update(LINE_MS, actors, NOW);
    expect(talk.current).toBeNull();
    expect(saidA.at(-1)).toBeNull();
    talk.update(1_000, actors, NOW + 60_000);
    expect(talk.current).toBeNull();
    talk.update(1_000, actors, NOW + PAIR_COOLDOWN_MS + 1);
    expect(talk.current).not.toBeNull();
  });

  it('uses only chit-chat in privacy mode', () => {
    const { talk, actors, saidB, saidA } = setup({ log: fixed, hidden: true });
    talk.update(1_000, actors, NOW);
    expect(chit).toContain([...saidA, ...saidB].find((s) => s));
  });

  it('stops real lines the moment privacy turns on, or someone walks off', () => {
    const one = setup({ log: fixed });
    one.talk.update(1_000, one.actors, NOW);
    one.state.hidden = true;
    one.talk.update(16, one.actors, NOW);
    expect(one.talk.current).toBeNull();
    expect(one.saidB.at(-1)).toBeNull();
    const two = setup({ log: fixed });
    two.talk.update(1_000, two.actors, NOW);
    (two.actors.get('a') as { walking: boolean }).walking = true;
    two.talk.update(16, two.actors, NOW);
    expect(two.talk.current).toBeNull();
  });
});

describe('palette', () => {
  const base: PaletteInput = {
    agents: [],
    conversations: false,
    items: [],
    lighting: [],
    pageThemes: [],
    moods: [],
    worlds: [],
    privacy: null,
    replay: null,
    stats: false,
    settings: false,
  };
  it('switches coffee talk where the switch exists', () => {
    const find = (on: boolean | null) =>
      paletteCommands({ ...base, coffeeTalk: on }).find((c) => c.key === 'coffee-talk');
    expect(find(true)?.label).toBe('Turn coffee talk off');
    expect(find(false)?.label).toBe('Turn coffee talk on');
    expect(find(null)).toBeUndefined();
  });
});
