import { describe, expect, it } from 'vitest';
import { topProject } from '../src/shared/employee';

describe('topProject', () => {
  it('picks the biggest count; a tie goes to the name first in order, so every tab agrees', () => {
    expect(topProject({})).toBeNull();
    expect(topProject({ b: 3, a: 3, c: 1 })).toBe('a');
    expect(topProject({ b: 4, a: 3 })).toBe('b');
  });

  it('nobody when the month was quiet', () => {
    expect(topProject({ a: 0 })).toBeNull();
  });
});
