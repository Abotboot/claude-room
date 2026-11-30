import { describe, expect, it } from 'vitest';
import {
  MAX_DAILY_BUDGET,
  budgetLevel,
  budgetNoticeText,
  localDay,
  noneSeen,
  parseBudgetInput,
  parseSeen,
  planBudgetNotice,
} from '../src/shared/budget';
import { emptyConfig, parseConfig, withDailyBudget, withProjectLook } from '../src/shared/config';
import { BUDGET_DIM, applyMatrix, moodMatrix, sceneMatrix } from '../web/src/look/moods';

describe('parseBudgetInput', () => {
  it('accepts a positive amount, with or without the dollar sign, rounded to cents', () => {
    expect(parseBudgetInput('5')).toBe(5);
    expect(parseBudgetInput(' 12.50 ')).toBe(12.5);
    expect(parseBudgetInput('$3')).toBe(3);
    expect(parseBudgetInput('$ 7.255')).toBe(7.26);
  });

  it('treats empty, zero, negative, junk or too big as no budget', () => {
    for (const v of ['', ' ', '0', '-2', 'abc', null, '1e9999', '0.001', 'Infinity'])
      expect(parseBudgetInput(v)).toBeNull();
    expect(parseBudgetInput(String(MAX_DAILY_BUDGET + 1))).toBeNull();
    expect(parseBudgetInput(String(MAX_DAILY_BUDGET))).toBe(MAX_DAILY_BUDGET);
  });
});

describe('budgetLevel', () => {
  it('is off without a budget', () => {
    expect(budgetLevel(100, null)).toBe('off');
    expect(budgetLevel(100, 0)).toBe('off');
  });

  it('is calm below 80%, near from 80% and over from 100%', () => {
    expect(budgetLevel(null, 10)).toBe('ok');
    expect(budgetLevel(Number.NaN, 10)).toBe('ok');
    expect(budgetLevel(7.99, 10)).toBe('ok');
    expect(budgetLevel(8, 10)).toBe('near');
    expect(budgetLevel(9.99, 10)).toBe('near');
    expect(budgetLevel(10, 10)).toBe('over');
    expect(budgetLevel(25, 10)).toBe('over');
  });
});

describe('planBudgetNotice', () => {
  const day = '2026-11-30';

  it('shows nothing while calm or off', () => {
    expect(planBudgetNotice('ok', noneSeen(), day)).toEqual({ notice: null, seen: noneSeen() });
    expect(planBudgetNotice('off', noneSeen(), day).notice).toBeNull();
  });

  it('shows the near note once per day', () => {
    const first = planBudgetNotice('near', noneSeen(), day);
    expect(first).toEqual({ notice: 'near', seen: { near: day, over: null } });
    expect(planBudgetNotice('near', first.seen, day).notice).toBeNull();
    expect(planBudgetNotice('near', first.seen, '2026-12-01').notice).toBe('near');
  });

  it('shows the over note once per day, and no near note after it', () => {
    const over = planBudgetNotice('over', noneSeen(), day);
    expect(over).toEqual({ notice: 'over', seen: { near: day, over: day } });
    expect(planBudgetNotice('over', over.seen, day).notice).toBeNull();
    expect(planBudgetNotice('near', over.seen, day).notice).toBeNull();
    expect(planBudgetNotice('over', over.seen, '2026-12-01').notice).toBe('over');
  });

  it('goes from near to over on the same day', () => {
    const near = planBudgetNotice('near', noneSeen(), day);
    expect(planBudgetNotice('over', near.seen, day).notice).toBe('over');
  });
});

describe('parseSeen', () => {
  it('reads stored days and drops anything broken', () => {
    expect(parseSeen({ near: '2026-11-30', over: null })).toEqual({
      near: '2026-11-30',
      over: null,
    });
    expect(parseSeen(null)).toEqual(noneSeen());
    expect(parseSeen({ near: 5 })).toEqual(noneSeen());
    expect(parseSeen({ near: 'x'.repeat(50), over: null })).toEqual(noneSeen());
  });
});

describe('budgetNoticeText', () => {
  it('says agents keep working, and hides amounts in privacy mode', () => {
    const near = budgetNoticeText('near', '$8.00', '$10.00', false);
    expect(near).toContain('$8.00');
    expect(near).toContain('Agents keep working.');
    const over = budgetNoticeText('over', '$12.00', '$10.00', false);
    expect(over).toContain('over your $10.00 daily budget');
    for (const n of ['near', 'over'] as const) {
      const hidden = budgetNoticeText(n, '$12.00', '$10.00', true);
      expect(hidden).not.toContain('$');
      expect(hidden).toContain('Agents keep working.');
    }
  });
});

describe('localDay', () => {
  it('is the local calendar day, zero padded', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('config validation for the daily budget', () => {
  it('keeps a valid budget and rounds it to cents', () => {
    expect(parseConfig({ ...emptyConfig(), dailyBudgetUsd: 5 })?.dailyBudgetUsd).toBe(5);
    expect(parseConfig({ ...emptyConfig(), dailyBudgetUsd: 4.567 })?.dailyBudgetUsd).toBe(4.57);
  });

  it('has no budget unless one is set', () => {
    expect(parseConfig(emptyConfig())).toEqual(emptyConfig());
    expect('dailyBudgetUsd' in (parseConfig(emptyConfig()) ?? {})).toBe(false);
  });

  it('rejects a budget out of bounds or of the wrong type', () => {
    for (const bad of [0, -1, MAX_DAILY_BUDGET + 1, '5', null, Number.NaN, 0.001])
      expect(parseConfig({ ...emptyConfig(), dailyBudgetUsd: bad })).toBeNull();
  });

  it('sets and clears the budget without touching the projects', () => {
    const looks = withProjectLook(emptyConfig(), 'shop', { name: 'Shop' });
    const on = withDailyBudget(looks, 12.5);
    expect(on).toEqual({ ...looks, dailyBudgetUsd: 12.5 });
    expect(looks).not.toHaveProperty('dailyBudgetUsd');
    expect(withDailyBudget(on, null)).toEqual(looks);
    // A character edit keeps the budget.
    expect(withProjectLook(on, 'shop', { name: 'Shoppy' }).dailyBudgetUsd).toBe(12.5);
  });
});

describe('sceneMatrix', () => {
  it('is no filter when not dimmed and natural', () => {
    expect(sceneMatrix('natural', false)).toBeNull();
    expect(sceneMatrix('warm', false)).toEqual(moodMatrix('warm'));
  });

  it('dims slightly over budget, on top of any mood', () => {
    expect(sceneMatrix('natural', true)).toEqual(BUDGET_DIM);
    const [r, g, b] = applyMatrix(BUDGET_DIM, [200, 200, 200]);
    expect(r).toBeLessThan(200);
    expect(r).toBeGreaterThan(150);
    expect(g).toBe(r);
    expect(b).toBeGreaterThanOrEqual(r);
    const warm = applyMatrix(moodMatrix('warm') ?? [], [200, 200, 200]);
    const dimWarm = applyMatrix(sceneMatrix('warm', true) ?? [], [200, 200, 200]);
    expect(dimWarm[0]).toBeLessThan(warm[0]);
  });
});
