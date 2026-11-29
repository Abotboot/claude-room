import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CUE_GAP_MS,
  emptyLimiter,
  frameCues,
  stateCues,
  tryCue,
  type CharView,
} from '../web/src/audio/cues';
import { barChord, LOFI_BAR_SEC, LOFI_PROGRESSION, midiToHz } from '../web/src/audio/lofi';
import {
  DEFAULT_PREFS,
  clampVolume,
  loadPrefs,
  parsePrefs,
  savePrefs,
  serializePrefs,
} from '../web/src/audio/prefs';
import type { Agent, AgentStatus, RoomState } from '../src/shared/state';
import { freshWatch } from '../src/shared/stuck';

const agent = (id: string, status: AgentStatus): Agent => ({
  id,
  sessionId: id,
  parentId: null,
  name: id,
  project: 'p',
  cwd: '/p',
  status,
  activity: null,
  question: null,
  deskIndex: 0,
  detail: null,
  createdAt: 0,
  updatedAt: 0,
  waitingSince: null,
  toolCount: 0,
  model: null,
  usage: null,
  todos: [],
  effect: null,
  watch: freshWatch(0),
  stuck: null,
  thought: null,
});

const room = (agents: Agent[], bossQueue: string[] = []): RoomState => ({
  agents: Object.fromEntries(agents.map((a) => [a.id, a])),
  bossQueue,
  deskCount: 8,
});

describe('stateCues', () => {
  it('stays silent on the first state (page load)', () => {
    expect(stateCues(null, room([agent('a', 'asking')], ['a']))).toEqual([]);
  });

  it('dings when an agent joins the boss queue', () => {
    const prev = room([agent('a', 'working')]);
    const next = room([agent('a', 'asking')], ['a']);
    expect(stateCues(prev, next)).toEqual(['ding']);
  });

  it('does not ding again for an agent already in the queue', () => {
    const prev = room([agent('a', 'asking')], ['a']);
    expect(stateCues(prev, room([agent('a', 'asking')], ['a']))).toEqual([]);
  });

  it('rings a bell when an agent finishes', () => {
    const prev = room([agent('a', 'working')]);
    expect(stateCues(prev, room([agent('a', 'done')]))).toEqual(['bell']);
  });

  it('buzzes on a new error, once', () => {
    const prev = room([agent('a', 'working')]);
    const next = room([agent('a', 'error')]);
    expect(stateCues(prev, next)).toEqual(['buzz']);
    expect(stateCues(next, next)).toEqual([]);
  });

  it('ignores brand new agents that arrive already done', () => {
    expect(stateCues(room([]), room([agent('a', 'done')]))).toEqual([]);
  });

  it('plays each cue kind at most once per update', () => {
    const prev = room([agent('a', 'working'), agent('b', 'working')]);
    const next = room([agent('a', 'done'), agent('b', 'done')]);
    expect(stateCues(prev, next)).toEqual(['bell']);
  });
});

describe('tryCue rate limit', () => {
  it('allows the first cue and blocks a repeat inside the gap', () => {
    const first = tryCue(emptyLimiter, 'ding', 1000);
    expect(first.ok).toBe(true);
    const again = tryCue(first.limiter, 'ding', 1000 + CUE_GAP_MS.ding - 1);
    expect(again.ok).toBe(false);
    expect(again.limiter).toBe(first.limiter);
    expect(tryCue(first.limiter, 'ding', 1000 + CUE_GAP_MS.ding).ok).toBe(true);
  });

  it('tracks each cue kind separately and never mutates the input', () => {
    const a = tryCue(emptyLimiter, 'ding', 0);
    expect(tryCue(a.limiter, 'bell', 1).ok).toBe(true);
    expect(emptyLimiter).toEqual({});
  });

  it('honours an extra delay (jitter) on top of the base gap', () => {
    const a = tryCue(emptyLimiter, 'type', 0, 100);
    expect(tryCue(a.limiter, 'type', CUE_GAP_MS.type + 50).ok).toBe(false);
    expect(tryCue(a.limiter, 'type', CUE_GAP_MS.type + 100).ok).toBe(true);
  });
});

describe('frameCues', () => {
  const typing: CharView = { walking: false, pose: 'sit-type', seated: true };
  const walker: CharView = { walking: true, pose: 'read', seated: false };
  const idle: CharView = { walking: false, pose: 'rest', seated: false };
  const rng = () => 0;

  it('is silent with nobody typing or walking', () => {
    expect(frameCues([idle], emptyLimiter, 0, rng).cues).toEqual([]);
  });

  it('ticks while someone types, but rate limited', () => {
    const a = frameCues([typing, typing], emptyLimiter, 0, rng);
    expect(a.cues).toEqual(['type']);
    expect(frameCues([typing], a.limiter, 10, rng).cues).toEqual([]);
    expect(frameCues([typing], a.limiter, CUE_GAP_MS.type, rng).cues).toEqual(['type']);
  });

  it('taps footsteps while someone walks', () => {
    expect(frameCues([walker, typing], emptyLimiter, 0, rng).cues).toEqual(['step', 'type']);
  });

  it('types slower with jitter from the random source', () => {
    const a = frameCues([typing], emptyLimiter, 0, () => 1);
    expect(frameCues([typing], a.limiter, CUE_GAP_MS.type, rng).cues).toEqual([]);
  });
});

describe('prefs', () => {
  it('defaults to sound off, lo-fi off', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.enabled).toBe(false);
    expect(DEFAULT_PREFS.lofi).toBe(false);
  });

  it('round-trips through serialize/parse', () => {
    const p = { enabled: true, lofi: true, volume: 0.3 };
    expect(parsePrefs(serializePrefs(p))).toEqual(p);
  });

  it('ignores junk and wrong types', () => {
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('[1,2]')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"enabled":"yes","volume":"loud"}')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"enabled":true,"volume":9}')).toEqual({
      ...DEFAULT_PREFS,
      enabled: true,
      volume: 1,
    });
  });

  it('clamps volume into 0..1', () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(DEFAULT_PREFS.volume);
    expect(clampVolume(0.25)).toBe(0.25);
  });
});

describe('prefs storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves and loads through localStorage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    savePrefs({ enabled: true, lofi: false, volume: 0.7 });
    expect(loadPrefs()).toEqual({ enabled: true, lofi: false, volume: 0.7 });
  });

  it('falls back quietly when storage is blocked', () => {
    const boom = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: boom, setItem: boom });
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    expect(() => savePrefs(DEFAULT_PREFS)).not.toThrow();
  });
});

describe('lofi', () => {
  it('converts midi notes to Hz', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(57)).toBeCloseTo(220);
  });

  it('loops through the chord progression', () => {
    const n = LOFI_PROGRESSION.length;
    expect(barChord(0)).toEqual(barChord(n));
    expect(barChord(1)).not.toEqual(barChord(0));
    expect(barChord(-1)).toEqual(barChord(n - 1));
    for (const f of barChord(0)) expect(f).toBeGreaterThan(50);
    expect(LOFI_BAR_SEC).toBeGreaterThan(2);
  });
});
