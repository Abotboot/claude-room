import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  CIRCLE_RUNS,
  FAIL_REPEAT,
  NO_PROGRESS_MS,
  freshWatch,
  observe,
  pauseWatch,
  resumeWatch,
  stuckOf,
  type Watch,
} from '../src/shared/stuck';
import { hooks } from './fixtures/hooks';
import { createRoom, reduce, resolveAsk, tick } from '../src/shared/reducer';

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
const edit = (at: number) => ev(hooks.editStart, at);
const editEnd = (at: number) => ev(hooks.editEnd, at);
const run = (events: RoomEvent[], w: Watch = freshWatch(0)) =>
  events.reduce((acc, e) => observe(acc, e, false), w);

describe('same error repeated', () => {
  it(`flags the same failure ${FAIL_REPEAT} times within 10 minutes`, () => {
    const w = run([0, 1, 2].map((i) => bashFail('npm test', i * MIN)));
    expect(stuckOf(w, 'working', 3 * MIN)).toMatchObject({
      reason: 'same-error',
      text: `Hit the same error ${FAIL_REPEAT} times`,
    });
  });

  it('not for failures spread out over more than 10 minutes, or different errors', () => {
    expect(
      stuckOf(run([0, 6, 12].map((m) => bashFail('npm test', m * MIN))), 'working', 12 * MIN),
    ).toBeNull();
    const mixed = run([
      bashFail('npm test', 0),
      bashFail('npm run lint', MIN),
      bashFail('npm test', 2 * MIN),
    ]);
    expect(stuckOf(mixed, 'working', 2 * MIN)).toBeNull();
  });
});

describe('going in circles', () => {
  it(`flags the same command ${CIRCLE_RUNS} times in a row`, () => {
    const w = run(Array.from({ length: CIRCLE_RUNS }, (_, i) => bash('npm test', i * MIN)));
    expect(stuckOf(w, 'working', CIRCLE_RUNS * MIN)?.reason).toBe('circles');
  });

  it('a normal fix loop (test, edit and save, test …) is not stuck', () => {
    const loop = Array.from({ length: 8 }, (_, i) => [
      bash('npm test', i * 2 * MIN),
      edit(i * 2 * MIN + MIN),
      editEnd(i * 2 * MIN + MIN + 1),
    ]).flat();
    expect(stuckOf(run(loop), 'working', 16 * MIN)).toBeNull();
  });
});

describe('no progress', () => {
  it('hints after 15 minutes of work with nothing finished', () => {
    const w = run([bash('ls', MIN), bashEnd('ls', MIN + 1_000)]);
    expect(stuckOf(w, 'working', NO_PROGRESS_MS - 1)).toBeNull();
    expect(stuckOf(w, 'working', NO_PROGRESS_MS + MIN)).toMatchObject({
      reason: 'no-progress',
      text: 'No progress for 16 minutes',
    });
  });

  it('a saved edit, passing tests, a finished todo or a new prompt count as progress', () => {
    const late = NO_PROGRESS_MS + 5 * MIN;
    expect(stuckOf(run([editEnd(late - MIN)]), 'working', late)).toBeNull();
    expect(
      stuckOf(
        run([
          ev(
            {
              ...hooks.bashStart,
              hook_event_name: 'PostToolUse',
              tool_input: { command: 'npm test' },
            },
            late - MIN,
          ),
        ]),
        'working',
        late,
      ),
    ).toBeNull();
    expect(
      stuckOf(observe(freshWatch(0), bash('ls', late - MIN), true), 'working', late),
    ).toBeNull();
    expect(stuckOf(run([ev(hooks.prompt, late - MIN)]), 'working', late)).toBeNull();
  });
});

describe('only while working', () => {
  it('an agent waiting for you, idle or done is never stuck', () => {
    const w = run([0, 1, 2].map((i) => bashFail('npm test', i * MIN)));
    for (const status of ['asking', 'idle', 'done', 'leaving'] as const)
      expect(stuckOf(w, status, 3 * MIN)).toBeNull();
  });

  it('progress clears a same-error flag', () => {
    const w = run([...[0, 1, 2].map((i) => bashFail('npm test', i * MIN)), editEnd(3 * MIN)]);
    expect(stuckOf(w, 'working', 4 * MIN)).toBeNull();
  });

  it('never keeps command text, only short hashes', () => {
    const w = run([
      bash('curl -H "Authorization: Bearer abc123" x', 0),
      bashFail('psql secret', MIN),
    ]);
    expect(JSON.stringify(w)).not.toMatch(/Bearer|abc123|psql|secret/);
  });
});

const bashEnd = (command: string, at: number) =>
  ev(
    {
      ...hooks.bashStart,
      hook_event_name: 'PostToolUse',
      tool_input: { command },
      tool_response: { stdout: 'ok', stderr: '', interrupted: false },
    },
    at,
  );

describe('review fixes', () => {
  it('time spent waiting for your answer is not "no progress"', () => {
    const asked = pauseWatch(run([bash('ls', MIN), bashEnd('ls', MIN + 1_000)]), 2 * MIN);
    const back = resumeWatch(asked, 22 * MIN);
    expect(stuckOf(back, 'working', 23 * MIN)).toBeNull();
    expect(stuckOf(back, 'working', 2 * MIN + NO_PROGRESS_MS + 20 * MIN)?.reason).toBe(
      'no-progress',
    );
  });

  it('one long command (a 20 minute build) is not "no progress"', () => {
    const w = run([bash('make all', 0)]);
    expect(stuckOf(w, 'working', 20 * MIN)).toBeNull();
    const done = observe(w, bashEnd('make all', 20 * MIN), false);
    expect(stuckOf(done, 'working', 21 * MIN)).toBeNull();
  });

  it('short tools still count toward "no progress"', () => {
    const events = Array.from({ length: 16 }, (_, i) => [
      bash(`cat f${i}`, i * MIN),
      bashEnd(`cat f${i}`, i * MIN + 1_000),
    ]).flat();
    expect(stuckOf(run(events), 'working', 16 * MIN)?.reason).toBe('no-progress');
  });

  it('progress between runs of the same command resets "circles"', () => {
    const events = Array.from({ length: CIRCLE_RUNS }, (_, i) => [
      bash('npm test', i * MIN),
      ev(
        {
          ...hooks.bashStart,
          hook_event_name: 'PostToolUse',
          tool_input: { command: 'npm test' },
          tool_response: { stdout: 'Tests 3 passed', stderr: '', interrupted: false },
        },
        i * MIN + 1_000,
      ),
    ]).flat();
    const w = run(events);
    expect(w.cmdRuns).toBeLessThan(CIRCLE_RUNS);
    expect(stuckOf(w, 'working', CIRCLE_RUNS * MIN)).toBeNull();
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
});
