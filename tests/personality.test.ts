import { describe, expect, it } from 'vitest';
import type { Agent } from '../src/shared/state';
import { freshWatch } from '../src/shared/stuck';
import { MOOD_TEXT, QUIRKS, moodOf, quirkOf } from '../src/shared/personality';

const at = (h: number, m = 0) => new Date(2026, 10, 29, h, m).getTime();
const agent = (over: Partial<Agent> = {}): Agent =>
  ({
    id: 'a',
    project: 'shop',
    status: 'working',
    stuck: null,
    effect: null,
    watch: freshWatch(0),
    ...over,
  }) as Agent;

describe('quirkOf', () => {
  it('is the same for a project every time, and spread over all quirks', () => {
    expect(quirkOf('shop-api')).toBe(quirkOf('shop-api'));
    const seen = new Set(Array.from({ length: 80 }, (_, i) => quirkOf(`project-${i}`).id));
    expect(seen.size).toBe(QUIRKS.length);
  });

  it('each quirk has a favourite break spot and a short description', () => {
    for (const q of QUIRKS) {
      expect(['coffee', 'sofa', 'bookshelf', 'window']).toContain(q.favourite);
      expect(q.label.length).toBeGreaterThan(3);
    }
  });
});

describe('moodOf', () => {
  it('frustrated while stuck, grumpy after repeated failures', () => {
    expect(moodOf(agent({ stuck: { reason: 'same-error', text: 'x', plain: 'x' } }), at(14))).toBe(
      'frustrated',
    );
    const w = { ...freshWatch(0), failTimes: [at(13, 58), at(13, 59)] };
    expect(moodOf(agent({ watch: w }), at(14))).toBe('grumpy');
  });

  it('happy for a while after passing tests, a commit or a push', () => {
    const passed = agent({ effect: { kind: 'tests_pass', label: null, at: at(13, 55) } });
    expect(moodOf(passed, at(14))).toBe('happy');
    expect(moodOf(passed, at(14, 10))).toBe('focused');
  });

  it('sleepy late at night, otherwise focused or calm', () => {
    expect(moodOf(agent(), at(23, 30))).toBe('sleepy');
    expect(moodOf(agent(), at(3))).toBe('sleepy');
    expect(moodOf(agent(), at(10))).toBe('focused');
    expect(moodOf(agent({ status: 'idle' }), at(10))).toBe('calm');
  });

  it('has words for every mood', () => {
    for (const m of ['happy', 'grumpy', 'frustrated', 'sleepy', 'focused', 'calm'] as const)
      expect(MOOD_TEXT[m].length).toBeGreaterThan(2);
  });
});
