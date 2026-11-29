import { Container, Graphics, Rectangle, Sprite, Text, type Texture } from 'pixi.js';
import { renameAgent, type Look } from '../../../src/shared/config';
import { contextLabel, contextLeft } from '../../../src/shared/models';
import type { Agent } from '../../../src/shared/state';
import { Bubble, type BubbleStyle } from './Bubble';
import { ENERGY_BAR, barFill, energyColor, tiredAnim } from './energy';
import { LAYOUT, type Point } from './layout';
import { C } from './palette';
import { ANIMS, type AnimName, type Frames, type SpriteSet } from './sprites';
import type { Pose } from './targets';
import { pixelText } from './glyphs';
import { moodOf, type Mood } from '../../../src/shared/personality';
import { drawMood } from './moodIcon';

const SCALE = 2;
const SPEED_PX_PER_SEC = 150;
const ASK_TAP_MS = 30_000;
const ASK_SLEEP_MS = 120_000;
const REST_SLEEP_MS = 45_000;
const CELEBRATE_MS = 1_800;
/** Gap between the top of the head and the energy bar, and the room the bar takes. */
const BAR_GAP = 4;
const BAR_SPACE = ENERGY_BAR.h + ENERGY_BAR.pad * 2 + BAR_GAP;
const GHOST_ALPHA = 0.45;
/** An idle teammate looks around on the sofa for a moment before dozing off. */
const NAP_DOZE_MS = 6_000;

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
  nap: 'sleeping',
  coffee: 'coffee',
  error: 'error',
  leave: 'idle',
  handoff: 'idle',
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
  private readonly energy = new Graphics();
  private energyLeft: number | null = null;
  private showEnergy = true;
  private readonly nameTag: Text;
  /** "62% context left", shown above the energy bar while the pointer is on the character. */
  private readonly energyTip: Text;
  private hovering = false;
  /** Tiny pixel mood icon by the head: a heart (happy), a cloud (grumpy), a z (sleepy). */
  private readonly moodIcon = new Graphics();
  private mood: Mood = 'calm';
  private sinceMood = 0;
  /** The hover bubble shows a thought: the context label would sit under it, so it hides. */
  private showingThought = false;
  /** "stuck?" over the head while the stuck detector flags this agent. */
  private readonly stuckTag = new Text({
    text: 'stuck?',
    resolution: 3,
    style: {
      fontFamily: "'Pixelify Sans', monospace",
      fontSize: 11,
      fill: 0xf2b84b,
      stroke: { color: C.ink, width: 3 },
    },
  });
  /** Pixel ring at the feet of the selected character. */
  private readonly ring = new Graphics()
    .rect(-14, -3, 28, 2)
    .rect(-14, 3, 28, 2)
    .rect(-18, -1, 4, 4)
    .rect(14, -1, 4, 4)
    .fill(C.ask);
  private frames: Frames;
  private maskFrames: Frames | null;
  /** A helper (subagent): the smaller sheet, a painted shirt and no hat. */
  readonly helper: boolean;
  private readonly sprites: SpriteSet;
  private hatFrames: Frames | null = null;
  private look: Look;
  /** Last look drawn, so per-sync calls with an unchanged look are free. */
  private applied: Look | null = null;
  private fading = false;
  /** Removed from the room while walking: fade once the walk (usually out the door) ends. */
  private fadeWhenStill = false;
  /** Walking with a document (subagent hand-off): uses the carry animations. */
  carrying = false;
  /** Guests from another room (only here for the boss queue) are drawn see-through. */
  private ghost = false;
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
    this.helper = junior;
    this.frames = junior ? sprites.junior : sprites.agent;
    this.maskFrames = junior ? null : sprites.agentMask;
    for (const s of [this.body, this.shirt, this.hat]) {
      s.anchor.set(0.5, 1);
      s.scale.set(SCALE);
      s.roundPixels = true;
    }
    this.shirt.visible = !junior;
    this.nameTag = new Text({
      text: pixelText(this.shownName),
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
    this.energyTip = new Text({
      text: '',
      resolution: 3,
      style: {
        fontFamily: "'Pixelify Sans', monospace",
        fontSize: 11,
        fill: C.cream,
        stroke: { color: C.ink, width: 3 },
      },
    });
    this.energyTip.anchor.set(0.5, 1);
    this.energyTip.visible = false;
    this.ring.visible = false;
    this.addChild(
      this.ring,
      this.body,
      this.shirt,
      this.hat,
      this.nameTag,
      this.energy,
      this.energyTip,
      this.stuckTag,
      this.moodIcon,
    );
    this.stuckTag.anchor.set(0, 1);
    this.stuckTag.visible = false;
    this.applyMeta(agent);
    this.position.set(spawn.x, spawn.y);
    this.alpha = 0;
    // Clickable body (opens the monitor zoom; hovering draws links to subagents); a little wider than the sprite for easy taps.
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new Rectangle(-22, junior ? -80 : -96, 44, junior ? 80 : 96);
    this.on('pointerover', () => this.setHovering(true));
    this.on('pointerout', () => this.setHovering(false));
    this.setLook(look);
    this.setAnim('idle');
  }

  /** Main agents show the project's display name; helpers keep their own type name. */
  private get shownName(): string {
    const { name, project, parentId } = this.agent;
    return parentId === null ? renameAgent(name, project, this.look.name) : name;
  }

  /**
   * Draw with other frames of the same layout (a drawn world's people, or the painted ones
   * again). A helper keeps the helper sheet's size.
   */
  setSkin(frames: Frames, mask: Frames | null): void {
    if (frames === this.frames && mask === this.maskFrames) return;
    this.frames = frames;
    this.maskFrames = this.helper ? null : mask;
    this.hatFrames = this.look.hat && this.maskFrames ? this.sprites.hats[this.look.hat] : null;
    this.hat.visible = this.hatFrames !== null;
    this.applyFrame();
  }

  /** Shirt color, hat and display name from the character editor (applied live). */
  setLook(look: Look): void {
    const prev = this.applied;
    if (prev && prev.name === look.name && prev.shirt === look.shirt && prev.hat === look.hat)
      return;
    this.applied = look;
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

  /** Walking, fading or sitting down: needs smooth frames (see frame-pace.ts). */
  get moving(): boolean {
    if (this.path.length > 0 || this.fading) return true;
    const targetAlpha = this.ghost ? GHOST_ALPHA : 1;
    const targetDrop = this.seated ? LAYOUT.sitDrop : 0;
    return this.alpha !== targetAlpha || this.drop !== targetDrop;
  }

  get dwellMs(): number {
    return this.walking ? 0 : this.t - this.arrivedAt;
  }

  /** Bubble anchor in world space (the Director draws bubbles on a layer above everything). */
  get headPoint(): Point {
    const bar = this.energy.visible ? BAR_SPACE : 0;
    return { x: this.x, y: this.top - bar };
  }

  /** World y of the top of the head. */
  private get top(): number {
    return this.y + this.drop - (this.agent.parentId ? 72 : 86);
  }

  /** Middle of the body in world space, where "works for" links attach. */
  get chestPoint(): Point {
    return { x: this.x, y: this.y + this.drop - (this.agent.parentId ? 34 : 44) };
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
    this.applyMeta(agent);
    this.refreshText();
    this.stuckTag.visible = !!agent.stuck;
    this.refreshMood();
  }

  private refreshMood(): void {
    const mood = moodOf(this.agent, Date.now());
    if (mood === this.mood) return;
    this.mood = mood;
    drawMood(this.moodIcon, mood);
  }

  private refreshText(): void {
    const agent = this.agent;
    const name = this.shownName;
    if (this.nameTag.text !== pixelText(name)) this.nameTag.text = pixelText(name);
    const style: BubbleStyle =
      agent.status === 'asking'
        ? 'ask'
        : agent.status === 'error'
          ? 'error'
          : agent.status === 'done'
            ? 'done'
            : 'normal';
    // Hovering shows what the agent is thinking (its latest message), when there is one.
    const thinking = this.hovering && agent.status !== 'asking' && agent.thought;
    const text = thinking
      ? `“${agent.thought}”`
      : agent.status === 'asking'
        ? agent.question
        : (agent.activity?.label ?? null);
    this.showingThought = !!thinking;
    this.bubble.show(name, text, style, !!thinking);
    this.nameTag.visible = false;
  }

  /** Show or hide the energy bar (the Meters toggle). */
  setEnergyVisible(on: boolean): void {
    this.showEnergy = on;
    this.drawEnergy();
  }

  setSelected(selected: boolean): void {
    this.ring.visible = selected;
  }

  setGhost(ghost: boolean): void {
    this.ghost = ghost;
  }

  fadeOut(): void {
    if (this.path.length > 0) this.fadeWhenStill = true;
    else this.fading = true;
  }

  /** Fade at the end of the next walk (a junior heading out after handing over its report). */
  fadeAfterNextWalk(): void {
    this.fadeWhenStill = true;
  }

  get holding(): boolean {
    return this.holdAnim !== null && this.holdAnim.until > this.t;
  }

  /** Returns false when the character has fully faded out and can be removed. */
  update(dtMs: number): boolean {
    this.t += dtMs;
    this.alpha = this.fading
      ? Math.max(0, this.alpha - dtMs / 400)
      : Math.min(this.ghost ? GHOST_ALPHA : 1, this.alpha + dtMs / 300);
    if (this.fading && this.alpha === 0) return false;
    const wasWalking = this.path.length > 0;
    if (!this.holding) this.move(dtMs);
    if (wasWalking && this.path.length === 0) {
      this.carrying = false;
      if (this.fadeWhenStill) this.fading = true;
    }
    const targetDrop = !this.walking && this.seated ? LAYOUT.sitDrop : 0;
    this.drop +=
      Math.sign(targetDrop - this.drop) * Math.min(Math.abs(targetDrop - this.drop), dtMs / 4);
    this.body.y = this.drop;
    this.shirt.y = this.drop;
    this.hat.y = this.drop;
    this.energy.y = this.top - this.y - BAR_GAP;
    this.energyTip.y = this.energy.y - ENERGY_BAR.h - ENERGY_BAR.pad * 2 - 2;
    // Beside the chest: speech bubbles sit above the head and would cover it.
    this.stuckTag.position.set(16, this.drop - 52);
    this.moodIcon.position.set(-22, this.drop - 90);
    this.sinceMood += dtMs;
    if (this.sinceMood >= 1_000) {
      this.sinceMood = 0;
      this.refreshMood();
    }
    this.ring.y = this.drop;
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
      const kind = this.carrying ? 'carry' : 'walk';
      if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? `${kind}_right` : `${kind}_left`;
      return dy > 0 ? `${kind}_down` : `${kind}_up`;
    }
    const tired = tiredAnim(this.energyLeft, this.pose, this.seated, this.t);
    if (tired) return tired;
    if (this.pose === 'ask') {
      const waited = Date.now() - (this.agent.waitingSince ?? Date.now());
      return waited > ASK_SLEEP_MS ? 'sleeping' : waited > ASK_TAP_MS ? 'foot_tap' : 'asking';
    }
    if (this.pose === 'rest' && Date.now() - this.agent.updatedAt > REST_SLEEP_MS)
      return 'sleeping';
    if (this.pose === 'nap' && Date.now() - this.agent.updatedAt < NAP_DOZE_MS) return 'idle';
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

  /** Energy bar follows the context usage read from the transcript (hats come from the look). */
  private applyMeta(agent: Agent): void {
    const left = contextLeft(agent.model, agent.usage);
    if (left !== this.energyLeft) {
      this.energyLeft = left;
      this.drawEnergy();
    }
  }

  private setHovering(on: boolean): void {
    this.hovering = on;
    this.refreshText();
    this.drawEnergy();
  }

  private drawEnergy(): void {
    const left = this.energyLeft;
    const label = contextLabel(left);
    const tip = label === null ? null : pixelText(label);
    if (tip && this.energyTip.text !== tip) this.energyTip.text = tip;
    this.energyTip.visible =
      this.hovering && this.showEnergy && tip !== null && !this.showingThought;
    const g = this.energy.clear();
    g.visible = this.showEnergy && left !== null;
    if (!g.visible || left === null) return;
    const { w, h, pad, frame } = ENERGY_BAR;
    // Origin is the bottom-center of the frame.
    g.rect(-w / 2 - pad, -h - pad * 2, w + pad * 2, h + pad * 2).fill(frame);
    const fill = barFill(left);
    if (fill > 0) g.rect(-w / 2, -h - pad, fill, h).fill(energyColor(left));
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
