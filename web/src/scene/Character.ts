import { Container, Graphics, Text } from 'pixi.js';
import type { Agent } from '../../../src/shared/state';
import { Bubble, type BubbleStyle } from './Bubble';
import type { Tile } from './layout';
import { C, HAIRS, SHIRTS, SKINS, pickBy } from './palette';
import type { Pose } from './targets';

export type Facing = 'up' | 'down' | 'left' | 'right';

const SPEED_TILES_PER_SEC = 5;
const FACING_FOR_POSE: Partial<Record<Pose, Facing>> = {
  terminal: 'right',
  coffee: 'right',
  rest: 'down',
  leave: 'left',
};

/** One agent drawn with simple shapes (swap for sprite sheets later, same API). */
export class Character extends Container {
  readonly agentId: string;
  tile: Tile;
  pose: Pose = 'sit-idle';
  facing: Facing = 'down';
  private path: Tile[] = [];
  private arrivedAt = 0;
  private t = Math.random() * 1000;
  private readonly tileSize: number;
  private readonly rig = new Container();
  private readonly shadow = new Graphics();
  private readonly legs = new Graphics();
  private readonly body = new Graphics();
  private readonly armL = new Graphics();
  private readonly armR = new Graphics();
  private readonly head = new Graphics();
  private readonly prop = new Graphics();
  private readonly fx = new Graphics();
  private readonly nameTag: Text;
  readonly bubble = new Bubble();
  private shirt: number;
  private readonly skin: number;
  private readonly hair: number;
  private small: boolean;
  private fading = false;

  constructor(agent: Agent, spawn: Tile, tileSize: number) {
    super();
    this.agentId = agent.id;
    this.tile = spawn;
    this.tileSize = tileSize;
    this.shirt = pickBy(SHIRTS, agent.project);
    this.skin = pickBy(SKINS, agent.id);
    this.hair = pickBy(HAIRS, `${agent.id}h`);
    this.small = agent.parentId !== null;
    this.nameTag = new Text({
      text: agent.name,
      resolution: 4,
      style: {
        fontFamily: 'Menlo, Consolas, monospace',
        fontSize: 8,
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 3 },
      },
    });
    this.nameTag.anchor.set(0.5, 0);
    this.nameTag.position.set(0, 3);
    this.rig.addChild(
      this.shadow,
      this.legs,
      this.body,
      this.armL,
      this.armR,
      this.head,
      this.prop,
    );
    this.addChild(this.rig, this.fx, this.nameTag, this.bubble);
    this.bubble.position.set(0, this.small ? -30 : -36);
    this.rig.scale.set(this.small ? 0.8 : 1);
    this.position.set(...this.center(spawn));
    this.alpha = 0;
    this.drawStatic();
  }

  get walking(): boolean {
    return this.path.length > 0;
  }

  get dwellMs(): number {
    return this.walking ? 0 : this.t - this.arrivedAt;
  }

  walk(path: Tile[]): void {
    this.path = path;
  }

  setInfo(agent: Agent): void {
    if (this.nameTag.text !== agent.name) this.nameTag.text = agent.name;
    const style: BubbleStyle =
      agent.status === 'asking'
        ? 'ask'
        : agent.status === 'error'
          ? 'error'
          : agent.status === 'done'
            ? 'done'
            : 'normal';
    const text = agent.status === 'asking' ? agent.question : (agent.activity?.label ?? null);
    this.bubble.show(text, style);
  }

  fadeOut(): void {
    this.fading = true;
  }

  /** Returns false when the character has fully faded out and can be removed. */
  update(dtMs: number): boolean {
    this.t += dtMs;
    this.alpha = this.fading
      ? Math.max(0, this.alpha - dtMs / 400)
      : Math.min(1, this.alpha + dtMs / 300);
    if (this.fading && this.alpha === 0) return false;
    this.move(dtMs);
    this.zIndex = this.y;
    this.animate();
    return true;
  }

  private center(t: Tile): [number, number] {
    return [t.x * this.tileSize + this.tileSize / 2, t.y * this.tileSize + this.tileSize - 4];
  }

  private move(dtMs: number): void {
    const next = this.path[0];
    if (!next) return;
    const [tx, ty] = this.center(next);
    const dx = tx - this.x;
    const dy = ty - this.y;
    const dist = Math.hypot(dx, dy);
    const step = (SPEED_TILES_PER_SEC * this.tileSize * dtMs) / 1000;
    if (Math.abs(dx) > Math.abs(dy)) this.facing = dx > 0 ? 'right' : 'left';
    else if (dy !== 0) this.facing = dy > 0 ? 'down' : 'up';
    if (dist <= step) {
      this.position.set(tx, ty);
      this.tile = next;
      this.path = this.path.slice(1);
      if (this.path.length === 0) this.arrivedAt = this.t;
    } else {
      this.position.set(this.x + (dx / dist) * step, this.y + (dy / dist) * step);
    }
  }

  private drawStatic(): void {
    this.shadow.clear().ellipse(0, 0, 9, 3).fill({ color: C.shadow, alpha: 0.25 });
    this.body.clear().roundRect(-7, -20, 14, 13, 3).fill(this.shirt);
    for (const arm of [this.armL, this.armR])
      arm.clear().roundRect(-2, 0, 4, 10, 2).fill(this.shirt);
    this.armL.position.set(-8, -19);
    this.armR.position.set(8, -19);
  }

  private drawHead(): void {
    const h = this.head.clear().circle(0, -26, 7).fill(this.skin);
    if (this.facing === 'up') {
      h.circle(0, -27, 7).fill(this.hair);
      return;
    }
    h.roundRect(-7, -34, 14, 6, 3).fill(this.hair);
    const eyeX = this.facing === 'left' ? -3 : this.facing === 'right' ? 3 : 0;
    if (this.facing === 'down') {
      h.rect(-3, -26, 2, 2).fill(0x222222).rect(2, -26, 2, 2).fill(0x222222);
    } else {
      h.rect(eyeX - 1, -26, 2, 2).fill(0x222222);
    }
  }

  private animate(): void {
    const pose: Pose = this.walking ? 'leave' : this.pose;
    if (!this.walking)
      this.facing = FACING_FOR_POSE[this.pose] ?? (this.pose === 'rest' ? 'down' : 'up');
    const s = this.t / 1000;
    const walkPhase = this.walking ? Math.sin(s * 14) : 0;
    const sitting = !this.walking && (this.pose.startsWith('sit') || this.pose === 'error');
    const restingOnSofa = !this.walking && this.pose === 'rest';

    this.legs.clear();
    if (sitting || restingOnSofa) {
      this.legs.rect(-6, -8, 5, 4).fill(0x2f3542).rect(1, -8, 5, 4).fill(0x2f3542);
    } else {
      this.legs
        .rect(-6, -8, 5, 8 + walkPhase * 2)
        .fill(0x2f3542)
        .rect(1, -8, 5, 8 - walkPhase * 2)
        .fill(0x2f3542);
    }

    let bob = this.walking ? Math.abs(walkPhase) * 1.5 : 0;
    let armL = 0;
    let armR = 0;
    this.prop.clear();
    this.fx.clear();
    switch (pose) {
      case 'sit-type':
      case 'terminal':
        armL = Math.sin(s * 30) * 0.35 - 0.6;
        armR = Math.sin(s * 30 + 2) * 0.35 + 0.6;
        bob = Math.abs(Math.sin(s * 6)) * 0.6;
        break;
      case 'sit-think':
        bob = Math.sin(s * 2) * 0.8;
        this.fx
          .circle(10 + Math.sin(s * 3) * 2, -40 - ((s * 8) % 6), 1.5)
          .fill({ color: 0xffffff, alpha: 0.7 });
        break;
      case 'read':
        armL = -0.9;
        armR = 0.9;
        this.prop
          .rect(-6, -22, 12, 9)
          .fill(0xffffff)
          .rect(-4, -20, 8, 1)
          .fill(0x999999)
          .rect(-4, -17, 6, 1)
          .fill(0x999999);
        bob = Math.sin(s * 3) * 0.5;
        break;
      case 'plan':
        armR = -2.4 + Math.sin(s * 8) * 0.4;
        break;
      case 'ask': {
        armR = -2.8 + Math.sin(s * 5) * 0.15;
        bob = Math.abs(Math.sin(s * 4)) * 1.5;
        const scale = 1 + Math.sin(s * 6) * 0.06;
        this.bubble.scale.set(scale);
        break;
      }
      case 'coffee':
        armR = -1.2;
        this.prop.rect(7, -20, 5, 6).fill(0xffffff).rect(8, -19, 3, 2).fill(0x6f4e37);
        this.fx
          .circle(9 + Math.sin(s * 4), -24 - ((s * 10) % 8), 1.2)
          .fill({ color: 0xffffff, alpha: 0.6 });
        break;
      case 'rest':
        this.fx.position.set(0, 0);
        [0, 1, 2].forEach((i) => {
          const p = (s * 0.6 + i / 3) % 1;
          this.fx.rect(8 + p * 6, -30 - p * 14, 4 - i, 1).fill({ color: 0xffffff, alpha: 1 - p });
        });
        break;
      case 'error':
        armR = -2.6 + Math.sin(s * 12) * 0.3;
        [0, 1, 2, 3].forEach((i) => {
          const p = (s * 0.8 + i / 4) % 1;
          this.fx
            .circle(-4 + i * 3 + Math.sin(s * 3 + i) * 2, -34 - p * 16, 2 + p * 3)
            .fill({ color: C.smoke, alpha: 0.6 * (1 - p) });
        });
        break;
      case 'browse':
      case 'sit-idle':
      case 'leave':
        break;
    }
    if (pose !== 'ask') this.bubble.scale.set(1);
    this.armL.rotation = armL;
    this.armR.rotation = armR;
    this.rig.y = -bob;
    this.drawHead();
  }
}
