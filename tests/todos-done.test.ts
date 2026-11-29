import { describe, expect, it } from 'vitest';
import { newlyDone, type Todo } from '../src/shared/todos';

const t = (id: string, status: Todo['status']): Todo => ({ id, text: id, status });

describe('newlyDone', () => {
  it('counts tasks that moved into Done', () => {
    expect(
      newlyDone(
        [t('a', 'in_progress'), t('b', 'pending')],
        [t('a', 'completed'), t('b', 'pending')],
      ),
    ).toBe(1);
  });

  it('ignores tasks that were already done, new tasks, and an empty start', () => {
    expect(newlyDone([t('a', 'completed')], [t('a', 'completed')])).toBe(0);
    expect(newlyDone([], [t('a', 'completed')])).toBe(0);
    expect(newlyDone([t('a', 'pending')], [t('a', 'pending'), t('b', 'completed')])).toBe(0);
  });
});
