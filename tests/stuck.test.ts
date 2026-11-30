import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  EDIT_REPEAT,
  FAIL_REPEAT,
  QUIET_MS,
  freshWatch,
  observe,
  pauseWatch,
  privateWatch,
  resumeWatch,
  stuckOf,
  type Watch,
} from '../src/shared/stuck';
import { minutes, stuckText } from '../src/shared/stuck-text';
import { privateState } from '../src/shared/privacy';
import { hooks } from './fixtures/hooks';
import { createRoom, reduce, resolveAsk, tick } from '../src/shared/reducer';
import type { AgentStatus } from '../src/shared/state';

const MIN = 60_000;
const ev = (payload: unknown, at: number): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const bash = (command: string, at: number) =>
  ev({ ...hooks.bashStart, tool_input: { command } }, at);
const bashFail = (command: string, at: number) =>
  ev({ ...hooks.bashFail, tool_input: { command } }, at);
const bashEnd = (command: string, at: number, stdout = 'ok') =>
  ev(
    {
      ...hooks.bashStart,
      hook_event_name: 'PostToolUse',
      tool_input: { command },
      tool_response: { stdout, stderr: '', interrupted: false },
    },
    at,
  );
const edit = (at: number, file = '/home/dev/shop/src/auth/auth.service.ts') =>
  ev({ ...hooks.editStart, tool_input: { ...hooks.editStart.tool_input, file_path: file } }, at);
const editEnd = (at: number) => ev(hooks.editEnd, at);
const run = (events: RoomEvent[], w: Watch = freshWatch(0)) =>
  events.reduce((acc, e) => observe(acc, e, false), w);
const at = (now: number, status: AgentStatus = 'working') => ({ status, now });

/** Run, fail, edit: the test fails, the agent edits the same file, again and again. */
const failEditLoop = (rounds: number, cmd = (i: number) => `npm test -- t${i}`) =>
  Array.from({ length: rounds }, (_, i) => [
    bash(cmd(i), i * MIN),
    bashFail(cmd(i), i * MIN + 10_000),
    edit(i * MIN + 20_000),
    editEnd(i * MIN + 30_000),
  ]).flat();

describe('same command failing', () => {
  it(`flags the same failure ${FAIL_REPEAT} times within 10 minutes, in plain words`, () => {
    const w = run([0, 2, 4, 6].map((m) => bashFail('npm test', m * MIN)));
    expect(stuckOf(w, at(6 * MIN))).toEqual({
      reason: 'same-error',
      text: 'npm test failed 4 times in 6 minutes',
      plain: 'The same step failed 4 times in 6 minutes',
    });
  });

  it('counts failures even with edits in between (the fix is not working)', () => {
    const events = [0, 1, 2].flatMap((m) => [bashFail('npm test', m * MIN), editEnd(m * MIN + 1)]);
    expect(stuckOf(run(events), at(3 * MIN))?.reason).toBe('same-error');
  });

  it('not for failures spread over more than 10 minutes, or different commands', () => {
    const spread = run([0, 6, 12].map((m) => bashFail('npm test', m * MIN)));
    expect(stuckOf(spread, at(12 * MIN))).toBeNull();
    const mixed = run([
      bashFail('npm test', 0),
      bashFail('npm run lint', MIN),
      bashFail('npm test', 2 * MIN),
    ]);
    expect(stuckOf(mixed, at(2 * MIN))).toBeNull();
  });

  it('clears when the same command passes, or tests pass, or a todo is done', () => {
    const fails = run([0, 1, 2].map((m) => bashFail('npm test', m * MIN)));
    expect(stuckOf(observe(fails, bashEnd('npm test', 3 * MIN), false), at(3 * MIN))).toBeNull();
    const passed = observe(fails, bashEnd('npx vitest', 3 * MIN, 'Tests 3 passed'), false);
    expect(stuckOf(passed, at(3 * MIN))).toBeNull();
    expect(stuckOf(observe(fails, bash('ls', 3 * MIN), true), at(3 * MIN))).toBeNull();
    // Another command passing is not progress on this one.
    expect(stuckOf(observe(fails, bashEnd('ls', 3 * MIN), false), at(3 * MIN))).not.toBeNull();
  });

  it('a new prompt starts a clean slate', () => {
    const fails = run([0, 1, 2].map((m) => bashFail('npm test', m * MIN)));
    expect(stuckOf(observe(fails, ev(hooks.prompt, 3 * MIN), false), at(3 * MIN))).toBeNull();
  });
});

describe('same file edited again and again', () => {
  it(`flags ${EDIT_REPEAT} edits of one file in 10 minutes with failures in between`, () => {
    const w = run(failEditLoop(EDIT_REPEAT));
    expect(stuckOf(w, at(6 * MIN))).toEqual({
      reason: 'edit-loop',
      text: 'Edited auth.service.ts 6 times in 5 minutes, with failures in between',
      plain: 'Edited the same file 6 times in 5 minutes, with failures in between',
    });
  });

  it('not without failures, not for fewer edits, not across different files', () => {
    const clean = Array.from({ length: 8 }, (_, i) => [edit(i * MIN), editEnd(i * MIN + 1)]);
    expect(stuckOf(run(clean.flat()), at(8 * MIN))).toBeNull();
    expect(stuckOf(run(failEditLoop(EDIT_REPEAT - 1)), at(6 * MIN))).toBeNull();
    const files = Array.from({ length: 8 }, (_, i) => [
      bashFail(`t${i}`, i * MIN),
      edit(i * MIN + 1, `/src/f${i % 2}.ts`),
    ]);
    expect(stuckOf(run(files.flat()), at(8 * MIN))).toBeNull();
  });

  it('clears when tests pass or the agent moves to another file', () => {
    const w = run(failEditLoop(EDIT_REPEAT));
    const passed = observe(w, bashEnd('npm test', 7 * MIN, 'Tests 9 passed'), false);
    expect(stuckOf(passed, at(7 * MIN))).toBeNull();
    expect(stuckOf(observe(w, edit(7 * MIN, '/src/other.ts'), false), at(7 * MIN))).toBeNull();
  });
});

describe('nothing new while working', () => {
  it('flags 10 minutes with no event once the last tool ended', () => {
    const w = run([bash('ls', MIN), bashEnd('ls', MIN + 1_000)]);
    expect(stuckOf(w, at(MIN + QUIET_MS - 1))).toBeNull();
    expect(stuckOf(w, at(MIN + 1_000 + 12 * MIN))).toEqual({
      reason: 'quiet',
      text: 'Nothing new for 12 minutes',
      plain: 'Nothing new for 12 minutes',
    });
  });

  it('a long tool still running (a big test run, a build) is not quiet', () => {
    const w = run([bash('make all', 0)]);
    expect(stuckOf(w, at(40 * MIN))).toBeNull();
    const two = run([bash('a', 0), bash('b', 1), bashEnd('a', 2)]);
    expect(stuckOf(two, at(40 * MIN))).toBeNull();
  });

  it('never while waiting for your answer, or for its helpers', () => {
    const w = run([bash('ls', 0), bashEnd('ls', 1)]);
    expect(stuckOf(pauseWatch(w, 2), at(30 * MIN))).toBeNull();
    expect(stuckOf(w, { ...at(30 * MIN), waitingOnHelpers: true })).toBeNull();
    const back = resumeWatch(pauseWatch(w, 2), 20 * MIN);
    expect(stuckOf(back, at(25 * MIN))).toBeNull();
    expect(stuckOf(back, at(31 * MIN))?.reason).toBe('quiet');
  });
});

describe('interrupted turn (Esc): waiting for your next task', () => {
  const idle = (t: number) =>
    ev(
      {
        ...hooks.prompt,
        hook_event_name: 'Notification',
        notification_type: 'idle_prompt',
        message: 'Claude is waiting for your input',
      },
      t,
    );

  it('a prompt, then idle_prompt, then 15 quiet minutes is not stuck', () => {
    const w = run([ev(hooks.prompt, 0), bash('sleep 99', MIN), idle(2 * MIN)]);
    expect(stuckOf(w, at(2 * MIN + 15 * MIN))).toBeNull();
  });

  it('the reducer agrees: no stuck flag after a long idle wait', () => {
    const s = [ev(hooks.prompt, 0), idle(MIN)].reduce(reduce, createRoom());
    const later = tick(s, MIN + 15 * MIN);
    expect(Object.values(later.agents)[0]?.stuck).toBeNull();
  });

  it('the next task starts the quiet clock again', () => {
    const w = run([ev(hooks.prompt, 0), idle(MIN), ev(hooks.prompt, 5 * MIN)]);
    expect(stuckOf(w, at(10 * MIN))).toBeNull();
    expect(stuckOf(w, at(16 * MIN))?.reason).toBe('quiet');
  });
});

describe('only while working', () => {
  it('an agent waiting for you, idle or done is never stuck', () => {
    const w = run([0, 1, 2].map((i) => bashFail('npm test', i * MIN)));
    for (const status of ['asking', 'idle', 'done', 'leaving'] as const)
      expect(stuckOf(w, at(3 * MIN, status))).toBeNull();
    expect(stuckOf(w, at(3 * MIN, 'error'))).not.toBeNull();
  });
});

describe('wording and privacy', () => {
  it('never says 0 minutes', () => {
    expect(minutes(0)).toBe('1 minute');
    expect(minutes(90_000)).toBe('2 minutes');
    expect(stuckText('same-error', 3, 0, null).text).toBe(
      'The same step failed 3 times in 1 minute',
    );
    expect(stuckText('edit-loop', 6, 0, null).text).toMatch(/^Edited the same file/);
  });

  it('keeps only redacted labels, and privacy views drop them', () => {
    const w = run([
      bashFail('curl -H "Authorization: Bearer abc123def456" x', 0),
      edit(MIN, '/home/dev/secret-plan.ts'),
    ]);
    expect(JSON.stringify(w)).not.toMatch(/abc123def456/);
    const p = privateWatch(w);
    expect(p.failLabel).toBeNull();
    expect(p.editLabel).toBeNull();
    expect(privateWatch(p)).toBe(p);
  });

  it('privacy mode shows the plain line, without the command', () => {
    let s = createRoom();
    for (const e of [
      ev(hooks.sessionStart, 0),
      ...[1, 2, 3].map((m) => bashFail('npm test', m * MIN)),
    ])
      s = reduce(s, e);
    const agent = Object.values(privateState(s).agents)[0];
    expect(agent?.stuck?.text).toBe('The same step failed 3 times in 2 minutes');
    expect(JSON.stringify(agent)).not.toMatch(/npm test/);
  });
});

describe('stuck detector in the room', () => {
  it('an agent you answered after 20 minutes is not flagged', () => {
    let s = createRoom();
    for (const e of [
      ev(hooks.sessionStart, 0),
      bash('ls', MIN),
      bashEnd('ls', MIN + 1_000),
      ev(hooks.permission, 2 * MIN),
    ])
      s = reduce(s, e);
    const id = Object.keys(s.agents)[0] as string;
    expect(s.agents[id]?.status).toBe('asking');
    s = tick(resolveAsk(s, id, 'allow', 22 * MIN), 23 * MIN);
    expect(s.agents[id]?.stuck).toBeNull();
  });

  it('a main agent waiting on a busy helper is not quiet; it is once helpers finish', () => {
    let s = createRoom();
    for (const e of [
      ev(hooks.prompt, 0),
      bash('ls', 1_000),
      bashEnd('ls', 2_000),
      ev(hooks.subStart, 3_000),
      ev(hooks.subTool, 9 * MIN),
    ])
      s = reduce(s, e);
    s = tick(s, 15 * MIN);
    expect(s.agents['sess-1']?.stuck).toBeNull();
    s = reduce(s, ev(hooks.subStop, 15 * MIN));
    s = tick(s, 15 * MIN + 5_000);
    expect(s.agents['sess-1']?.stuck?.reason).toBe('quiet');
  });

  it('clears by itself when work moves on', () => {
    let s = createRoom();
    for (const e of [ev(hooks.prompt, 0), ...[1, 2, 3].map((m) => bashFail('npm test', m * MIN))])
      s = reduce(s, e);
    expect(s.agents['sess-1']?.stuck?.reason).toBe('same-error');
    s = reduce(s, bashEnd('npm test', 4 * MIN));
    expect(s.agents['sess-1']?.stuck).toBeNull();
  });
});
