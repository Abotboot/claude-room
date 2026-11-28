import { describe, expect, it } from 'vitest';
import { costAlert, parseLimit } from '../web/src/ui/cost-limit';

describe('parseLimit', () => {
  it('accepts a positive dollar amount', () => {
    expect(parseLimit('5')).toBe(5);
    expect(parseLimit(' 12.50 ')).toBe(12.5);
    expect(parseLimit('$3')).toBe(3);
  });

  it('treats empty, zero, negative or junk as no limit', () => {
    for (const v of ['', '0', '-2', 'abc', null, '1e9999']) expect(parseLimit(v)).toBeNull();
  });
});

describe('costAlert', () => {
  it('is over once today passes the limit, and warns once per day', () => {
    expect(costAlert(4.99, 5, null, '2026-11-28')).toEqual({ over: false, warn: false });
    expect(costAlert(5.01, 5, null, '2026-11-28')).toEqual({ over: true, warn: true });
    expect(costAlert(6, 5, '2026-11-28', '2026-11-28')).toEqual({ over: true, warn: false });
    expect(costAlert(6, 5, '2026-11-27', '2026-11-28')).toEqual({ over: true, warn: true });
  });

  it('never alerts without a limit or a cost', () => {
    expect(costAlert(100, null, null, '2026-11-28')).toEqual({ over: false, warn: false });
    expect(costAlert(null, 5, null, '2026-11-28')).toEqual({ over: false, warn: false });
  });
});
