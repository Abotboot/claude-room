import { describe, expect, it } from 'vitest';
import { compareVersions } from '../src/shared/versions';

describe('compareVersions', () => {
  it('orders plain versions part by part', () => {
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('1.2.0', '1.3.0')).toBeLessThan(0);
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('2.0.0', '1.99.99')).toBeGreaterThan(0);
  });

  it('treats missing parts as 0 and ignores pre-release and build tags', () => {
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.2.3-beta.1', '1.2.3')).toBe(0);
    expect(compareVersions('1.2.3+abc', '1.2.4')).toBeLessThan(0);
  });

  it('never throws on an odd version.txt', () => {
    expect(compareVersions(' 1.2.3\n', '1.2.3')).toBe(0);
    expect(compareVersions('garbage', '0.0.1')).toBeLessThan(0);
    expect(compareVersions('', '')).toBe(0);
  });
});
