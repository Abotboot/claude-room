import { describe, expect, it } from 'vitest';
import {
  advanceClock,
  createClock,
  fraction,
  formatClock,
  seekClock,
  setSpeed,
  SPEEDS,
  togglePlay,
} from '../web/src/replay/clock';

describe('replay clock', () => {
  const base = createClock(1_000, 11_000);

  it('starts paused at the beginning at 1x', () => {
    expect(base).toEqual({ from: 1_000, to: 11_000, at: 1_000, playing: false, speed: 1 });
    expect(SPEEDS).toEqual([1, 10, 60]);
  });

  it('does not move while paused', () => {
    expect(advanceClock(base, 500)).toBe(base);
  });

  it('advances by real time times the speed', () => {
    const playing = togglePlay(base);
    expect(advanceClock(playing, 500).at).toBe(1_500);
    expect(advanceClock(setSpeed(playing, 10), 500).at).toBe(6_000);
  });

  it('stops at the end', () => {
    const end = advanceClock(setSpeed(togglePlay(base), 60), 1_000);
    expect(end).toMatchObject({ at: 11_000, playing: false });
  });

  it('restarts from the beginning when played at the end', () => {
    const atEnd = seekClock(base, 11_000);
    expect(togglePlay(atEnd)).toMatchObject({ at: 1_000, playing: true });
  });

  it('clamps seeks and ignores unknown speeds', () => {
    expect(seekClock(base, 0).at).toBe(1_000);
    expect(seekClock(base, 99_000).at).toBe(11_000);
    expect(setSpeed(base, 7)).toBe(base);
  });

  it('never mutates', () => {
    const frozen = Object.freeze(createClock(0, 10));
    expect(() => advanceClock(togglePlay(frozen), 5)).not.toThrow();
    expect(frozen.at).toBe(0);
  });

  it('gives the position as a fraction for the scrubber and markers', () => {
    expect(fraction(base, 6_000)).toBe(0.5);
    expect(fraction(base, 0)).toBe(0);
    expect(fraction(base, 20_000)).toBe(1);
    expect(fraction(createClock(5, 5), 5)).toBe(0);
  });

  it('formats a wall clock time', () => {
    const t = new Date(2026, 10, 28, 9, 5, 7).getTime();
    expect(formatClock(t)).toBe('09:05:07');
  });
});
