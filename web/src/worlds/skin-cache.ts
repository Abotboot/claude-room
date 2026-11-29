/**
 * Drawn looks shared by the people wearing them: each look is drawn once, kept while anyone in
 * the room wears it, and freed as soon as the last wearer has left. A look that could not be
 * drawn is remembered too, so it is not tried again (and leaked again) for every new wearer.
 * No DOM or GPU: drawing and freeing are handed in.
 */
interface Kept<T> {
  readonly value: T;
  readonly wearers: Set<string>;
}

export class SkinCache<T> {
  private readonly looks = new Map<string, Kept<T>>();
  /** wearer → the look key they wear. */
  private readonly wearing = new Map<string, string>();
  private readonly failed = new Set<string>();

  constructor(private readonly free: (value: T) => void) {}

  /** The look `key` for this wearer, drawn with `draw` the first time anyone needs it. */
  get(wearer: string, key: string, draw: () => T | null): T | null {
    if (this.wearing.get(wearer) !== key) this.release(wearer);
    const hit = this.looks.get(key);
    if (hit) {
      hit.wearers.add(wearer);
      this.wearing.set(wearer, key);
      return hit.value;
    }
    if (this.failed.has(key)) return null;
    const value = draw();
    if (value === null) {
      this.failed.add(key);
      return null;
    }
    this.looks.set(key, { value, wearers: new Set([wearer]) });
    this.wearing.set(wearer, key);
    return value;
  }

  /** This wearer left: their look is freed once nobody else wears it. */
  release(wearer: string): void {
    const key = this.wearing.get(wearer);
    if (key === undefined) return;
    this.wearing.delete(wearer);
    const kept = this.looks.get(key);
    if (!kept) return;
    kept.wearers.delete(wearer);
    if (kept.wearers.size > 0) return;
    this.looks.delete(key);
    this.free(kept.value);
  }

  /** Everyone not in `live` has left. */
  keep(live: ReadonlySet<string>): void {
    for (const wearer of [...this.wearing.keys()]) if (!live.has(wearer)) this.release(wearer);
  }

  /** Frees every look. */
  clear(): void {
    for (const kept of this.looks.values()) this.free(kept.value);
    this.looks.clear();
    this.wearing.clear();
    this.failed.clear();
  }

  /** How many looks are drawn and kept right now. */
  get size(): number {
    return this.looks.size;
  }
}
