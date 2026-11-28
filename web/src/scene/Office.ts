import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { LAYOUT } from './layout';
import { C } from './palette';
import { cut, type SpriteSet } from './sprites';

export type Theme = 'evening' | 'night';
type MonitorMode = 'off' | 'idle' | 'code';

/** Painted office background plus the few things that move: monitors, LEDs, steam, desk fronts. */
export class Office extends Container {
  /** Desk fronts cut from the background; added to the actor layer so they can cover seated agents. */
  readonly deskFronts: Sprite[] = [];
  private readonly bg = new Sprite();
  private readonly screens: Graphics[] = [];
  private readonly modes: MonitorMode[] = [];
  private readonly fx = new Graphics();
  private elapsed = 0;

  constructor(private readonly sprites: SpriteSet) {
    super();
    this.bg.roundPixels = true;
    this.addChild(this.bg);
    LAYOUT.desks.forEach((desk) => {
      const front = new Sprite();
      front.position.set(desk.front.x, desk.front.y);
      front.zIndex = desk.front.y + desk.front.h;
      this.deskFronts.push(front);
      const screen = new Graphics();
      screen.position.set(desk.screen.x, desk.screen.y);
      this.screens.push(screen);
      this.addChild(screen);
    });
    this.addChild(this.fx);
    const boss = new Text({
      text: 'BOSS',
      resolution: 3,
      style: {
        fontFamily: "'Pixelify Sans', monospace",
        fontSize: 13,
        letterSpacing: 2,
        fill: 0xe8b65a,
      },
    });
    boss.anchor.set(0.5);
    boss.position.set(LAYOUT.bossLabel.x, LAYOUT.bossLabel.y);
    this.addChild(boss);
    this.setTheme('evening');
  }

  setTheme(theme: Theme): void {
    const tex = this.sprites.office[theme];
    this.bg.texture = tex;
    LAYOUT.desks.forEach((desk, i) => {
      const f = desk.front;
      const sprite = this.deskFronts[i];
      if (sprite) sprite.texture = cut(tex, f.x, f.y, f.w, f.h);
    });
  }

  /** Show or hide the painted room (hidden in the OBS overlay, where only people are drawn). */
  setBackdrop(visible: boolean): void {
    this.visible = visible;
    this.deskFronts.forEach((f) => (f.visible = visible));
  }

  setMonitor(deskIndex: number, mode: MonitorMode): void {
    this.modes[deskIndex] = mode;
  }

  update(dtMs: number): void {
    this.elapsed += dtMs;
    this.screens.forEach((g, i) => this.drawScreen(g, i, this.modes[i] ?? 'off'));
    this.drawFx();
  }

  private drawScreen(g: Graphics, deskIndex: number, mode: MonitorMode): void {
    const { w, h } = LAYOUT.desks[deskIndex]?.screen ?? { w: 60, h: 34 };
    g.clear()
      .rect(0, 0, w, h)
      .fill(mode === 'off' ? C.screenOff : C.screenOn);
    if (mode === 'off') {
      g.rect(w / 2 - 3, h / 2 - 3, 6, 6).fill(C.screenDot);
      return;
    }
    const scroll = Math.floor(this.elapsed / (mode === 'code' ? 160 : 900)) + deskIndex * 7;
    for (let line = 0; line < 5; line++) {
      const n = Math.imul(scroll + line, 2654435761) >>> 0;
      const indent = (n >>> 3) % 3;
      let x = 4 + indent * 6;
      for (let tok = 0; tok < 3 && x < w - 8; tok++) {
        const len = 6 + ((n >>> (7 + tok * 3)) % 14);
        const width = Math.min(len, w - 4 - x);
        g.rect(x, 4 + line * 6, width, 2).fill(
          C.code[(n >>> (11 + tok)) % C.code.length] as number,
        );
        x += width + 4;
      }
    }
    if (mode === 'code' && Math.floor(this.elapsed / 500) % 2 === 0)
      g.rect(4, h - 6, 6, 3).fill(C.cream);
  }

  private drawFx(): void {
    const t = this.elapsed;
    const g = this.fx.clear();
    const leds: Array<[number, number, number]> = [
      [1050, 46, 0],
      [1056, 106, 400],
      [1050, 126, 900],
    ];
    for (const [x, y, delay] of leds)
      if (Math.floor((t + delay) / 400) % 2 === 0) g.rect(x, y, 2, 2).fill(C.led);
    if (Math.floor(t / 500) % 2 === 0) g.rect(1008, 222, 8, 4).fill(C.led);
    [0, 700, 1400].forEach((delay, i) => {
      const p = ((t + delay) % 2100) / 2100;
      const stepP = Math.floor(p * 6) / 6;
      g.rect(954 + i * 3, 78 - stepP * 24, 4, 4).fill({ color: C.steam, alpha: 0.8 * (1 - stepP) });
    });
  }
}
