import { describe, expect, it } from 'vitest';
import { liftToAvoid, MAX_LIFT, sameBoxes } from '../web/src/scene/bubbleLayout';

const box = (x: number, y: number, w = 100, h = 40) => ({ x, y, w, h });

describe('liftToAvoid', () => {
  it('leaves bubbles that do not touch where they are', () => {
    expect(liftToAvoid([box(0, 100), box(200, 100)])).toEqual([0, 0]);
  });

  it('lifts the second of two overlapping bubbles just above the first', () => {
    // Same height: the right-hand one (queue spot 1) keeps its place.
    expect(liftToAvoid([box(0, 100), box(60, 100)], 4)).toEqual([44, 0]);
  });

  it('keeps the lower bubble in place and lifts the higher one', () => {
    expect(liftToAvoid([box(0, 80), box(20, 100)], 4)).toEqual([24, 0]);
  });

  it('stacks three bubbles of a full boss queue', () => {
    // Wide cards 60 px apart, like askers standing on the queue spots.
    const lifts = liftToAvoid([box(0, 100, 200), box(60, 100, 200), box(120, 100, 200)], 4);
    expect(lifts).toEqual([88, 44, 0]);
  });

  it('pushes a higher bubble further up when a lifted one lands on it', () => {
    // c climbs above a into b's spot (56..96), so b moves up above c.
    const lifts = liftToAvoid([box(0, 100), box(0, 56), box(-10, 100)], 4);
    expect(lifts).toEqual([0, 44, 44]);
  });

  it('never lifts more than MAX_LIFT', () => {
    const many = Array.from({ length: 10 }, () => box(0, 300));
    expect(Math.max(...liftToAvoid(many))).toBe(MAX_LIFT);
  });

  it('handles no bubbles', () => {
    expect(liftToAvoid([])).toEqual([]);
  });
});

describe('sameBoxes', () => {
  const b = (x: number, y: number) => ({ x, y, w: 40, h: 20 });
  it('matches identical layouts and rejects any change', () => {
    expect(sameBoxes([b(0, 0), b(50, 0)], [b(0, 0), b(50, 0)])).toBe(true);
    expect(sameBoxes([], [])).toBe(true);
    expect(sameBoxes([b(0, 0)], [b(0, 1)])).toBe(false);
    expect(sameBoxes([b(0, 0)], [{ ...b(0, 0), w: 41 }])).toBe(false);
    expect(sameBoxes([b(0, 0)], [b(0, 0), b(1, 1)])).toBe(false);
  });
});
