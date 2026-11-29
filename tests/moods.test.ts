import { describe, expect, it } from 'vitest';
import { AA_TEXT, contrast } from '../web/src/look/contrast';
import {
  IDENTITY,
  MOODS,
  MOOD_LABEL,
  SEPIA,
  applyMatrix,
  channels,
  compose,
  moodMatrix,
  parseMood,
  saturation,
  strength,
  type Rgb,
} from '../web/src/look/moods';

const grey: Rgb = [128, 128, 128];
const near = (a: readonly number[], b: readonly number[]) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i] ?? NaN, 5));

describe('parseMood', () => {
  it('keeps a known mood', () => {
    for (const m of MOODS) expect(parseMood(m)).toBe(m);
  });
  it('falls back to Natural for anything else', () => {
    expect(parseMood(null)).toBe('natural');
    expect(parseMood(undefined)).toBe('natural');
    expect(parseMood('purple')).toBe('natural');
    expect(parseMood('')).toBe('natural');
  });
  it('has a plain label for every mood', () => {
    expect(MOODS.map((m) => MOOD_LABEL[m])).toEqual([
      'Natural',
      'Warm',
      'Cool',
      'Sepia',
      'Mono',
      'Neon night',
    ]);
  });
});

describe('matrix helpers', () => {
  it('compose with identity changes nothing', () => {
    near(compose(IDENTITY, SEPIA), SEPIA);
    near(compose(SEPIA, IDENTITY), SEPIA);
  });
  it('compose applies the second matrix after the first', () => {
    const twice = compose(channels(0.5, 1, 1), channels(0.5, 1, 1, [0.1, 0, 0]));
    expect(applyMatrix(twice, [200, 0, 0])[0]).toBe(Math.round(((0.25 * 200) / 255) * 255 + 25.5));
  });
  it('strength 0 is identity and 1 is the full matrix', () => {
    near(strength(SEPIA, 0), IDENTITY);
    near(strength(SEPIA, 1), SEPIA);
  });
  it('saturation 1 changes nothing and 0 is grey', () => {
    near(saturation(1), IDENTITY);
    const [r, g, b] = applyMatrix(saturation(0), [200, 40, 90]);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });
  it('applyMatrix clamps to 0..255', () => {
    expect(applyMatrix(channels(3, 3, 3), [200, 200, 200])).toEqual([255, 255, 255]);
    expect(applyMatrix(channels(1, 1, 1, [-1, -1, -1]), [10, 10, 10])).toEqual([0, 0, 0]);
  });
});

describe('moodMatrix', () => {
  it('Natural has no filter at all', () => {
    expect(moodMatrix('natural')).toBeNull();
  });
  it('every other mood is a full 4x5 matrix that keeps alpha', () => {
    for (const m of MOODS.filter((x) => x !== 'natural')) {
      const mat = moodMatrix(m);
      expect(mat).toHaveLength(20);
      expect(mat?.every(Number.isFinite)).toBe(true);
      expect(mat?.slice(15)).toEqual([0, 0, 0, 1, 0]);
    }
  });
  it('Warm leans red, Cool leans blue', () => {
    const [wr, , wb] = applyMatrix(moodMatrix('warm') ?? IDENTITY, grey);
    const [cr, , cb] = applyMatrix(moodMatrix('cool') ?? IDENTITY, grey);
    expect(wr).toBeGreaterThan(wb);
    expect(cb).toBeGreaterThan(cr);
  });
  it('Mono is almost grey', () => {
    const [r, g, b] = applyMatrix(moodMatrix('mono') ?? IDENTITY, [217, 119, 87]);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(15);
  });
  it('Sepia turns grey brown', () => {
    const [r, g, b] = applyMatrix(moodMatrix('sepia') ?? IDENTITY, grey);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });
  it('Neon night darkens the room and pushes blue', () => {
    const [r, g, b] = applyMatrix(moodMatrix('neon') ?? IDENTITY, grey);
    expect(g).toBeLessThan(128);
    expect(b).toBeGreaterThan(r);
  });

  // Characters: dark outline, skin, shirts. They must stay readable under every mood.
  const outline: Rgb = [42, 29, 26];
  const skin: Rgb = [240, 200, 160];
  const cream: Rgb = [251, 243, 226];
  it.each(MOODS.filter((m) => m !== 'natural'))('%s keeps characters readable', (m) => {
    const mat = moodMatrix(m) ?? IDENTITY;
    expect(contrast(applyMatrix(mat, outline), applyMatrix(mat, skin))).toBeGreaterThan(AA_TEXT);
    expect(contrast(applyMatrix(mat, outline), applyMatrix(mat, cream))).toBeGreaterThan(AA_TEXT);
  });
});
