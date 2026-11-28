import { describe, expect, it } from 'vitest';
import { COURIER_QUEUE_MAX, packageLabel, queueDelivery } from '../web/src/scene/fx';

describe('queueDelivery', () => {
  it('queues a different package for after the current courier', () => {
    expect(queueDelivery([], 'slack')).toEqual(['slack']);
    expect(queueDelivery(['slack'], 'github')).toEqual(['slack', 'github']);
  });

  it('merges a repeat of the last queued package and stays short', () => {
    expect(queueDelivery(['slack'], 'slack')).toEqual(['slack']);
    const full = Array.from({ length: COURIER_QUEUE_MAX }, (_, i) => `s${i}`);
    expect(queueDelivery(full, 'more')).toEqual(full);
  });
});

describe('packageLabel', () => {
  it('shows how many calls the courier carries', () => {
    expect(packageLabel('linear', 1)).toBe('linear');
    expect(packageLabel('linear', 4)).toBe('linear ×4');
  });
});
