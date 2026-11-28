/** A slow, warm four-chord loop (Fmaj7, Em7, Dm7, Cmaj7) as MIDI notes. */
export const LOFI_PROGRESSION: readonly (readonly number[])[] = [
  [53, 57, 60, 64],
  [52, 55, 59, 62],
  [50, 53, 57, 60],
  [48, 52, 55, 59],
];

/** Seconds per chord. Long and slow so the pad sits in the background. */
export const LOFI_BAR_SEC = 4.8;

export const midiToHz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** Frequencies for the chord of a given bar; loops forever. */
export function barChord(bar: number): number[] {
  const n = LOFI_PROGRESSION.length;
  const chord = LOFI_PROGRESSION[((bar % n) + n) % n] ?? [];
  return chord.map(midiToHz);
}
