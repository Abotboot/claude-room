import { request } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { forPhone, withoutApprovals } from '../src/server/phone-feed';
import { startServer, type RoomServer } from '../src/server/server';
import { createWorkflowFeed, seedEvents, SEED_MS } from '../src/server/workflow-feed';
import type { EventStore } from '../src/server/store/types';
import { dayStats } from '../src/shared/day-stats';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { lastWeek, newspaper } from '../src/shared/newspaper';
import { createRoom, reduce } from '../src/shared/reducer';
import { BOARD_LINGER_MS, type WorkflowBoard } from '../src/shared/workflows';
import { barParts, easelCount } from '../web/src/scene/workflow-spot';
import { NO_RUNS, runName, workflowCard } from '../web/src/ui/item-cards-workflow';
import { paletteCommands, type PaletteInput } from '../web/src/ui/palette-commands';
import { WORKFLOW_ITEM, onAnyDesk } from '../web/src/scene/hotspots';
import { LAYOUT } from '../web/src/scene/layout';

const T = 50_000_000;
const MAIN = { session_id: 'main-1', cwd: '/home/dev/shop' };
const ev = (at: number, payload: Record<string, unknown>): RoomEvent => {
  const e = toRoomEvent({ ...MAIN, ...payload }, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const start = (at: number, id: string) =>
  ev(at, { hook_event_name: 'SubagentStart', agent_id: id, agent_type: 'reviewer' });
const stop = (at: number, id: string, last?: string) =>
  ev(at, { hook_event_name: 'SubagentStop', agent_id: id, last_assistant_message: last });

const board = (over: Partial<WorkflowBoard> = {}): WorkflowBoard => ({
  id: 'main-1:1',
  sessionId: 'main-1',
  project: 'shop',
  startedAt: T,
  endedAt: null,
  done: 2,
  running: 1,
  failed: 1,
  total: 4,
  recent: [
    { type: 'reviewer', status: 'done', result: 'Found 2 bugs in auth', at: T + 60_000 },
    { type: 'tester', status: 'failed', result: null, at: T + 30_000 },
  ],
  ...over,
});

describe('createWorkflowFeed', () => {
  it('tells the page only when the boards on show change', () => {
    let now = T;
    const sent: WorkflowBoard[][] = [];
    const feed = createWorkflowFeed({ now: () => now, seed: [], onChange: (b) => sent.push(b) });
    feed.add(start(T, 'a'));
    feed.add(start(T + 1, 'b'));
    feed.add(ev(T + 2, { hook_event_name: 'Stop' }));
    expect(sent).toEqual([]);
    feed.add(start(T + 3, 'c'));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.[0]?.running).toBe(3);
    for (const id of ['a', 'b', 'c']) feed.add(stop(T + 10, id));
    expect(feed.boards()[0]?.endedAt).toBe(T + 10);
    const before = sent.length;
    now = T + 10 + BOARD_LINGER_MS;
    feed.tick();
    expect(sent).toHaveLength(before + 1);
    expect(sent.at(-1)).toEqual([]);
    feed.tick();
    expect(sent).toHaveLength(before + 1);
  });

  it('rebuilds a run in progress from stored history', () => {
    const seed = [start(T, 'a'), start(T + 1, 'b'), start(T + 2, 'c')];
    const feed = createWorkflowFeed({ now: () => T + 5, seed, onChange: () => {} });
    expect(feed.boards()[0]?.total).toBe(3);
  });

  it('seeds from the store, and from nothing when it fails or is off', () => {
    const asked: number[][] = [];
    const store = {
      range: (from: number, to: number, limit?: number) => {
        asked.push([from, to, limit ?? 0]);
        return { events: [start(T, 'a')], truncated: false };
      },
    } as unknown as EventStore;
    expect(seedEvents(store, T + 10)).toHaveLength(1);
    expect(asked[0]?.[0]).toBe(T + 10 - SEED_MS);
    const broken = {
      range: () => {
        throw new Error('disk');
      },
    } as unknown as EventStore;
    expect(seedEvents(broken, T)).toEqual([]);
    expect(seedEvents(null, T)).toEqual([]);
  });
});

describe('workflow boards on the feed', () => {
  it('phones get none; local tools get them', () => {
    const msg = { type: 'workflows' as const, runs: [board()] };
    expect(forPhone(msg)).toEqual({ type: 'workflows', runs: [] });
    expect(withoutApprovals(msg)).toEqual(msg);
  });
});

let server: RoomServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

function post(body: unknown): Promise<number> {
  return new Promise((resolve, reject) => {
    const port = server?.port ?? 0;
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/event',
        headers: { host: `127.0.0.1:${port}`, 'content-type': 'application/json' },
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      },
    );
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}

describe('server', () => {
  it('sends the boards after hello and again when a run starts', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { origin: `http://127.0.0.1:${port}` },
    });
    const got: unknown[] = [];
    ws.on('message', (m) => {
      const msg = JSON.parse(String(m)) as { type: string; runs?: unknown };
      if (msg.type === 'workflows') got.push(msg.runs);
    });
    await new Promise<void>((resolve) => ws.on('open', () => resolve()));
    for (const id of ['a', 'b', 'c'])
      await post({ ...MAIN, hook_event_name: 'SubagentStart', agent_id: id, agent_type: 'x' });
    for (let i = 0; i < 100 && got.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    ws.close();
    expect(got[0]).toEqual([]);
    expect((got[1] as WorkflowBoard[])[0]).toMatchObject({ total: 3, running: 3 });
  });
});

describe('the flip chart', () => {
  it('splits the bar into done, failed and running', () => {
    expect(barParts({ done: 2, failed: 1, running: 1, total: 4 }, 40)).toEqual([
      { kind: 'done', x: 0, w: 20 },
      { kind: 'failed', x: 20, w: 10 },
      { kind: 'running', x: 30, w: 10 },
    ]);
    expect(barParts({ done: 0, failed: 0, running: 3, total: 3 }, 10)).toEqual([
      { kind: 'running', x: 0, w: 10 },
    ]);
    expect(barParts({ done: 0, failed: 0, running: 0, total: 0 }, 10)).toEqual([]);
    expect(easelCount(board())).toBe('3/4');
  });

  it('stands on open floor, clear of the desks and walking spots', () => {
    expect(onAnyDesk(WORKFLOW_ITEM.rect)).toBe(false);
    const spots = Object.values(LAYOUT.spots).flat();
    const inside = (p: { x: number; y: number }) =>
      p.x >= WORKFLOW_ITEM.rect.x &&
      p.x < WORKFLOW_ITEM.rect.x + WORKFLOW_ITEM.rect.w &&
      p.y >= WORKFLOW_ITEM.rect.y + 40 &&
      p.y < WORKFLOW_ITEM.rect.y + WORKFLOW_ITEM.rect.h;
    expect([...spots, ...LAYOUT.queue, ...LAYOUT.crowd].filter(inside)).toEqual([]);
  });
});

describe('workflowCard', () => {
  const base = {
    now: T + 125_000,
    state: null,
    privacy: false,
    hideNames: false,
    readOnly: false,
  };

  it('says how a board goes up when there is none', () => {
    const c = workflowCard({ ...base, boards: [] });
    expect(c.lead).toBe(NO_RUNS);
    expect(c.look).toBe('board');
  });

  it('shows counts, time running, the progress and the latest results', () => {
    const c = workflowCard({ ...base, boards: [board()] });
    const s = c.sections[0];
    expect(s?.heading).toBe('shop · 4 helpers');
    expect(s?.progress).toEqual({ done: 2, failed: 1, running: 1, total: 4 });
    expect(s?.rows[0]).toEqual({
      text: '2 done · 1 running · 1 failed',
      note: 'running 2m',
    });
    expect(s?.rows[1]?.text).toBe('Found 2 bugs in auth');
    expect(s?.rows[1]?.note).toMatch(/^reviewer · done /);
    expect(s?.rows[2]?.text).toBe('Did not finish');
  });

  it('hides results in privacy mode and names with hide names', () => {
    const c = workflowCard({ ...base, privacy: true, hideNames: true, boards: [board()] });
    const s = c.sections[0];
    expect(s?.rows[1]?.text).toBe('Finished');
    expect(JSON.stringify(c)).not.toContain('bugs');
    expect(s?.heading).not.toContain('shop');
  });

  it('names the run as the office does and offers to show the main agent', () => {
    const state = reduce(createRoom(), ev(T, { hook_event_name: 'SessionStart' }));
    const ended = board({ endedAt: T + 90_000 });
    const c = workflowCard({ ...base, state, boards: [ended] });
    expect(c.sections[0]?.rows[0]?.note).toMatch(/^took 1m · ended /);
    expect(c.sections[0]?.rows.at(-1)).toEqual({ text: 'Show shop', action: 'select:main-1' });
    const ro = workflowCard({ ...base, state, readOnly: true, boards: [ended] });
    expect(ro.sections[0]?.rows.some((r) => r.action)).toBe(false);
    expect(runName(board({ project: '' }), null, false)).toBe('A session');
  });
});

describe('palette', () => {
  const input: PaletteInput = {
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

  it('offers the workflow board where the page has one', () => {
    const cmds = paletteCommands({ ...input, workflow: true });
    expect(cmds.find((c) => c.key === 'workflow')?.action).toEqual({ kind: 'workflow' });
    expect(paletteCommands(input).some((c) => c.key === 'workflow')).toBe(false);
  });
});

describe('the day and the newspaper', () => {
  const run = [start(T, 'a'), start(T + 1, 'b'), start(T + 2, 'c'), stop(T + 3, 'a', 'ok')];

  it('counts helper runs in the day stats', () => {
    expect(dayStats(run).workflows).toEqual({ runs: 1, helpers: 3 });
    expect(dayStats([]).workflows).toEqual({ runs: 0, helpers: 0 });
  });

  it('prints them in the paper', () => {
    const week = lastWeek(T + 8 * 24 * 3_600_000);
    const inWeek = run.map((e) => ({ ...e, at: week.from + 1000 + (e.at - T) }));
    const paper = newspaper(inWeek, week, 2);
    expect(paper.stories).toContain('1 big helper run, with 3 helpers in all.');
    expect(newspaper([], week, 2).stories.join(' ')).not.toContain('helper run');
  });
});
