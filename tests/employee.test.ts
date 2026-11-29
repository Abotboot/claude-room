import { describe, expect, it } from 'vitest';
import { employeeOfTheMonth, MONTH_MS } from '../src/shared/employee';
import type { RoomEvent } from '../src/shared/events';

const now = Date.UTC(2026, 10, 29);
const ev = (project: string, at: number, kind: RoomEvent['kind'] = 'tool_start') =>
  ({ kind, project, at, sessionId: 's', cwd: `/x/${project}` }) as unknown as RoomEvent;

describe('employeeOfTheMonth', () => {
  it('is the project that got the most done in the last 30 days', () => {
    const events = [
      ev('api', now - 1000),
      ev('api', now - 2000),
      ev('web', now - 3000),
      ev('web', now - 4000),
      ev('web', now - 5000),
      ev('old', now - MONTH_MS - 1),
      ev('old', now - MONTH_MS - 2),
      ev('old', now - MONTH_MS - 3),
      ev('old', now - MONTH_MS - 4),
      ev('api', now - 10, 'prompt'),
    ];
    expect(employeeOfTheMonth(events, now)).toBe('web');
  });

  it('nobody when the month was quiet', () => {
    expect(employeeOfTheMonth([], now)).toBeNull();
    expect(employeeOfTheMonth([ev('api', now - 1, 'prompt')], now)).toBeNull();
  });

  it('a tie goes to the name first in order, so every tab agrees', () => {
    expect(employeeOfTheMonth([ev('b', now - 1), ev('a', now - 2)], now)).toBe('a');
  });
});
