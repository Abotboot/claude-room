import type { Application, Container } from 'pixi.js';
import { prefersReducedMotion } from '../ui/motion';
import { cameraFor, deskRect, stepCamera, type Camera } from './camera';

/** Below this width the desk card sits under the office, not beside it. */
const NARROW = 900;
/** Room kept free on the right for the desk card on wide screens. */
const DESK_CARD_W = 380;

/**
 * Fits the whole office, or glides into one desk (or jumps there with reduced motion). The
 * target is worked out only when the window size or the zoomed desk changes.
 */
export class CameraRig {
  private desk: number | null = null;
  private cached: { key: string; cam: Camera } | null = null;
  private cam: Camera;
  private gliding = false;

  constructor(
    private readonly app: Application,
    private readonly world: Container,
  ) {
    this.cam = this.target();
    this.apply();
    app.renderer.on('resize', () => {
      this.cam = this.target();
      this.apply();
    });
  }

  /** The desk zoomed into, or null for the whole office. */
  set focus(desk: number | null) {
    this.desk = desk;
  }

  /** Where the world sits now (a copy). */
  get current(): Camera {
    return { ...this.cam };
  }

  /** True while the camera is still on its way to the target. */
  get moving(): boolean {
    return this.gliding;
  }

  /** One frame: a step towards the target. */
  update(dtMs: number): void {
    const target = this.target();
    this.gliding = target !== this.cam;
    if (!this.gliding) return;
    this.cam = prefersReducedMotion() ? target : stepCamera(this.cam, target, dtMs);
    this.apply();
  }

  private target(): Camera {
    const { width, height } = this.app.screen;
    const key = `${width}x${height}:${this.desk}`;
    if (this.cached?.key === key) return this.cached.cam;
    const narrow = width < NARROW;
    const view = { w: width, h: narrow && this.desk !== null ? height * 0.5 : height };
    const cam = cameraFor(
      view,
      this.desk === null ? null : deskRect(this.desk),
      narrow ? 0 : DESK_CARD_W,
    );
    this.cached = { key, cam };
    return cam;
  }

  private apply(): void {
    this.world.scale.set(this.cam.scale);
    this.world.position.set(Math.round(this.cam.x), Math.round(this.cam.y));
  }
}
