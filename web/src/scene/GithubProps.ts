import { Container, Graphics, Text } from 'pixi.js';
import type { RackLights } from '../../../src/shared/github';
import { RACK, TRAY } from './github-spots';
import { C } from './palette';

const FONT = "'Pixelify Sans', monospace";
const UNITS = 5;
const UNIT_H = 15;
/** Pending checks blink this fast. */
const BLINK_MS = 520;

export const LIGHT_COLOR: Readonly<Record<RackLights, number>> = {
  success: C.ok,
  pending: C.warn,
  failure: C.error,
  /** On, but no pull requests to show: a calm blue. */
  none: 0x5b86b8,
  /** Off: the lights stay dark. */
  off: 0x3a3d44,
};

/** The rack's case and server units (the lights are drawn on top, separately). */
function drawRack(g: Graphics): void {
  g.rect(3, RACK.h - 2, RACK.w, 5).fill({ color: C.ink, alpha: 0.3 }); // shadow
  g.rect(0, 0, RACK.w, RACK.h).fill(C.ink);
  g.rect(2, 2, RACK.w - 4, RACK.h - 4).fill(0x3b3f4a);
  g.rect(2, 2, RACK.w - 4, 3).fill(0x555b69);
  for (let i = 0; i < UNITS; i++) {
    const y = 7 + i * UNIT_H;
    g.rect(4, y, RACK.w - 8, UNIT_H - 3).fill(0x23262e);
    g.rect(4, y, RACK.w - 8, 1).fill(0x4a4f5c);
    g.rect(7, y + 4, 14, 1)
      .rect(7, y + 7, 14, 1)
      .fill(0x4a4f5c);
  }
  g.rect(3, RACK.h, 6, 2)
    .rect(RACK.w - 9, RACK.h, 6, 2)
    .fill(C.ink);
}

/** A wooden in-tray with a few letters in it. */
function drawTray(g: Graphics, letters: number): void {
  g.clear();
  for (let i = 0; i < letters; i++) {
    const x = 3 + i * 2;
    const y = 2 - i * 2;
    g.rect(x, y, 18, 9)
      .fill(C.ink)
      .rect(x + 1, y + 1, 16, 7)
      .fill(C.cream);
    g.rect(x + 3, y + 3, 9, 1).fill(0xb9a98f);
  }
  g.rect(0, 7, TRAY.w, TRAY.h - 7).fill(C.ink);
  g.rect(1, 8, TRAY.w - 2, TRAY.h - 9).fill(0x9a6b45);
  g.rect(1, 8, TRAY.w - 2, 2).fill(0xb98457);
}

/**
 * GitHub in the office: a server rack whose lights show CI (green, amber, red, dim when off)
 * and a mail tray with the unread count. Drawing only: clicks go through the item hotspots.
 */
export class GithubProps extends Container {
  private readonly lights = new Graphics();
  private readonly tray = new Graphics();
  private readonly badge = new Container();
  private readonly badgeText: Text;
  private state: RackLights = 'off';
  private unread: number | null = null;
  private clock = 0;
  private blinkOn = true;

  constructor() {
    super();
    const rack = new Container();
    const body = new Graphics();
    drawRack(body);
    rack.addChild(body, this.lights);
    rack.position.set(RACK.x, RACK.y);
    const trayBox = new Container();
    trayBox.position.set(TRAY.x, TRAY.y);
    this.badgeText = new Text({
      text: '',
      resolution: 4,
      style: { fontFamily: FONT, fontSize: 9, fill: C.cream },
    });
    this.badgeText.anchor.set(0.5, 0.5);
    this.badge.addChild(new Graphics(), this.badgeText);
    this.badge.position.set(TRAY.w - 2, 0);
    trayBox.addChild(this.tray, this.badge);
    this.addChild(rack, trayBox);
    this.eventMode = 'none';
    this.drawLights();
    this.setUnread(null);
  }

  get lightState(): RackLights {
    return this.state;
  }

  get unreadCount(): number | null {
    return this.unread;
  }

  setLights(state: RackLights): void {
    if (state === this.state) return;
    this.state = state;
    this.blinkOn = true;
    this.drawLights();
  }

  /** The unread count, or null when unknown (off, phones, privacy keeps the number). */
  setUnread(count: number | null, more = false): void {
    this.unread = count;
    drawTray(this.tray, count === null ? 1 : Math.min(3, Math.max(1, count)));
    this.badge.visible = count !== null && count > 0;
    if (!this.badge.visible || count === null) return;
    const label = more || count > 9 ? '9+' : String(count);
    this.badgeText.text = label;
    const w = label.length > 1 ? 14 : 10;
    (this.badge.children[0] as Graphics)
      .clear()
      .rect(-w / 2, -5, w, 10)
      .fill(C.ink)
      .rect(-w / 2 + 1, -4, w - 2, 8)
      .fill(0xd9483b);
  }

  update(dtMs: number): void {
    if (this.state !== 'pending') return;
    this.clock += dtMs;
    if (this.clock < BLINK_MS) return;
    this.clock = 0;
    this.blinkOn = !this.blinkOn;
    this.drawLights();
  }

  private drawLights(): void {
    const g = this.lights.clear();
    const lit = this.state !== 'off';
    const color = LIGHT_COLOR[this.state];
    for (let i = 0; i < UNITS; i++) {
      const y = 7 + i * UNIT_H + 4;
      // Pending: every other unit blinks, like disks at work.
      const on = lit && (this.state !== 'pending' || this.blinkOn || i % 2 === 0);
      for (const x of [RACK.w - 19, RACK.w - 12]) {
        g.rect(x, y, 4, 4).fill(on ? color : LIGHT_COLOR.off);
        if (on) g.rect(x, y, 2, 1).fill({ color: 0xffffff, alpha: 0.5 });
      }
    }
  }
}
