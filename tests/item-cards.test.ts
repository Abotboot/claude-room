import { describe, expect, it } from 'vitest';
import { emptyProgress } from '../src/shared/achievements';
import type { PendingApproval } from '../src/shared/approvals';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { createRoom } from '../src/shared/reducer';
import type { Agent, RoomState } from '../src/shared/state';
import { RETENTION_MS } from '../src/server/store/open';
import { daySummary, namedDay, type DaySummary } from '../web/src/ui/day-summary';
import { focusKeys } from '../web/src/ui/focus-keys';
import { cap, clockTime, duration, plural, present } from '../web/src/ui/item-card';
import {
  bookshelfCard,
  bossCard,
  couchCard,
  editionsKept,
  employeeCard,
  HISTORY_MS,
  plantCard,
  posterCard,
  trophyCard,
  whiteboardCard,
} from '../web/src/ui/item-cards-room';
import {
  clockCard,
  coffeeCard,
  doorCard,
  themeStarts,
  windowCard,
} from '../web/src/ui/item-cards-time';
import { hooks, withSession } from './fixtures/hooks';

const at = (h: number, m = 0) => new Date(2026, 10, 28, h, m).getTime();
const ev = (t: number, payload: unknown): RoomEvent => {
  const e = toRoomEvent(payload, t);
  if (!e) throw new Error('bad fixture');
  return e;
};

const agent = (id: string, extra: Partial<Agent> = {}): Agent => ({
  id,
  sessionId: id,
  parentId: null,
  name: `shop-${id}`,
  project: 'shop',
  cwd: '/home/dev/shop',
  status: 'working',
  activity: null,
  question: null,
  deskIndex: 0,
  createdAt: at(9),
  updatedAt: at(9),
  waitingSince: null,
  toolCount: 0,
  detail: null,
  watch: { recent: [], lastProgressAt: 0 } as unknown as Agent['watch'],
  stuck: null,
  thought: null,
  model: null,
  usage: null,
  todos: [],
  effect: null,
  ...extra,
});
const room = (...agents: Agent[]): RoomState => ({
  ...createRoom(),
  agents: Object.fromEntries(agents.map((a) => [a.id, a])),
});
const texts = (rows: readonly { text: string }[] | undefined) => (rows ?? []).map((r) => r.text);

describe('item-card helpers', () => {
  it('formats times and durations', () => {
    expect(clockTime(at(9, 5))).toBe('09:05');
    expect(duration(45_000)).toBe('45s');
    expect(duration(12 * 60_000)).toBe('12m');
    expect(duration(125 * 60_000)).toBe('2h 05m');
    expect(duration(-5)).toBe('0s');
    expect(plural(1, 'break')).toBe('1 break');
    expect(plural(3, 'break')).toBe('3 breaks');
    expect(cap('night')).toBe('Night');
  });
  it('lists agents still in the room, oldest first', () => {
    const s = room(
      agent('b', { createdAt: at(10) }),
      agent('a'),
      agent('c', { status: 'leaving' }),
    );
    expect(present(s).map((a) => a.id)).toEqual(['a', 'b']);
    expect(present(null)).toEqual([]);
  });
});

describe('daySummary', () => {
  const events = [
    ev(at(9, 0), hooks.sessionStart),
    ev(at(9, 1), hooks.prompt),
    ev(at(9, 2), hooks.editStart),
    ev(at(9, 2), hooks.editEnd),
    ev(at(10, 0), withSession(hooks.sessionStart, 'sess-2', '/home/dev/api')),
    ev(at(10, 5), { ...hooks.prompt, hook_event_name: 'PreCompact' }),
    ev(at(11, 0), hooks.sessionEnd),
  ];
  it('finds first and last activity and the active minutes', () => {
    const s = daySummary(events);
    expect(s.firstAt).toBe(at(9));
    expect(s.lastAt).toBe(at(11));
    expect(s.activeMs).toBe(2 * 60_000);
    expect(s.coffeeBreaks).toBe(1);
  });
  it('sees who came in and who left', () => {
    const s = daySummary(events);
    expect(s.arrivals.map((v) => v.name)).toEqual(['shop', 'api']);
    expect(s.departures.map((v) => [v.name, v.at])).toEqual([['shop', at(11)]]);
  });
  it('hides project names when asked, at show time', () => {
    const raw = daySummary(events);
    const hidden = namedDay(raw, true);
    expect(hidden.arrivals.every((v) => v.name.startsWith('Project '))).toBe(true);
    expect(hidden.departures.every((v) => v.name.startsWith('Project '))).toBe(true);
    expect(JSON.stringify(hidden)).not.toMatch(/shop|api/);
    // The cached summary keeps its names, so turning privacy off shows them again.
    expect(raw.arrivals.map((v) => v.name)).toEqual(['shop', 'api']);
    expect(namedDay(raw, false)).toBe(raw);
  });
  it('is empty without events', () => {
    expect(daySummary([])).toMatchObject({ firstAt: null, lastAt: null, activeMs: 0 });
  });
});

const summary: DaySummary = {
  firstAt: at(9),
  lastAt: at(14, 30),
  activeMs: 135 * 60_000,
  arrivals: [
    { name: 'shop', project: 'shop', at: at(9), helper: false },
    { name: 'Explore', project: 'shop', at: at(9, 30), helper: true },
  ],
  departures: [{ name: 'Explore', project: 'shop', at: at(9, 40), helper: true }],
  coffeeBreaks: 2,
};

describe('clock card', () => {
  it('shows the time, today and when the light changes', () => {
    const c = clockCard({ now: at(14, 5), today: summary, lighting: 'auto' });
    expect(c.lead).toBe('It is 14:05.');
    expect(c.sections[0]?.rows).toEqual([
      { text: 'Agents at work', note: 'about 2h 15m' },
      { text: 'First activity', note: '09:00' },
      { text: 'Latest activity', note: '14:30' },
    ]);
    const light = c.sections[1]?.rows ?? [];
    expect(light.find((r) => r.text === 'Evening')?.note).toBe('from 17:00');
    expect(light.find((r) => r.text === 'Day')?.note).toBe('from 10:00 · now');
    expect(light.at(-1)?.text).toMatch(/^Auto lighting/);
  });
  it('says when lighting is picked by hand, and when history is missing', () => {
    const c = clockCard({ now: at(8), today: 'History is off', lighting: 'night' });
    expect(c.sections[0]?.empty).toBe('History is off');
    expect(c.sections[1]?.rows.at(-1)?.text).toMatch(/set to Night by hand/);
    const empty = { ...summary, firstAt: null, lastAt: null };
    expect(clockCard({ now: at(8), today: empty, lighting: 'auto' }).sections[0]?.empty).toMatch(
      /No agent/,
    );
  });
  it('knows the hours of each part of the day', () => {
    expect(themeStarts(at(12))).toEqual([
      { theme: 'morning', hour: 6 },
      { theme: 'day', hour: 10 },
      { theme: 'evening', hour: 17 },
      { theme: 'night', hour: 20 },
    ]);
  });
});

describe('window card', () => {
  it('describes the view', () => {
    const c = windowCard({ theme: 'evening', raining: true, season: 'winter', focus: false });
    expect(c.picture).toBe('window');
    expect(c.sections[0]?.rows.map((r) => r.note)).toEqual([
      'Evening',
      'Rain on the glass',
      'Winter: snow on the window',
    ]);
    const dry = windowCard({ theme: 'day', raining: false, season: null, focus: true });
    expect(dry.sections[0]?.rows.map((r) => r.note)).toEqual([
      'Day',
      'Dry (focus mode keeps the rain off)',
      'No season decorations',
    ]);
    expect(
      windowCard({ theme: 'day', raining: false, season: 'spring', focus: false }).sections[0]
        ?.rows[1]?.note,
    ).toBe('Dry');
  });
});

describe('coffee card', () => {
  const s = room(
    agent('a', { status: 'break' }),
    agent('b', { status: 'idle', updatedAt: at(9) }),
    agent('c'),
  );
  it('shows cost, breaks and who is at the machine', () => {
    const c = coffeeCard({
      now: at(9, 5),
      state: s,
      today: summary,
      costUsd: '$1.20',
      privacy: false,
      wander: false,
    });
    expect(c.sections[0]?.rows.map((r) => r.note)).toEqual(['$1.20', '2 breaks']);
    expect(texts(c.sections[1]?.rows)).toEqual(['shop-a']);
  });
  it('hides the cost in privacy mode', () => {
    const c = coffeeCard({
      now: at(9),
      state: null,
      today: 'Loading…',
      costUsd: '$1.20',
      privacy: true,
      wander: true,
    });
    expect(c.sections[0]?.rows.map((r) => r.note)).toEqual(['Hidden in privacy mode', 'Loading…']);
    expect(c.sections[1]?.empty).toMatch(/Nobody/);
    const unknown = coffeeCard({
      now: at(9),
      state: null,
      today: summary,
      costUsd: null,
      privacy: false,
      wander: true,
    });
    expect(unknown.sections[0]?.rows[0]?.note).toBe('Not known yet');
  });
  it('counts idle agents who wandered to the coffee machine', () => {
    // Find an idle slot where this agent picks the coffee machine.
    const idle = agent('wanderer', { status: 'idle', updatedAt: 0, project: 'shop' });
    const times = Array.from({ length: 200 }, (_, i) => 60_000 + i * 75_000);
    const when = times.find(
      (t) =>
        texts(
          coffeeCard({
            now: t,
            state: room(idle),
            today: summary,
            costUsd: null,
            privacy: false,
            wander: true,
          }).sections[1]?.rows,
        ).length > 0,
    );
    expect(when).toBeDefined();
  });
});

describe('door card', () => {
  it('lists arrivals and departures, newest first', () => {
    const c = doorCard(summary);
    expect(c.lead).toBe('2 arrivals and 1 departure today.');
    expect(c.sections[0]?.rows).toEqual([
      { text: 'Explore (helper)', note: '09:30' },
      { text: 'shop', note: '09:00' },
    ]);
    expect(doorCard('History is off').sections[0]?.empty).toBe('History is off');
  });
  it('caps long lists', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({
      name: `a${i}`,
      project: 'shop',
      at: at(9, i),
      helper: false,
    }));
    const c = doorCard({ ...summary, arrivals: many });
    expect(c.sections[0]?.heading).toBe('Came in (latest 12 of 15)');
    expect(c.sections[0]?.rows).toHaveLength(12);
  });
});

describe('whiteboard card', () => {
  const s = room(
    agent('a', {
      todos: [
        { id: '1', text: 'Write tests', status: 'completed' },
        { id: '2', text: 'Fix login', status: 'in_progress' },
      ],
    }),
    agent('b', { todos: [{ id: '3', text: 'Ship docs', status: 'pending' }] }),
    agent('c'),
  );
  it("puts every agent's tasks in one card", () => {
    const c = whiteboardCard(s, false);
    expect(c.sections.map((x) => x.heading)).toEqual([
      'To do',
      'Doing',
      'Done',
      'Put a list on the wall',
    ]);
    expect(c.sections[0]?.rows).toEqual([{ text: 'Ship docs', note: 'shop-b' }]);
    expect(c.sections[3]?.rows.map((r) => r.action)).toEqual(['select:a', 'select:b']);
  });
  it('is read-only in kiosk and on phones, and says when there are no lists', () => {
    expect(whiteboardCard(s, true).sections[3]?.rows.every((r) => !r.action)).toBe(true);
    expect(whiteboardCard(room(agent('x')), false).lead).toMatch(/No agent/);
  });
  it('caps long columns', () => {
    const todos = Array.from({ length: 14 }, (_, i) => ({
      id: `${i}`,
      text: `t${i}`,
      status: 'pending' as const,
    }));
    const c = whiteboardCard(room(agent('a', { todos })), false);
    expect(c.sections[0]?.heading).toBe('To do (12 of 14)');
  });
});

describe('boss card', () => {
  const approval: PendingApproval = {
    id: 'x',
    nonce: 'n',
    agentId: 'a',
    tool: 'Bash',
    detail: 'rm -rf build',
    truncated: false,
    createdAt: at(9),
  };
  const s: RoomState = {
    ...room(
      agent('a', { status: 'asking', waitingSince: at(9) }),
      agent('b', { status: 'asking', question: 'Which branch?', waitingSince: at(9, 1) }),
      agent('c', { status: 'asking' }),
    ),
    bossQueue: ['a', 'b', 'c', 'gone'],
  };
  it('shows approvals and questions waiting', () => {
    const c = bossCard({ now: at(9, 3), state: s, approvals: [approval], readOnly: false });
    expect(c.sections[0]?.rows).toEqual([
      { text: 'shop-a wants to use Bash', note: 'waiting 3m', action: 'review' },
    ]);
    expect(c.sections[1]?.rows).toEqual([
      { text: 'shop-b: Which branch?', note: 'waiting · 2m', action: 'select:b' },
      { text: 'shop-c: has a question', note: 'waiting', action: 'select:c' },
    ]);
    expect(c.buttons).toHaveLength(1);
  });
  it('has no buttons read-only, and copes with nothing waiting', () => {
    const c = bossCard({
      now: at(9),
      state: s,
      approvals: [{ ...approval, agentId: 'zz' }],
      readOnly: true,
    });
    expect(c.sections[0]?.rows[0]?.text).toBe('An agent wants to use Bash');
    expect(c.sections.flatMap((x) => x.rows).every((r) => !r.action)).toBe(true);
    expect(c.buttons).toEqual([]);
    const none = bossCard({ now: at(9), state: null, approvals: [], readOnly: false });
    expect(none.sections.map((x) => x.rows.length)).toEqual([0, 0]);
  });
});

describe('couch card', () => {
  it('lists who is resting and for how long', () => {
    const s = room(
      agent('a', { status: 'done', updatedAt: at(9) }),
      agent('b', { status: 'lounging', updatedAt: at(9, 10) }),
      agent('c'),
    );
    const c = couchCard(s, at(9, 20), false);
    expect(c.sections[0]?.rows).toEqual([
      { text: 'shop-a', note: 'finished, resting 20m' },
      { text: 'shop-b', note: 'napping 10m' },
    ]);
    expect(couchCard(null, at(9), true).sections[0]?.empty).toMatch(/Everyone/);
  });
  it('counts idle agents who wandered to the sofa', () => {
    const idle = agent('w', { status: 'idle', updatedAt: 0 });
    const hit = Array.from({ length: 200 }, (_, i) => 60_000 + i * 75_000).some(
      (t) => couchCard(room(idle), t, true).sections[0]?.rows.length === 1,
    );
    expect(hit).toBe(true);
  });
});

describe('employee card', () => {
  it('says which project and why', () => {
    const c = employeeCard({ project: 'shop', tools: 1234 }, false);
    expect(c.lead).toBe('shop');
    expect(c.sections[0]?.rows[1]).toEqual({ text: 'Tool calls', note: '1,234' });
    expect(employeeCard({ project: 'shop', tools: 1 }, true).lead).toMatch(/^Project \d+$/);
  });
  it('explains an empty frame', () => {
    expect(employeeCard({ project: null, tools: 0 }, false).lead).toMatch(/Nobody/);
    expect(employeeCard('History is off', false).lead).toBe('History is off');
  });
});

describe('bookshelf card', () => {
  it('offers the replay and the editions the history still holds', () => {
    // Saturday: a fourth edition would start 33 days ago, past the 30 days kept.
    const c = bookshelfCard({ now: at(12), history: null, readOnly: false });
    expect(c.buttons).toEqual([{ action: 'replay', label: 'Replay the last 24 hours' }]);
    expect(c.sections[0]?.rows.map((r) => r.action)).toEqual(['paper:0', 'paper:1', 'paper:2']);
    expect(c.sections[0]?.rows[0]?.text).toBe('Week of Nov 16');
  });
  it('never lists a week whose first days are already gone', () => {
    const sunday = new Date(2026, 10, 29, 22).getTime();
    const monday = new Date(2026, 10, 30, 9).getTime();
    expect(editionsKept(sunday)).toBe(3);
    expect(editionsKept(monday)).toBe(4);
    const rows = bookshelfCard({ now: sunday, history: null, readOnly: false }).sections[0]?.rows;
    expect(rows?.map((r) => r.text)).toEqual(['Week of Nov 16', 'Week of Nov 9', 'Week of Nov 2']);
  });
  it('knows how long the server keeps history', () => {
    expect(HISTORY_MS).toBe(RETENTION_MS);
  });
  it('is read-only in kiosk and empty without history', () => {
    const ro = bookshelfCard({ now: at(12), history: null, readOnly: true });
    expect(ro.buttons).toEqual([]);
    expect(ro.sections[0]?.rows.every((r) => !r.action)).toBe(true);
    const none = bookshelfCard({ now: at(12), history: 'No history here.', readOnly: false });
    expect(none.lead).toBe('No history here.');
  });
});

describe('trophy card', () => {
  it('lists earned achievements', () => {
    const p = { ...emptyProgress(), earned: ['first-tool'] };
    const c = trophyCard(p, false);
    expect(c.lead).toMatch(/^\d+ of \d+ achievements earned\.$/);
    expect(c.buttons).toEqual([{ action: 'stats', label: 'All achievements' }]);
    expect(trophyCard(emptyProgress(), false).sections[0]?.empty).toBe('None yet.');
  });
  it('has no buttons on kiosk and phone views', () => {
    expect(trophyCard(emptyProgress(), true).buttons).toEqual([]);
  });
});

describe('focus keys', () => {
  it('names controls the same way on every build', () => {
    const build = () => {
      const k = focusKeys();
      return [k('close'), k('row:review'), k('row:review'), k('row:select:a'), k('row:review')];
    };
    expect(build()).toEqual([
      'close',
      'row:review',
      'row:review#2',
      'row:select:a',
      'row:review#3',
    ]);
    expect(build()).toEqual(build());
  });
});

describe('poster and plant cards', () => {
  it('offers a picker, or just says what is there when read-only', () => {
    expect(posterCard(true, false).choices[0]).toMatchObject({ id: 'posters', value: 'on' });
    expect(posterCard(false, false).choices[0]?.value).toBe('off');
    expect(posterCard(true, true).choices).toEqual([]);
    expect(posterCard(false, true).lead).toMatch(/bare/);
  });
  it('locks plants that are not earned yet', () => {
    const c = plantCard({ spot: 'left-upper', plant: 'default', earned: [], readOnly: false });
    expect(c.title).toBe('Plant (left, top)');
    const opts = c.choices[0]?.options ?? [];
    expect(opts.find((o) => o.value === 'default')?.disabled).toBe(false);
    expect(opts.find((o) => o.value === 'cactus')?.disabled).toBe(true);
    expect(opts.find((o) => o.value === 'cactus')?.label).toMatch(/unlock:/);
    // The plant already there stays pickable.
    const kept = plantCard({ spot: 'right', plant: 'cactus', earned: [], readOnly: false });
    expect(kept.choices[0]?.options.find((o) => o.value === 'cactus')?.disabled).toBe(false);
    expect(plantCard({ spot: 'right', plant: 'fern', earned: [], readOnly: true }).lead).toBe(
      'Fern',
    );
  });
});
