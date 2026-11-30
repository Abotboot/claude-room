import { describe, expect, it } from 'vitest';
import {
  emptyCoinAcc,
  emptyLedger,
  earn,
  earnCiGreen,
  foldCoins,
  MAX_FAILURES,
  openBugs,
  squash,
  type CoinLedger,
} from '../src/shared/coin-ledger';
import { COIN_RULES, COIN_SOURCES, FAILURE_ID, failureId, payable } from '../src/shared/coin-rules';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';

const ev = (at: number, payload: Record<string, unknown>): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};
const who = (session = 'shop-1') => ({ session_id: session, cwd: '/home/dev/shop' });
const hook = (name: string, extra: object = {}, session?: string) => ({
  ...who(session),
  hook_event_name: name,
  ...extra,
});
const bash = (name: string, command: string, session?: string) =>
  hook(name, { tool_name: 'Bash', tool_input: { command } }, session);
const todo = (a: string, b: string) =>
  hook('PreToolUse', {
    tool_name: 'TodoWrite',
    tool_input: {
      todos: [
        { content: 'one', status: a, activeForm: 'one' },
        { content: 'two', status: b, activeForm: 'two' },
      ],
    },
  });
const day = (d: number, hour: number, minute = 0) => new Date(2026, 10, d, hour, minute).getTime();
const fold = (events: RoomEvent[], github = false): CoinLedger =>
  foldCoins(emptyCoinAcc(), events, github).ledger;

describe('coin rules', () => {
  it('pays each source up to its daily cap and never below zero', () => {
    for (const s of COIN_SOURCES) {
      const { coins, dailyCap } = COIN_RULES[s];
      expect(payable(s, 0)).toBe(coins);
      expect(payable(s, dailyCap)).toBe(0);
      expect(payable(s, dailyCap - 1, 10)).toBe(1);
      expect(payable(s, 0, -3)).toBe(0);
      expect(dailyCap % coins).toBe(0);
    }
  });

  it('names a failure the same way every time, as 16 hex characters', () => {
    const f = { sessionId: 's', agentId: null, at: 5, tool: 'Bash' };
    expect(failureId(f)).toMatch(FAILURE_ID);
    expect(failureId(f)).toBe(failureId({ ...f }));
    expect(failureId(f)).not.toBe(failureId({ ...f, at: 6 }));
    expect(failureId(f)).not.toBe(failureId({ ...f, agentId: 'a' }));
  });
});

describe('earning from real work', () => {
  it('pays for tasks that move to done, once each', () => {
    const l = fold([
      ev(day(23, 9), todo('in_progress', 'pending')),
      ev(day(23, 10), todo('completed', 'in_progress')),
      ev(day(23, 11), todo('completed', 'completed')),
      ev(day(23, 12), todo('completed', 'completed')),
    ]);
    expect(l.today.task).toBe(2 * COIN_RULES.task.coins);
    expect(l.earned).toBe(4);
  });

  it('pays for a session once, and never for a helper ending', () => {
    const l = fold([
      ev(day(23, 9), hook('SessionEnd')),
      ev(day(23, 10), hook('SessionEnd')),
      ev(day(23, 11), hook('SubagentStop', { agent_id: 'a1' })),
      ev(day(23, 12), hook('SessionEnd', { agent_id: 'a1' }, 'shop-2')),
    ]);
    expect(l.today.session).toBe(COIN_RULES.session.coins);
    expect(l.paidSessions).toEqual(['shop-1']);
  });

  it('pays once when the same agent gets a failed tool to work', () => {
    const l = fold([
      ev(day(23, 9), bash('PostToolUseFailure', 'npm test')),
      ev(day(23, 9, 1), bash('PostToolUseFailure', 'npm test')),
      ev(day(23, 9, 2), bash('PostToolUse', 'npm test', 'other')),
      ev(day(23, 9, 3), bash('PostToolUse', 'npm test')),
      ev(day(23, 9, 4), bash('PostToolUse', 'npm test')),
    ]);
    expect(l.today.fix).toBe(COIN_RULES.fix.coins);
    expect(l.failures).toHaveLength(2);
    expect(l.failures.every((f) => f.fixed)).toBe(true);
    expect(l.recent.map((r) => r.source)).toEqual(['fix']);
  });

  it('pays for merged pull requests only while GitHub is on', () => {
    const merge = [ev(day(23, 9), bash('PostToolUse', 'gh pr merge 4'))];
    expect(fold(merge, false).earned).toBe(0);
    expect(fold(merge, true).today.pr).toBe(COIN_RULES.pr.coins);
  });

  it('caps a flood of fake events at the daily limit', () => {
    const spam = Array.from({ length: 200 }, (_, i) =>
      ev(day(23, 9) + i, hook('SessionEnd', {}, `spam-${i}`)),
    );
    const l = fold(spam);
    expect(l.today.session).toBe(COIN_RULES.session.dailyCap);
    expect(l.earned).toBe(COIN_RULES.session.dailyCap);
    expect(l.recent.length).toBeLessThanOrEqual(12);
  });

  it('starts the daily counts again on a new day', () => {
    const spam = (d: number) =>
      Array.from({ length: 10 }, (_, i) => ev(day(d, 9) + i, hook('SessionEnd', {}, `s${d}-${i}`)));
    const l = fold([...spam(23), ...spam(24)]);
    expect(l.earned).toBe(2 * COIN_RULES.session.dailyCap);
    expect(l.today.session).toBe(COIN_RULES.session.dailyCap);
  });

  it('counts events in the same millisecond and keeps the newest time', () => {
    const at = day(23, 9);
    const l = fold([ev(at, hook('SessionEnd', {}, 'x')), ev(at, hook('SessionEnd', {}, 'y'))]);
    expect(l.today.session).toBe(2 * COIN_RULES.session.coins);
    expect(l.until).toBe(at);
  });

  it('keeps at most so many failures, the newest', () => {
    const fails = Array.from({ length: MAX_FAILURES + 5 }, (_, i) =>
      ev(day(23, 9) + i, bash('PostToolUseFailure', 'x')),
    );
    const l = fold(fails);
    expect(l.failures).toHaveLength(MAX_FAILURES);
    expect(l.failures.at(-1)?.at).toBe(day(23, 9) + MAX_FAILURES + 4);
  });

  it('never changes the ledger it was given', () => {
    const start = earn(emptyLedger(), 'task', day(23, 9));
    const frozen = JSON.stringify(start);
    earn(start, 'task', day(23, 10));
    foldCoins(emptyCoinAcc(start), [ev(day(23, 11), hook('SessionEnd'))], false);
    expect(JSON.stringify(start)).toBe(frozen);
  });
});

describe('checks turning green', () => {
  it('pays once per pull request per day', () => {
    let l = earnCiGreen(emptyLedger(), 'o/r#1', day(23, 9));
    l = earnCiGreen(l, 'o/r#1', day(23, 10));
    l = earnCiGreen(l, 'o/r#2', day(23, 10));
    expect(l.today.ci).toBe(2 * COIN_RULES.ci.coins);
    l = earnCiGreen(l, 'o/r#1', day(24, 9));
    expect(l.today.ci).toBe(COIN_RULES.ci.coins);
    expect(l.earned).toBe(3 * COIN_RULES.ci.coins);
  });
});

describe('Bug Hunt squash', () => {
  const failed = fold([
    ev(day(23, 9), bash('PostToolUseFailure', 'npm test')),
    ev(day(23, 10), bash('PostToolUseFailure', 'npm run lint')),
  ]);
  const [first] = openBugs(failed);

  it('pays a coin for a real failure, once', () => {
    if (!first) throw new Error('no bug');
    const r = squash(failed, first.id, day(23, 11));
    expect(r.ok && r.coins).toBe(COIN_RULES.bug.coins);
    if (!r.ok) return;
    expect(squash(r.ledger, first.id, day(23, 11))).toEqual({ ok: false, error: 'squashed' });
    expect(openBugs(r.ledger).map((b) => b.id)).not.toContain(first.id);
  });

  it('refuses a made-up failure id', () => {
    expect(squash(failed, '0123456789abcdef', day(23, 11))).toEqual({
      ok: false,
      error: 'unknown',
    });
  });

  it('stops paying at the daily cap but still marks the bug', () => {
    const full = {
      ...failed,
      day: failed.day,
      today: { ...failed.today, bug: COIN_RULES.bug.dailyCap },
    };
    const r = squash(full, first?.id ?? '', day(23, 11));
    expect(r.ok && r.coins).toBe(0);
    expect(r.ok && r.ledger.squashed).toEqual([first?.id]);
  });

  it('lists the newest bugs first', () => {
    expect(openBugs(failed).map((b) => b.at)).toEqual([day(23, 10), day(23, 9)]);
  });
});
