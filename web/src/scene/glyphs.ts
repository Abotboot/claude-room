/**
 * Pixelify Sans draws broken glyphs for some f-ligatures ("files" shows as "Ales"). Canvas
 * text can't turn ligatures off, so an invisible zero-width non-joiner goes after the f.
 */
const ZWNJ = '‌';

export const pixelText = (text: string): string => text.replace(/f(?=[fijlt])/g, `f${ZWNJ}`);
