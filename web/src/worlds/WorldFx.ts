import { Graphics } from 'pixi.js';
import { prefersReducedMotion } from '../ui/motion';
import type { Theme } from '../scene/office-look';
import { bulbs, hearth, screens, steamVents } from './extras';
import { BLINK_MS, FLAME_MS, fxKey, SCAN_MS, STEAM_MS } from './fx-key';
import { neonFlicker, precipitation, statusBlink } from './fx-parts';
import type { World } from './recipe';

/**
 * The moving part of a drawn world's extras: blinking lights, steam from the radiator, a scan
 * line on the floating screens, the fire's flicker, neon flicker, the status panel and rain or
 * snow in the window. Redrawn only when a step changes. Focus mode holds it still, with no rain
 * or snow.
 */
export class WorldFx extends Graphics {
  private world: World | null = null;
  private elapsed = 0;
  private key = '';
  private enabled = true;

  /** `theme`: the time of day the room shows now (snow falls only at night). */
  constructor(private readonly theme: () => Theme | null = () => null) {
    super();
  }

  setWorld(world: World | null): void {
    this.world = world;
    this.key = '';
    this.clear();
    this.visible = world !== null && (world.extras.length > 0 || world.window.outside !== 'city');
  }

  /** Focus mode (off): the lights hold still and nothing falls past the window. */
  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  update(dtMs: number): void {
    const w = this.world;
    if (!w || !this.visible) return;
    const still = !this.enabled;
    this.elapsed += still || prefersReducedMotion() ? 0 : dtMs;
    const t = this.elapsed;
    const key = fxKey(w, this.theme(), t, still);
    if (key === this.key) return;
    this.key = key;
    this.clear();
    if (w.extras.includes('blinking-lights')) this.lights(w, t);
    if (w.extras.includes('fireplace-glow')) this.fire(t);
    if (w.extras.includes('floating-screens')) this.scan(t);
    if (w.extras.includes('steam')) this.steam(t);
    if (w.extras.includes('neon-signs')) neonFlicker(this, Math.floor(t / FLAME_MS));
    if (w.extras.includes('status-lights')) statusBlink(this, w, Math.floor(t / BLINK_MS));
    if (!still) precipitation(this, w, this.theme(), t);
  }

  private lights(w: World, t: number): void {
    const step = Math.floor(t / BLINK_MS);
    const colours = w.people.shirts;
    bulbs().forEach((b, i) => {
      if ((i + step) % 3 === 0) return;
      const c = colours[i % colours.length] ?? w.lamps.glow;
      this.rect(b.x - 2, b.y, 4, 4).fill(c);
      this.rect(b.x - 4, b.y - 2, 8, 8).fill({ color: c, alpha: 0.25 });
    });
  }

  private fire(t: number): void {
    const h = hearth();
    const step = Math.floor(t / FLAME_MS);
    for (let i = 0; i < 5; i++) {
      const n = Math.imul(step + i * 7, 2654435761) >>> 0;
      const fh = 8 + (n % 12);
      const x = h.x + 10 + i * Math.floor((h.w - 24) / 4);
      this.rect(x, h.y + h.h - 8 - fh, 6, fh).fill(i % 2 ? 0xf2b84a : 0xe8743a);
      this.rect(x + 2, h.y + h.h - 6 - fh, 2, 4).fill(0xfff0b0);
    }
  }

  private scan(t: number): void {
    const step = Math.floor(t / SCAN_MS);
    for (const s of screens()) {
      const y = s.y + 2 + ((step * 2) % (s.h - 4));
      this.rect(s.x + 2, y, s.w - 4, 2).fill({ color: 0x9ff6ff, alpha: 0.5 });
      if (Math.floor(step / 4) % 2 === 0)
        this.rect(s.x + s.w - 8, s.y + s.h - 8, 4, 4).fill(0x9ff6ff);
    }
  }

  private steam(t: number): void {
    steamVents().forEach((v, i) => {
      const p = ((t + i * 800) % STEAM_MS) / STEAM_MS;
      const stepP = Math.floor(p * 6) / 6;
      this.rect(v.x - 2, v.y - stepP * 28, 4, 4).fill({
        color: 0xfbf3e2,
        alpha: 0.7 * (1 - stepP),
      });
    });
  }
}
