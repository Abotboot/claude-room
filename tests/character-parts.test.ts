import { describe, expect, it } from 'vitest';
import type { Agent } from '../src/shared/state';
import {
  bubbleStyle,
  stillAnim,
  walkAnim,
  type StillState,
} from '../web/src/scene/character-parts';

const NOW = 1_000_000;
const agent = (over: Partial<Agent> = {}): Agent =>
  ({ updatedAt: NOW, waitingSince: null, ...over }) as Agent;
const still = (over: Partial<StillState> = {}): StillState => ({
  agent: agent(),
  pose: 'sit-type',
  seated: true,
  energyLeft: null,
  t: 0,
  now: NOW,
  ...over,
});

describe('walkAnim', () => {
  it('faces the way the walk goes, carrying when asked', () => {
    expect(walkAnim(10, 2, false)).toBe('walk_right');
    expect(walkAnim(-10, 2, false)).toBe('walk_left');
    expect(walkAnim(1, 10, true)).toBe('carry_down');
    expect(walkAnim(1, -10, false)).toBe('walk_up');
  });
});

describe('stillAnim', () => {
  it('plays the pose’s own animation', () => {
    expect(stillAnim(still())).toBe('sit_typing');
    expect(stillAnim(still({ pose: 'read', seated: false }))).toBe('reading');
    expect(stillAnim(still({ pose: 'leave', seated: false }))).toBe('walk_up');
  });

  it('a long wait for an answer turns into foot tapping, then sleep', () => {
    const asking = (waited: number) =>
      stillAnim(
        still({ pose: 'ask', seated: false, agent: agent({ waitingSince: NOW - waited }) }),
      );
    expect(asking(0)).toBe('asking');
    expect(asking(60_000)).toBe('foot_tap');
    expect(asking(200_000)).toBe('sleeping');
  });

  it('a long rest dozes off, and a fresh nap looks around first', () => {
    const old = agent({ updatedAt: NOW - 60_000 });
    expect(stillAnim(still({ pose: 'rest', seated: false, agent: old }))).toBe('sleeping');
    expect(stillAnim(still({ pose: 'rest', seated: false }))).toBe('idle');
    expect(stillAnim(still({ pose: 'nap', seated: false }))).toBe('idle');
    expect(stillAnim(still({ pose: 'nap', seated: false, agent: old }))).toBe('sleeping');
  });
});

describe('bubbleStyle', () => {
  it('asking, error and done stand out; everything else is normal', () => {
    expect(bubbleStyle('asking')).toBe('ask');
    expect(bubbleStyle('error')).toBe('error');
    expect(bubbleStyle('done')).toBe('done');
    expect(bubbleStyle('working')).toBe('normal');
    expect(bubbleStyle('idle')).toBe('normal');
  });
});
