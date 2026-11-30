/**
 * Office colour moods: one colour matrix over the whole office scene (Pixi's ColorMatrixFilter
 * format: 4 rows of 5, offsets in 0..1). Pure: no Pixi, so the maths is tested on its own.
 * Moods sit on top of the time-of-day pictures, seasons and holidays; they never replace them.
 */

export const MOODS = ['natural', 'warm', 'cool', 'sepia', 'mono', 'neon'] as const;
export type Mood = (typeof MOODS)[number];

export const MOOD_LABEL: Readonly<Record<Mood, string>> = {
  natural: 'Natural',
  warm: 'Warm',
  cool: 'Cool',
  sepia: 'Sepia',
  mono: 'Mono',
  neon: 'Neon night',
};

/** A 4×5 colour matrix, row-major: [r g b a offset] for red, green, blue, alpha. */
export type ColorMatrix = readonly number[];
export type Rgb = readonly [number, number, number];

export const IDENTITY: ColorMatrix = channels(1, 1, 1);

/** Rec. 709 luma weights (the same ones the contrast maths uses). */
const LUMA: Rgb = [0.2126, 0.7152, 0.0722];

export const isMood = (v: unknown): v is Mood =>
  typeof v === 'string' && (MOODS as readonly string[]).includes(v);

export const parseMood = (v: string | null | undefined): Mood => (isMood(v) ? v : 'natural');

/** Multiply each channel (and lift it by an offset): the simplest tint. */
export function channels(r: number, g: number, b: number, lift: Rgb = [0, 0, 0]): ColorMatrix {
  // prettier-ignore
  return [
    r, 0, 0, 0, lift[0],
    0, g, 0, 0, lift[1],
    0, 0, b, 0, lift[2],
    0, 0, 0, 1, 0,
  ];
}

/** Saturation: 0 is grey, 1 unchanged, above 1 more colourful. */
export function saturation(s: number): ColorMatrix {
  const row = (i: number) => [0, 1, 2].map((j) => (1 - s) * (LUMA[j] ?? 0) + (i === j ? s : 0));
  return [...row(0), 0, 0, ...row(1), 0, 0, ...row(2), 0, 0, 0, 0, 0, 1, 0];
}

/** The classic sepia tone. */
// prettier-ignore
export const SEPIA: ColorMatrix = [
  0.393, 0.769, 0.189, 0, 0,
  0.349, 0.686, 0.168, 0, 0,
  0.272, 0.534, 0.131, 0, 0,
  0, 0, 0, 1, 0,
];

/** `b` applied after `a`, as one matrix. */
export function compose(a: ColorMatrix, b: ColorMatrix): ColorMatrix {
  const at = (m: ColorMatrix, r: number, c: number) => m[r * 5 + c] ?? 0;
  const out: number[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      let v = c === 4 ? at(b, r, 4) : 0;
      for (let k = 0; k < 4; k++) v += at(b, r, k) * at(a, k, c);
      out.push(v);
    }
  }
  return out;
}

/** Part way from no change (0) to the full matrix (1): keeps a mood gentle. */
export const strength = (m: ColorMatrix, t: number): ColorMatrix =>
  IDENTITY.map((v, i) => v + ((m[i] ?? 0) - v) * t);

const MATRICES: Readonly<Record<Exclude<Mood, 'natural'>, ColorMatrix>> = {
  warm: channels(1.08, 1.0, 0.84, [0.03, 0.01, 0]),
  cool: channels(0.88, 0.98, 1.1, [0, 0.01, 0.04]),
  sepia: strength(SEPIA, 0.8),
  mono: strength(saturation(0), 0.92),
  // Night with neon signs: a darker room, stronger colour, pink and blue pushed up.
  neon: compose(saturation(1.3), channels(0.66, 0.6, 1.0, [0.03, 0, 0.1])),
};

/** The matrix for a mood, or null for Natural (then no filter runs at all). */
export const moodMatrix = (mood: Mood): ColorMatrix | null =>
  mood === 'natural' ? null : MATRICES[mood];

/** What the matrix does to one colour (0..255 channels, clamped): for tests and previews. */
export function applyMatrix(m: ColorMatrix, [r, g, b]: Rgb): Rgb {
  const v = [r / 255, g / 255, b / 255, 1];
  const ch = (row: number) => {
    let x = m[row * 5 + 4] ?? 0;
    for (let k = 0; k < 4; k++) x += (m[row * 5 + k] ?? 0) * (v[k] ?? 0);
    return Math.round(Math.min(1, Math.max(0, x)) * 255);
  };
  return [ch(0), ch(1), ch(2)];
}

/** Over the daily budget: the lights go a little lower (a soft, even dim). */
export const BUDGET_DIM: ColorMatrix = channels(0.84, 0.84, 0.86);

/** The scene's matrix: the mood, dimmed when asked; null when neither applies. */
export function sceneMatrix(mood: Mood, dim: boolean): ColorMatrix | null {
  const base = moodMatrix(mood);
  if (!dim) return base;
  return base ? compose(base, BUDGET_DIM) : BUDGET_DIM;
}
