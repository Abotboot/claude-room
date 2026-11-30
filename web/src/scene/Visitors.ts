import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { tileCenter, toTile, type Point } from './layout';
import type { Theme } from './office-look';
import { findPath } from './pathfinding';
import { VISITOR_ANIMS, type VisitorAnim, type VisitorFrames } from './sprites';
import { isScheduled, visitorPresent, type VisitorKind } from './visitor-schedule';
import { DESTROY_DEEP } from './dispose';
import { WINDOW_PANES } from './weather';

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
/** People come in through the door, like the agents. */
const DOOR: Point = { x: 56, y: 150 };
/** The kit's anchors: under the coffee counter or in the server corner, with a wrench. */
const PLUMBER_SPOTS: readonly Point[] = [
  { x: 936, y: 176 },
  { x: 1020, y: 280 },
];
const MAIL_AT: Point = { x: 536, y: 336 }; // first spot in the boss's queue
const CLIENT_AT: Point = { x: 600, y: 300 }; // right of the boss desk, facing it
const KINDS: readonly VisitorKind[] = ['cat', 'pigeon', 'cleaner', 'mail', 'plumber', 'client'];
const INDOOR = new Set<VisitorKind>(['cat', 'mail', 'plumber', 'client']);
const CHECK_MS = 5_000;
/** The two window panes; outside visitors are clipped to them (the frame stays in front). */
const PANES = WINDOW_PANES;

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

  /** Walking or fading: needs smooth frames (see frame-pace.ts). */
  get moving(): boolean {
    return this.path.length > 0 || this.fading || this.alpha < 1;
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
 * Visitors: inside, among the actors, the office cat, the mail carrier, the plumber (called
 * when an agent is stuck) and a client (called for an office party); outside the window a
 * pigeon and the window cleaner. Scheduled ones come by the clock (visitor-schedule.ts).
 */
export class Visitors {
  /** Outside the window: add above the office background, below the rain. */
  readonly outside = new Container();
  private readonly here = new Map<VisitorKind, Visitor>();
  private enabled = true;
  /** The pigeon and window cleaner come only while the window shows the Classic city. */
  private outdoor = true;
  private theme: Theme = 'evening';
  private sinceCheck = Number.POSITIVE_INFINITY;
  /** Called visitors (plumber, client) and until when they stay. */
  private readonly calls = new Map<VisitorKind, number>();
  private readonly holds = new Set<VisitorKind>();
  /** Where a called visitor goes instead of their usual spot. */
  private readonly spots = new Map<VisitorKind, Point>();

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

  /** A drawn world with its own view keeps the pigeon and window cleaner away (hidden at once). */
  setOutdoor(on: boolean): void {
    this.outdoor = on;
    this.outside.visible = on;
    this.sinceCheck = Number.POSITIVE_INFINITY;
  }

  /** Who is here now (for tests). */
  present(): VisitorKind[] {
    return [...this.here.keys()].sort();
  }

  /**
   * Asks someone over for a while (the plumber for a stuck agent, the client for a party).
   * `at` sends them to a given spot (the plumber to the GitHub rack when checks turn red).
   */
  call(kind: VisitorKind, ms: number, at?: Point): void {
    if (at) this.goTo(kind, at);
    const until = Date.now() + ms;
    if ((this.calls.get(kind) ?? 0) >= until) return;
    this.calls.set(kind, until);
    if (!this.here.has(kind)) this.sinceCheck = CHECK_MS;
  }

  /** The next visit of `kind` goes to `at`; one here now walks over. */
  private goTo(kind: VisitorKind, at: Point): void {
    this.spots.set(kind, at);
    const v = this.here.get(kind);
    if (v && v.phase !== 'out' && INDOOR.has(kind)) {
      v.phase = 'in';
      v.path = this.route(v.position, at);
    }
  }

  /**
   * Keeps someone here for as long as `on` holds (the plumber while an agent is stuck), and
   * at least `minMs` once they came, so a short blip does not send them straight back out.
   */
  hold(kind: VisitorKind, on: boolean, minMs = 30_000): void {
    if (on === this.holds.has(kind)) return;
    if (on) {
      this.holds.add(kind);
      this.call(kind, minMs);
    } else {
      this.holds.delete(kind);
      this.sinceCheck = CHECK_MS;
    }
  }

  private wanted(kind: VisitorKind, now: number): boolean {
    if (!this.enabled) return false;
    if (!this.outdoor && !INDOOR.has(kind)) return false;
    if (this.always || this.holds.has(kind)) return true;
    if ((this.calls.get(kind) ?? 0) > now) return true;
    return isScheduled(kind) && visitorPresent(kind, now, this.theme);
  }

  /** Someone walking in, out or across the room right now. */
  get moving(): boolean {
    for (const v of this.here.values()) if (v.moving) return true;
    return false;
  }

  update(dtMs: number): void {
    this.sinceCheck += dtMs;
    if (this.sinceCheck >= CHECK_MS) {
      this.sinceCheck = 0;
      const now = Date.now();
      for (const kind of KINDS) {
        const want = this.wanted(kind, now);
        const v = this.here.get(kind);
        if (want && !v) this.arrive(kind, now);
        else if (!want && v && v.phase !== 'out') this.leave(v);
      }
    }
    for (const [kind, v] of this.here) {
      this.steer(v);
      if (!v.update(dtMs)) {
        v.destroy(DESTROY_DEEP);
        this.here.delete(kind);
      }
    }
  }

  private arrive(kind: VisitorKind, now: number): void {
    const pick = <T>(list: readonly T[]): T => list[Math.floor(now / 60_000) % list.length] as T;
    if (INDOOR.has(kind)) {
      const from = kind === 'cat' ? CAT_DOOR : DOOR;
      const to =
        this.spots.get(kind) ??
        (kind === 'cat'
          ? pick(CAT_SPOTS)
          : kind === 'plumber'
            ? pick(PLUMBER_SPOTS)
            : kind === 'mail'
              ? MAIL_AT
              : CLIENT_AT);
      const v = new Visitor(kind, this.frames[kind], from);
      v.path = this.route(from, to);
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
    this.spots.delete(v.kind);
    if (v.kind === 'cat') v.path = this.route(v.position, CAT_DOOR);
    else if (INDOOR.has(v.kind)) v.path = this.route(v.position, DOOR);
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
    } else if (v.kind === 'pigeon')
      v.setAnim(Math.floor(Date.now() / 3_000) % 2 === 0 ? 'action' : 'idle');
    // The window cleaner wipes, the plumber fixes, the mail carrier hands over, the client shakes hands.
    else v.setAnim('action');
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
