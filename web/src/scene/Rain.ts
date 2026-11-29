import { Container, Graphics } from 'pixi.js';
import { isRaining, stepDrops, type Box, type Drop } from './weather';

/** The two glass panes of the office window (measured on the background art). */
const PANES: readonly Box[] = [
  { x: 670, y: 18, w: 102, h: 88 },
  { x: 784, y: 18, w: 98, h: 88 },
];
const DROPS_PER_PANE = 18;
const DROP_LEN = 8;
const CHECK_MS = 60_000;

const reducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** Light rain on the window in some hours of the day (see isRaining). */
export class Rain extends Container {
  private readonly glass = new Graphics();
  private readonly streaks = new Graphics();
  private drops: Drop[][] = PANES.map((p) =>
    Array.from({ length: DROPS_PER_PANE }, (_, i) => ({
      x: p.x + ((i * 37) % p.w),
      y: p.y + ((i * 53) % p.h),
    })),
  );
  private sinceCheck = CHECK_MS;
  private readonly calm = reducedMotion();
  private enabled = true;

  /** `always` (the ?rain URL switch) keeps it raining, for demos and screenshots. */
  constructor(private readonly always = false) {
    super();
    for (const p of PANES)
      this.glass.rect(p.x, p.y, p.w, p.h).fill({ color: 0x0e1a26, alpha: 0.35 });
    this.addChild(this.glass, this.streaks);
    this.visible = false;
  }

  /** Focus mode turns the rain off. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    this.sinceCheck = CHECK_MS; // re-check on the next frame
  }

  update(dtMs: number): void {
    this.sinceCheck += dtMs;
    if (this.sinceCheck >= CHECK_MS) {
      this.sinceCheck = 0;
      this.visible = this.enabled && !this.calm && (this.always || isRaining(new Date()));
    }
    if (!this.visible) return;
    this.drops = this.drops.map((d, i) => stepDrops(d, PANES[i] as Box, dtMs));
    const g = this.streaks.clear();
    this.drops.forEach((pane, i) => {
      const box = PANES[i] as Box;
      for (const d of pane) {
        // 2 px wide: one pixel of the 2x pixel art, so drops look painted, not hairline.
        const x = Math.round(d.x / 2) * 2;
        const y = Math.round(d.y / 2) * 2;
        const h = Math.min(DROP_LEN, box.y + box.h - y);
        if (h > 0) g.rect(x, y, 2, h);
      }
    });
    g.fill({ color: 0xbfd6ea, alpha: 0.6 });
  }
}
