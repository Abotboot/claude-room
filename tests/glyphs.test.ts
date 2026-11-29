import { describe, expect, it } from 'vitest';
import { pixelText } from '../web/src/scene/glyphs';

describe('pixelText', () => {
  it('breaks the f-ligatures the pixel font draws wrong, invisibly', () => {
    expect(pixelText('Finding files: first')).toBe('Finding f‌iles: f‌irst');
    expect(pixelText('flow off left')).toBe('f‌low of‌f lef‌t');
  });

  it('leaves other text alone', () => {
    expect(pixelText('Editing auth.ts')).toBe('Editing auth.ts');
    expect(pixelText('')).toBe('');
    expect(pixelText('fa fo F')).toBe('fa fo F');
  });
});
