import { Container, Sprite, Text, type Texture } from 'pixi.js';
import { renameAgent, type Look } from '../../../src/shared/config';
import type { Agent } from '../../../src/shared/state';
import { Bubble, type BubbleStyle } from './Bubble';
import { LAYOUT, type Point } from './layout';
import { C } from './palette';
import { ANIMS, type AnimName, type Frames, type SpriteSet } from './sprites';
import type { Pose } from './targets';

const SCALE = 2;
const SPEED_PX_PER_SEC = 150;
const ASK_TAP_MS = 30_000;
const ASK_SLEEP_MS = 120_000;
const REST_SLEEP_MS = 45_000;
const CELEBRATE_MS = 1_800;

const STILL_ANIM: Record<Pose, AnimName> = {
  'sit-type': 'sit_typing',
  'sit-think': 'sit_typing',
  'sit-idle': 'sit_typing',
  read: 'reading',
  terminal: 'at_terminal',
  browse: 'look_window',
  plan: 'look_window',
  ask: 'asking',
  rest: 'idle',
  coffee: 'coffee',
  error: 'error',
  leave: 'idle',
};

/** One agent: sprite-sheet body + project-colored shirt (+ optional hat), walking a path. */
export class Character extends Container {
  readonly agentId: string;
  /** Position on the walk grid (world px, without the seated drop). */
  point: Point;
  pose: Pose = 'sit-idle';
  seated = false;
  readonly bubble = new Bubble();
  private path: Point[] = [];
  private arrivedAt = 0;
  private t = Math.random() * 1000;
  private anim: AnimName = 'idle';
  private frame = 0;
  private frameT = 0;
  private holdAnim: { name: AnimName; until: number } | null = null;
  private readonly body = new Sprite();
  private readonly shirt = new Sprite();
  private readonly hat = new Sprite();
  private readonly nameTag: Text;
  private readonly frames: Frames;
  private readonly maskFrames: Frames | null;
  private readonly sprites: SpriteSet;
  private hatFrames: Frames | null = null;
  private look: Look;
  private fading = false;
  private agent: Agent;
  private drop = 0;

  constructor(agent: Agent, spawn: Point, sprites: SpriteSet, look: Look) {
    super();
    this.agent = agent;
    this.sprites = sprites;
    this.look = look;
    this.agentId = agent.id;
    this.point = spawn;
    const junior = agent.parentId !== null;
    this.frames = junior ? sprites.junior : sprites.agent;
    this.maskFrames = junior ? null : sprites.agentMask;
    for (const s of [this.body, this.shirt, this.hat]) {
      s.anchor.set(0.5, 1);
      s.scale.set(SCALE);
      s.roundPixels = true;
    }
    this.shirt.visible = !junior;
    this.nameTag = new Text({
      text: this.shownName,
      resolution: 3,
      style: {
        fontFamily: "'Pixelify Sans', monospace",
        fontSize: 11,
        fill: C.cream,
        stroke: { color: C.ink, width: 3 },
      },
    });
    this.nameTag.anchor.set(0.5, 0);
    this.nameTag.position.set(0, 2);
    this.addChild(this.body, this.shirt, this.hat, this.nameTag);
    this.position.set(spawn.x, spawn.y);
    this.alpha = 0;
    this.setLook(look);
    this.setAnim('idle');
  }

  /** Main agents show the project's display name; helpers keep their own type name. */
  private get shownName(): string {
    const { name, project, parentId } = this.agent;
    return parentId === null ? renameAgent(name, project, this.look.name) : name;
  }

  /** Shirt color, hat and display name from the character editor (applied live). */
  setLook(look: Look): void {
    this.look = look;
    this.shirt.tint = look.shirt;
    // Hats are drawn on the full-size agent grid, so helpers (smaller sheet) go without.
    this.hatFrames = look.hat && this.maskFrames ? this.sprites.hats[look.hat] : null;
    this.hat.visible = this.hatFrames !== null;
    this.applyFrame();
    this.refreshText();
  }

  get walking(): boolean {
    return this.path.length > 0;
  }

  get dwellMs(): number {
    return this.walking ? 0 : this.t - this.arrivedAt;
  }

  /** Bubble anchor in world space (the Director draws bubbles on a layer above everything). */
  get headPoint(): Point {
    return { x: this.x, y: this.y + this.drop - (this.agent.parentId ? 72 : 86) };
  }

  walk(path: Point[]): void {
    this.path = path;
  }

  play(name: AnimName, ms: number): void {
    this.holdAnim = { name, until: this.t + ms };
  }

  setInfo(agent: Agent): void {
    const wasWorking = this.agent.status === 'working';
    if (agent.status === 'done' && wasWorking) this.play('celebrate', CELEBRATE_MS);
    this.agent = agent;
    this.refreshText();
  }

  private refreshText(): void {
    const agent = this.agent;
    const name = this.shownName;
    if (this.nameTag.text !== name) this.nameTag.text = name;
    const style: BubbleStyle =
      agent.status === 'asking'
        ? 'ask'
        : agent.status === 'error'
          ? 'error'
          : agent.status === 'done'
            ? 'done'
            : 'normal';
    const text = agent.status === 'asking' ? agent.question : (agent.activity?.label ?? null);
    this.bubble.show(name, text, style);
    this.nameTag.visible = false;
  }

  fadeOut(): void {
    this.fading = true;
  }

  get holding(): boolean {
    return this.holdAnim !== null && this.holdAnim.until > this.t;
  }

  /** Returns false when the character has fully faded out and can be removed. */
  update(dtMs: number): boolean {
    this.t += dtMs;
    this.alpha = this.fading
      ? Math.max(0, this.alpha - dtMs / 400)
      : Math.min(1, this.alpha + dtMs / 300);
    if (this.fading && this.alpha === 0) return false;
    if (!this.holding) this.move(dtMs);
    const targetDrop = !this.walking && this.seated ? LAYOUT.sitDrop : 0;
    this.drop +=
      Math.sign(targetDrop - this.drop) * Math.min(Math.abs(targetDrop - this.drop), dtMs / 4);
    this.body.y = this.drop;
    this.shirt.y = this.drop;
    this.hat.y = this.drop;
    this.nameTag.y = this.drop + 2;
    this.zIndex = this.y + this.drop;
    this.setAnim(this.chooseAnim());
    this.stepFrame(dtMs);
    this.bubble.tick(dtMs);
    return true;
  }

  private chooseAnim(): AnimName {
    if (this.holding && this.holdAnim) return this.holdAnim.name;
    const next = this.path[0];
    if (next) {
      const dx = next.x - this.x;
      const dy = next.y - this.y;
      if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'walk_right' : 'walk_left';
      return dy > 0 ? 'walk_down' : 'walk_up';
    }
    if (this.pose === 'ask') {
      const waited = Date.now() - (this.agent.waitingSince ?? Date.now());
      return waited > ASK_SLEEP_MS ? 'sleeping' : waited > ASK_TAP_MS ? 'foot_tap' : 'asking';
    }
    if (this.pose === 'rest' && Date.now() - this.agent.updatedAt > REST_SLEEP_MS)
      return 'sleeping';
    if (this.pose === 'leave') return 'walk_up';
    return STILL_ANIM[this.pose];
  }

  private setAnim(name: AnimName): void {
    if (name === this.anim && this.body.texture) return;
    this.anim = name;
    this.frame = 0;
    this.frameT = 0;
    this.applyFrame();
  }

  private stepFrame(dtMs: number): void {
    const a = ANIMS[this.anim];
    const still = this.pose === 'sit-idle' && this.anim === 'sit_typing';
    const fps = this.pose === 'sit-think' && this.anim === 'sit_typing' ? 2 : a.fps;
    if (still) return;
    this.frameT += dtMs;
    const step = 1000 / fps;
    while (this.frameT >= step) {
      this.frameT -= step;
      this.frame = (this.frame + 1) % a.frames;
      this.applyFrame();
    }
  }

  private applyFrame(): void {
    const tex = this.frames[this.anim][this.frame] as Texture;
    this.body.texture = tex;
    if (this.maskFrames) this.shirt.texture = this.maskFrames[this.anim][this.frame] as Texture;
    if (this.hatFrames) this.hat.texture = this.hatFrames[this.anim][this.frame] as Texture;
  }

  private move(dtMs: number): void {
    const next = this.path[0];
    if (!next) return;
    const dx = next.x - this.x;
    const dy = next.y - this.y;
    const dist = Math.hypot(dx, dy);
    const step = (SPEED_PX_PER_SEC * dtMs) / 1000;
    if (dist <= step) {
      this.position.set(next.x, next.y);
      this.point = next;
      this.path = this.path.slice(1);
      if (this.path.length === 0) this.arrivedAt = this.t;
    } else {
      this.position.set(this.x + (dx / dist) * step, this.y + (dy / dist) * step);
    }
  }
}
