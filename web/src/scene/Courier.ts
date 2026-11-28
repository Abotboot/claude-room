import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { nextCourierPhase, type CourierPhase, packageLabel } from './fx';
import type { Point } from './layout';
import { C } from './palette';
import { COURIER_ANIMS, type CourierAnim, type CourierFrames } from './sprites';
import { pixelText } from './glyphs';

const SCALE = 2;
const SPEED_PX_PER_SEC = 170;
const FADE_MS = 450;
const TAG_Y = -104;

/**
 * An MCP courier: walks in from the door carrying a package labeled with the server name,
 * drops it off next to the agent, walks back and fades away.
 */
export class Courier extends Container {
  phase: CourierPhase = 'in';
  /** Where the courier is walking to (the hand-over spot, then the door). */
  goal: Point;
  /** True once the walk back to the door has been planned. */
  homeBound = false;
  private path: Point[];
  private phaseMs = 0;
  private anim: CourierAnim = 'walk_right';
  private frame = 0;
  private frameT = 0;
  private readonly body = new Sprite();
  private readonly tag = new Container();
  private packages = 1;
  /** The service name on the package, e.g. "linear". */
  readonly service: string | null;

  constructor(
    readonly agentId: string,
    private readonly frames: CourierFrames,
    label: string | null,
    pathIn: readonly Point[],
  ) {
    super();
    const start = pathIn[0] ?? { x: 0, y: 0 };
    this.path = pathIn.slice(1);
    this.goal = pathIn[pathIn.length - 1] ?? start;
    this.position.set(start.x, start.y);
    this.body.anchor.set(0.5, 1);
    this.body.scale.set(SCALE);
    this.body.roundPixels = true;
    this.addChild(this.body);
    this.service = label;
    if (label) this.buildTag(label);
    this.alpha = 0;
    this.applyFrame();
  }

  /** Replace the rest of the walk (e.g. the agent moved, or it is time to go home). */
  route(path: readonly Point[], goal: Point): void {
    this.path = [...path];
    this.goal = goal;
  }

  goHome(path: readonly Point[], door: Point): void {
    this.route(path, door);
    this.homeBound = true;
  }

  /** Returns false once the courier has faded out and can be removed. */
  update(dtMs: number): boolean {
    this.phaseMs += dtMs;
    const arrived = this.move(dtMs);
    const next = nextCourierPhase(this.phase, { arrived, phaseMs: this.phaseMs });
    if (next !== this.phase) this.enter(next);
    if (this.phase === 'fade') this.alpha = Math.max(0, this.alpha - dtMs / FADE_MS);
    else this.alpha = Math.min(1, this.alpha + dtMs / 250);
    this.zIndex = this.y;
    this.setAnim(this.chooseAnim());
    this.stepFrame(dtMs);
    return !(this.phase === 'fade' && this.alpha === 0);
  }

  private enter(phase: CourierPhase): void {
    this.phase = phase;
    this.phaseMs = 0;
    if (phase === 'out') this.tag.visible = false;
  }

  /** Another call to the same service while walking in: one more package ("linear ×2"). */
  addPackage(): void {
    if (!this.service) return;
    this.packages += 1;
    for (const child of this.tag.removeChildren()) child.destroy();
    this.buildTag(packageLabel(this.service, this.packages));
  }

  private buildTag(label: string): void {
    const text = new Text({
      text: pixelText(label),
      resolution: 3,
      style: { fontFamily: "'Pixelify Sans', monospace", fontSize: 10, fill: C.ink },
    });
    const w = Math.ceil(text.width) + 8;
    const h = 14;
    const bg = new Graphics()
      .rect(-w / 2 + 2, TAG_Y + 2, w, h)
      .fill({ color: C.ink, alpha: 0.35 })
      .rect(-w / 2 - 1, TAG_Y - 1, w + 2, h + 2)
      .fill(C.ink)
      .rect(-w / 2, TAG_Y, w, h)
      .fill(0xe8c37a);
    text.anchor.set(0.5, 0);
    text.position.set(0, TAG_Y + 1);
    this.tag.addChild(bg, text);
    this.addChild(this.tag);
  }

  /** Walk along the path; true when there is nowhere left to go. */
  private move(dtMs: number): boolean {
    const next = this.path[0];
    if (!next) return true;
    const dx = next.x - this.x;
    const dy = next.y - this.y;
    const dist = Math.hypot(dx, dy);
    const step = (SPEED_PX_PER_SEC * dtMs) / 1000;
    if (dist <= step) {
      this.position.set(next.x, next.y);
      this.path = this.path.slice(1);
    } else {
      this.position.set(this.x + (dx / dist) * step, this.y + (dy / dist) * step);
    }
    return this.path.length === 0;
  }

  private chooseAnim(): CourierAnim {
    if (this.phase === 'drop') return 'drop_off';
    const next = this.path[0];
    if (!next) return 'idle';
    const dx = next.x - this.x;
    const dy = next.y - this.y;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'walk_right' : 'walk_left';
    return dy > 0 ? 'walk_down' : 'walk_up';
  }

  private setAnim(name: CourierAnim): void {
    if (name === this.anim) return;
    this.anim = name;
    this.frame = 0;
    this.frameT = 0;
    this.applyFrame();
  }

  private stepFrame(dtMs: number): void {
    const a = COURIER_ANIMS[this.anim];
    this.frameT += dtMs;
    const step = 1000 / a.fps;
    while (this.frameT >= step) {
      this.frameT -= step;
      // The drop-off plays once and holds its last frame (the wave).
      this.frame =
        this.anim === 'drop_off'
          ? Math.min(this.frame + 1, a.frames - 1)
          : (this.frame + 1) % a.frames;
      this.applyFrame();
    }
  }

  private applyFrame(): void {
    this.body.texture = this.frames[this.anim][this.frame] as Texture;
  }
}
