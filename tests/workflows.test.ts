import { describe, expect, it } from 'vitest';
import { resultLine, toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  BOARD_LINGER_MS,
  BOARD_RECENT,
  emptyWorkflows,
  FANOUT_WINDOW_MS,
  foldWorkflow,
  HELPER_LOST_MS,
  pruneWorkflows,
  workflowBoards,
  workflowDay,
  type WorkflowModel,
} from '../src/shared/workflows';
import { parseWorkflowBoards, MAX_BOARDS } from '../src/shared/workflow-schema';

const T = 10_000_000;
const MAIN = { session_id: 'main-1', cwd: '/home/dev/shop' };

const ev = (at: number, payload: Record<string, unknown>): RoomEvent => {
  const e = toRoomEvent({ ...MAIN, ...payload }, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const start = (at: number, id: string, type = 'reviewer') =>
  ev(at, { hook_event_name: 'SubagentStart', agent_id: id, agent_type: type });
const stop = (at: number, id: string, last?: string) =>
  ev(at, {
    hook_event_name: 'SubagentStop',
    agent_id: id,
    ...(last ? { last_assistant_message: last } : {}),
  });
const tool = (at: number, id: string, hook: string) =>
  ev(at, { hook_event_name: hook, agent_id: id, tool_name: 'Bash', tool_input: { command: 'x' } });

const fold = (events: readonly RoomEvent[], m: WorkflowModel = emptyWorkflows()) =>
  events.reduce(foldWorkflow, m);

const fanOut = (n: number, at = T) =>
  Array.from({ length: n }, (_, i) => start(at + i * 1000, `h${i}`));

describe('workflow runs', () => {
  it('puts a board up once three helpers run under one session', () => {
    expect(workflowBoards(fold(fanOut(2)), T + 5000)).toEqual([]);
    const boards = workflowBoards(fold(fanOut(3)), T + 5000);
    expect(boards).toHaveLength(1);
    expect(boards[0]).toMatchObject({
      sessionId: 'main-1',
      project: 'shop',
      startedAt: T,
      endedAt: null,
      running: 3,
      done: 0,
      failed: 0,
      total: 3,
      recent: [],
    });
  });

  it('counts helpers started close together even when the first already finished', () => {
    const m = fold([
      start(T, 'a'),
      stop(T + 1000, 'a'),
      start(T + 2000, 'b'),
      start(T + 3000, 'c'),
    ]);
    const [b] = workflowBoards(m, T + 4000);
    expect(b).toMatchObject({ total: 3, done: 1, running: 2 });
  });

  it('does not count a finished helper from long before', () => {
    const late = T + FANOUT_WINDOW_MS + 1000;
    const m = fold([start(T, 'a'), stop(T + 1000, 'a'), start(late, 'b'), start(late + 1, 'c')]);
    expect(workflowBoards(m, late + 2)).toEqual([]);
  });

  it('keeps sessions apart', () => {
    const other = toRoomEvent(
      { session_id: 'main-2', cwd: '/x/blog', hook_event_name: 'SubagentStart', agent_id: 'z' },
      T + 2500,
    ) as RoomEvent;
    const m = fold([start(T, 'a'), start(T + 1000, 'b'), other]);
    expect(workflowBoards(m, T + 3000)).toEqual([]);
  });

  it('adds later helpers to the open board', () => {
    const m = fold([...fanOut(3), start(T + 60_000, 'late', 'tester')]);
    expect(workflowBoards(m, T + 61_000)[0]?.total).toBe(4);
  });

  it('marks helpers done or failed, with their one-line result', () => {
    const m = fold([
      ...fanOut(3),
      stop(T + 10_000, 'h0', 'All good\nmore text'),
      tool(T + 11_000, 'h1', 'PreToolUse'),
      tool(T + 12_000, 'h1', 'PostToolUseFailure'),
      stop(T + 13_000, 'h1'),
    ]);
    const [b] = workflowBoards(m, T + 14_000);
    expect(b).toMatchObject({ done: 1, failed: 1, running: 1 });
    expect(b?.recent).toEqual([
      { type: 'reviewer', status: 'failed', result: null, at: T + 13_000 },
      { type: 'reviewer', status: 'done', result: 'All good', at: T + 10_000 },
    ]);
  });

  it('a helper whose last probe failed but that still answered is done', () => {
    const m = fold([
      ...fanOut(3),
      tool(T + 5000, 'h1', 'PreToolUse'),
      tool(T + 6000, 'h1', 'PostToolUseFailure'),
      stop(T + 7000, 'h1', 'Found 0 uses of foo; nothing to change'),
    ]);
    const [b] = workflowBoards(m, T + 8000);
    expect(b).toMatchObject({ done: 1, failed: 0, running: 2 });
    expect(b?.recent[0]).toMatchObject({
      status: 'done',
      result: 'Found 0 uses of foo; nothing to change',
    });
  });

  it('a helper that recovers from a failed step is done', () => {
    const m = fold([
      ...fanOut(3),
      tool(T + 5000, 'h2', 'PostToolUseFailure'),
      tool(T + 6000, 'h2', 'PostToolUse'),
      stop(T + 7000, 'h2'),
    ]);
    expect(workflowBoards(m, T + 8000)[0]?.done).toBe(1);
  });

  it('ignores events after a helper finished and stops for unknown helpers', () => {
    const base = fold([...fanOut(3), stop(T + 5000, 'h0')]);
    const m = fold([tool(T + 6000, 'h0', 'PostToolUseFailure'), stop(T + 7000, 'ghost')], base);
    expect(workflowBoards(m, T + 8000)[0]).toMatchObject({ done: 1, total: 3 });
    expect(m.waiting).toEqual({});
  });

  it('learns a helper from its tool event when the start was missed', () => {
    const m = fold([tool(T, 'a', 'PreToolUse'), start(T + 100, 'b'), start(T + 200, 'c')]);
    expect(workflowBoards(m, T + 300)[0]?.total).toBe(3);
  });

  it('ends a run when its last helper stops and takes the board down 10 minutes later', () => {
    const m = fold([
      ...fanOut(3),
      stop(T + 5000, 'h0'),
      stop(T + 6000, 'h1'),
      stop(T + 9000, 'h2'),
    ]);
    const [b] = workflowBoards(m, T + 10_000);
    expect(b?.endedAt).toBe(T + 9000);
    expect(workflowBoards(m, T + 9000 + BOARD_LINGER_MS - 1)).toHaveLength(1);
    expect(workflowBoards(m, T + 9000 + BOARD_LINGER_MS)).toEqual([]);
  });

  it('a new helper during the 10 minutes reopens the same board', () => {
    const m = fold([
      ...fanOut(3),
      ...['h0', 'h1', 'h2'].map((id, i) => stop(T + 5000 + i, id)),
      start(T + 60_000, 'again'),
    ]);
    const boards = workflowBoards(m, T + 61_000);
    expect(boards).toHaveLength(1);
    expect(boards[0]).toMatchObject({ total: 4, running: 1, endedAt: null });
  });

  it('a later wave after the board came down is a new run', () => {
    const later = T + 5000 + BOARD_LINGER_MS + 1000;
    const m = fold([
      ...fanOut(3),
      ...['h0', 'h1', 'h2'].map((id) => stop(T + 5000, id)),
      ...fanOut(3, later).map((e) => ({ ...e, agentId: `w2-${e.agentId}` })),
    ]);
    expect(m.runs).toHaveLength(2);
    expect(workflowBoards(m, later + 5000)).toHaveLength(1);
    expect(workflowDay([])).toEqual({ runs: 0, helpers: 0 });
  });

  it('helpers still running when the session ends failed', () => {
    const m = fold([
      ...fanOut(3),
      stop(T + 4000, 'h0'),
      ev(T + 5000, { hook_event_name: 'SessionEnd' }),
    ]);
    const [b] = workflowBoards(m, T + 6000);
    expect(b).toMatchObject({ done: 1, failed: 2, running: 0, endedAt: T + 5000 });
  });

  it('a helper silent for an hour counts as failed', () => {
    const m = fold(fanOut(3));
    expect(workflowBoards(m, T + HELPER_LOST_MS - 1)[0]?.running).toBe(3);
    const [b] = workflowBoards(m, T + 2000 + HELPER_LOST_MS);
    expect(b).toMatchObject({ failed: 3, running: 0, endedAt: T + 2000 + HELPER_LOST_MS });
    expect(workflowBoards(m, T + 2000 + HELPER_LOST_MS + BOARD_LINGER_MS)).toEqual([]);
  });

  it('lists at most five finished helpers, newest first, running boards first', () => {
    const m = fold([
      ...fanOut(8),
      ...Array.from({ length: 7 }, (_, i) => stop(T + 20_000 + i, `h${i}`)),
    ]);
    const [b] = workflowBoards(m, T + 30_000);
    expect(b?.recent).toHaveLength(BOARD_RECENT);
    expect(b?.recent[0]?.at).toBe(T + 20_006);
  });

  it('sorts running boards before ended ones', () => {
    const second = (e: RoomEvent): RoomEvent => ({ ...e, sessionId: 'main-2', project: 'blog' });
    const m = fold([
      ...fanOut(3),
      ...['h0', 'h1', 'h2'].map((id) => stop(T + 5000, id)),
      ...fanOut(3, T + 6000).map(second),
    ]);
    expect(workflowBoards(m, T + 9000).map((b) => b.project)).toEqual(['blog', 'shop']);
  });

  it('main session events other than its end change nothing', () => {
    const m = fold(fanOut(3));
    expect(foldWorkflow(m, ev(T + 9, { hook_event_name: 'Stop' }))).toBe(m);
  });
});

describe('pruneWorkflows', () => {
  it('drops boards that came down and helpers that no longer count', () => {
    const m = fold([
      ...fanOut(3),
      ...['h0', 'h1', 'h2'].map((id) => stop(T + 5000, id)),
      start(T + 6000, 'lonely', 'x'),
    ]);
    // "lonely" joined the open board; a helper of another session waits alone.
    const alone = foldWorkflow(m, { ...start(T + 6000, 'solo'), sessionId: 's2' });
    expect(Object.keys(alone.waiting)).toEqual(['s2']);
    const later = T + 6000 + HELPER_LOST_MS + BOARD_LINGER_MS;
    const pruned = pruneWorkflows(alone, later);
    expect(pruned.runs).toEqual([]);
    expect(pruned.waiting).toEqual({});
    expect(pruneWorkflows(pruned, later)).toBe(pruned);
  });

  it('keeps what is still on show untouched', () => {
    const m = fold(fanOut(3));
    expect(pruneWorkflows(m, T + 5000)).toBe(m);
  });
});

describe('workflowDay', () => {
  it('counts the day’s runs and their helpers', () => {
    const later = T + 5000 + BOARD_LINGER_MS + 1000;
    const events = [
      ...fanOut(4),
      ...['h0', 'h1', 'h2', 'h3'].map((id) => stop(T + 5000, id)),
      ...fanOut(3, later).map((e) => ({ ...e, agentId: `w2-${e.agentId}` })),
    ];
    expect(workflowDay(events)).toEqual({ runs: 2, helpers: 7 });
  });
});

describe('resultLine', () => {
  it('keeps the first real line of a helper’s answer, short and without markdown', () => {
    expect(resultLine('\n\n**Found 3 bugs** in auth\nDetails…')).toBe('Found 3 bugs** in auth');
    expect(resultLine('- fixed it')).toBe('fixed it');
    expect(resultLine('## Summary\n\nAll routes check the session')).toBe(
      'All routes check the session',
    );
    expect(resultLine('# Only a heading')).toBe('Only a heading');
    expect(resultLine('x'.repeat(300))?.length).toBe(120);
    expect(resultLine('   \n  ')).toBeNull();
    expect(resultLine(42)).toBeNull();
  });

  it('hides secrets in the result', () => {
    expect(resultLine('token sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789')).not.toContain(
      'abcdefghijklmnop',
    );
  });

  it('is the message of a SubagentStop event only', () => {
    expect(stop(T, 'a', 'Done: 2 files')?.message).toBe('Done: 2 files');
    expect(stop(T, 'a')?.message).toBeNull();
  });
});

describe('parseWorkflowBoards', () => {
  const good = workflowBoards(fold([...fanOut(3), stop(T + 4000, 'h0', 'ok')]), T + 5000);

  it('keeps valid boards', () => {
    expect(parseWorkflowBoards(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });

  it('drops malformed boards and anything that is not a list', () => {
    expect(parseWorkflowBoards({})).toEqual([]);
    expect(parseWorkflowBoards([{ id: 'x' }, ...good])).toEqual(good);
    expect(parseWorkflowBoards([{ ...good[0], done: -1 }])).toEqual([]);
    const many = Array.from({ length: MAX_BOARDS + 3 }, () => good[0]);
    expect(parseWorkflowBoards(many)).toHaveLength(MAX_BOARDS);
  });
});
