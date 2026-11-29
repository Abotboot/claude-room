/** The part of a Pixi renderer this needs (kept small so it is easy to test). */
export interface TextGcRenderer {
  readonly gc?: { addCollection(context: unknown, collection: string, type: 'hash'): void };
  readonly canvasText?: object;
}

/**
 * Pixi keeps one key for every text it ever drew: when the last Text using it goes, the entry
 * is set to null but the key stays. Over a long day of bubbles (file names, commands) that grows
 * without end. Pixi's own GC can drop those empty keys every 30s if it is told about the table.
 * Returns false when this Pixi has no such table (nothing to do).
 */
export function collectStaleTextKeys(renderer: TextGcRenderer): boolean {
  const text = renderer.canvasText;
  if (!renderer.gc || !text || !('_activeTextures' in text)) return false;
  renderer.gc.addCollection(text, '_activeTextures', 'hash');
  return true;
}
