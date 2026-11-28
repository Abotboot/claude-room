import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { tileCenter, toTile, type Point } from './layout';
import type { Theme } from './office-look';
import { findPath } from './pathfinding';
import { VISITOR_ANIMS, type VisitorAnim, type VisitorFrames } from './sprites';
import { visitorPresent, type VisitorKind } from './visitor-schedule';

const SCALE = 2;
const SPEED = 95; // px per second, about as quick as the agents
const FADE_MS = 400;
/** Where the kit says each visitor's feet go (2x room coordinates). */
const CAT_DOOR: Point = { x: 56, y: 140 };
const CAT_SPOTS: readonly Point[] = [
  { x: 880, y: 676 }, // on the sofa
  { x: 810, y: 772 }, // on the lounge rug
];
const LEDGES: readonly Point[] = [
  { x: 720, y: 108 },
  { x: 836, y: 108 },
];
const CLEANER_AT: Point = { x: 776, y: 112 };
/** The two window panes; outside visitors are clipped to them (the frame stays in front). */
const PANES = [
  { x: 670, y: 18, w: 102, h: 88 },
  { x: 784, y: 18, w: 98, h: 88 },
] as const;

type Phase = 'in' | 'stay' | 'out';

/** One animated visitor sprite with a simple path walker. */
class Visitor extends Sprite {
  path: Point[] = [];
  phase: Phase = 'in';
  private anim: VisitorAnim = 'idle';
  private frame = 0;
  private frameT = 0;
  /** Play the action once, then loop its last frames (the cat stays curled up). */
  holdLast = 0;
  fading = false;

  constructor(
    readonly kind: VisitorKind,
    private readonly frames: VisitorFrames,
    at: Point,
  ) {
    super(frames.idle[0] as Texture);
    this.anchor.set(0.5, 1);
    this.scale.set(SCALE);
    this.roundPixels = true;
    this.position.set(at.x, at.y);
    this.alpha = 0;
  }

  setAnim(name: VisitorAnim): void {
    if (name === this.anim) return;
    this.anim = name;
    this.frame = 0;
    this.frameT = 0;
  }

  /** Returns false once it has faded out. */
  update(dtMs: number): boolean {
    this.alpha = this.fading
      ? Math.max(0, this.alpha - dtMs / FADE_MS)
      : Math.min(1, this.alpha + dtMs / FADE_MS);
    if (this.fading && this.alpha === 0) return false;
    this.walk(dtMs);
    const info = VISITOR_ANIMS[this.anim];
    this.frameT += dtMs;
    const step = 1000 / (this.anim === 'action' && this.kind === 'cat' ? 3 : info.fps);
    while (this.frameT >= step) {
      this.frameT -= step;
      const loopFrom =
        this.anim === 'action' && this.holdLast > 0 ? info.frames - this.holdLast : 0;
      this.frame = this.frame + 1 >= info.frames ? loopFrom : this.frame + 1;
    }
    this.texture = this.frames[this.anim][this.frame] as Texture;
    this.zIndex = this.y;
    return true;
  }

  private walk(dtMs: number): void {
    const next = this.path[0];
    if (!next) return;
    const dx = next.x - this.x;
    const dy = next.y - this.y;
    const dist = Math.hypot(dx, dy);
    const step = (SPEED * dtMs) / 1000;
    this.setAnim(
      Math.abs(dx) > Math.abs(dy)
        ? dx > 0
          ? 'walk_right'
          : 'walk_left'
        : dy > 0
          ? 'walk_down'
          : 'walk_up',
    );
    if (dist <= step) {
      this.position.set(next.x, next.y);
      this.path.shift();
    } else this.position.set(this.x + (dx / dist) * step, this.y + (dy / dist) * step);
  }
}

/**
 * Visitors: the office cat (inside, among the actors) and, outside the window, a pigeon and
 * the window cleaner. When they come is decided by the clock (visitor-schedule.ts).
 */
export class Visitors {
  /** Outside the window: add above the office background, below the rain. */
  readonly outside = new Container();
  private readonly here = new Map<VisitorKind, Visitor>();
  private enabled = true;
  private theme: Theme = 'evening';
  private sinceCheck = Number.POSITIVE_INFINITY;

  constructor(
    private readonly actors: Container,
    private readonly frames: Readonly<Record<VisitorKind, VisitorFrames>>,
    private readonly grid: readonly (readonly boolean[])[],
    /** `?visitors`: everyone comes in now, for demos and screenshots. */
    private readonly always = false,
  ) {
    const mask = new Graphics();
    for (const p of PANES) mask.rect(p.x, p.y, p.w, p.h).fill(0xffffff);
    this.outside.addChild(mask);
    this.outside.mask = mask;
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    this.sinceCheck = Number.POSITIVE_INFINITY;
  }

  /** Focus mode sends visitors away and keeps them out. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    this.sinceCheck = Number.POSITIVE_INFINITY;
  }

  update(dtMs: number): void {
    this.sinceCheck += dtMs;
    if (this.sinceCheck >= 5_000) {
      this.sinceCheck = 0;
      const now = Date.now();
      for (const kind of ['cat', 'pigeon', 'cleaner'] as const) {
        const want = this.enabled && (this.always || visitorPresent(kind, now, this.theme));
        const v = this.here.get(kind);
        if (want && !v) this.arrive(kind, now);
        else if (!want && v && v.phase !== 'out') this.leave(v);
      }
    }
    for (const [kind, v] of this.here) {
      this.steer(v);
      if (!v.update(dtMs)) {
        v.destroy();
        this.here.delete(kind);
      }
    }
  }

  private arrive(kind: VisitorKind, now: number): void {
    const pick = <T>(list: readonly T[]): T => list[Math.floor(now / 60_000) % list.length] as T;
    if (kind === 'cat') {
      const v = new Visitor(kind, this.frames.cat, CAT_DOOR);
      v.path = this.route(CAT_DOOR, pick(CAT_SPOTS));
      this.actors.addChild(v);
      this.here.set(kind, v);
      return;
    }
    if (kind === 'pigeon') {
      const v = new Visitor(kind, this.frames.pigeon, pick(LEDGES));
      v.phase = 'stay';
      this.outside.addChild(v);
      this.here.set(kind, v);
      return;
    }
    // The window cleaner comes down on the rope from above the window.
    const v = new Visitor(kind, this.frames.cleaner, { x: CLEANER_AT.x, y: CLEANER_AT.y - 60 });
    v.path = [CLEANER_AT];
    this.outside.addChild(v);
    this.here.set(kind, v);
  }

  private leave(v: Visitor): void {
    v.phase = 'out';
    if (v.kind === 'cat') v.path = this.route(v.position, CAT_DOOR);
    else if (v.kind === 'cleaner') v.path = [{ x: v.x, y: v.y - 60 }];
    else v.path = [{ x: v.x + 40, y: v.y }];
  }

  /** Moods once a visitor stands still: curl up, peck now and then, wipe the glass. */
  private steer(v: Visitor): void {
    if (v.path.length > 0) return;
    if (v.phase === 'out') {
      v.fading = true;
      return;
    }
    v.phase = 'stay';
    if (v.kind === 'cat') {
      v.holdLast = 2;
      v.setAnim('action');
    } else if (v.kind === 'cleaner') v.setAnim('action');
    else v.setAnim(Math.floor(Date.now() / 3_000) % 2 === 0 ? 'action' : 'idle');
  }

  /**
   * Grid walk to the nearest open floor next to `to`, then the last hop onto it (the sofa and
   * the rug edge count as furniture on the walk grid), so the cat never crosses a desk.
   */
  private route(from: Point, to: Point): Point[] {
    const goal = this.nearestOpen(toTile(to));
    const tiles = goal ? findPath(this.grid as boolean[][], toTile(from), goal) : null;
    return [...(tiles ?? []).map((t) => tileCenter(t)), to];
  }

  private nearestOpen(t: { x: number; y: number }): { x: number; y: number } | null {
    for (let r = 0; r <= 4; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (this.grid[t.y + dy]?.[t.x + dx] === true) return { x: t.x + dx, y: t.y + dy };
        }
    return null;
  }
}
