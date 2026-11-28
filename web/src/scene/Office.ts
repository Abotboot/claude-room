import { Container, Graphics, Text } from 'pixi.js';
import { LAYOUT, type Rect } from './layout';
import { C } from './palette';

const T = LAYOUT.tile;
const px = (r: Rect) => ({ x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T });

type MonitorMode = 'off' | 'idle' | 'code';

/** The static room plus a few living details (monitors, LEDs, window light). */
export class Office extends Container {
  readonly floor = new Container();
  readonly furniture = new Container();
  private readonly monitors: Graphics[] = [];
  private readonly modes: MonitorMode[] = [];
  private readonly leds = new Graphics();
  private elapsed = 0;

  constructor() {
    super();
    this.addChild(this.floor, this.furniture);
    this.drawFloorAndWalls();
    this.drawWallProps();
    this.drawBoss();
    this.drawDesks();
    this.drawProps();
    this.furniture.addChild(this.leds);
  }

  setMonitor(deskIndex: number, mode: MonitorMode): void {
    this.modes[deskIndex] = mode;
  }

  update(dtMs: number): void {
    this.elapsed += dtMs;
    this.monitors.forEach((g, i) => this.drawScreen(g, i, this.modes[i] ?? 'off'));
    this.drawLeds();
  }

  private drawFloorAndWalls(): void {
    const g = new Graphics();
    const { cols, rows, wallRows } = LAYOUT;
    for (let y = wallRows; y < rows; y++) {
      g.rect(0, y * T, cols * T, T).fill(y % 2 ? C.floorA : C.floorB);
      for (let x = (y % 2) * 2; x < cols; x += 4) g.rect(x * T, y * T, 1, T).fill(C.floorLine);
    }
    g.rect(0, 0, cols * T, wallRows * T).fill(C.wall);
    g.rect(0, wallRows * T - 10, cols * T, 4).fill(C.wallShade);
    g.rect(0, wallRows * T - 6, cols * T, 6).fill(C.baseboard);
    // Rug in front of the boss desk where the queue forms.
    g.roundRect(11 * T + 8, 4 * T + 8, 6 * T - 16, 3 * T - 12, 10).fill({
      color: C.rug,
      alpha: 0.28,
    });
    // Door on the left wall.
    const d = LAYOUT.door;
    g.rect(0, (d.y - 1) * T + 4, 8, 2 * T - 4).fill(C.door);
    g.rect(0, (d.y - 1) * T + 4, 3, 2 * T - 4).fill(C.baseboard);
    this.floor.addChild(g);
  }

  private drawWallProps(): void {
    const g = new Graphics();
    const w = px(LAYOUT.props.window);
    g.rect(w.x, w.y + 6, w.w, w.h - 14).fill(C.frame);
    g.rect(w.x + 4, w.y + 10, w.w - 8, w.h - 22).fill(C.sky);
    g.rect(w.x + 4, w.y + 30, w.w - 8, w.h - 42).fill(C.skyLow);
    const city = [10, 18, 12, 24, 14, 20, 9, 16, 22, 11];
    city.forEach((hgt, i) => {
      const bw = (w.w - 8) / city.length;
      g.rect(w.x + 4 + i * bw, w.y + w.h - 12 - hgt, bw - 1, hgt).fill(C.city);
    });
    g.rect(w.x + w.w / 2 - 1, w.y + 10, 2, w.h - 22).fill(C.frame);

    const b = px(LAYOUT.props.whiteboard);
    g.rect(b.x, b.y + 8, b.w, b.h - 18).fill(0x9aa0a6);
    g.rect(b.x + 3, b.y + 11, b.w - 6, b.h - 24).fill(C.board);
    [0, 1, 2].forEach((i) => g.rect(b.x + 10 + i * 36, b.y + 18, 26, 3).fill(C.ink[i] as number));
    g.rect(b.x + 10, b.y + 28, 70, 2).fill(C.ink[0]);
    g.rect(b.x + 10, b.y + 36, 50, 2).fill(C.ink[1]);
    this.floor.addChild(g);
  }

  private drawBoss(): void {
    const g = new Graphics();
    const d = px(LAYOUT.boss.desk);
    const chair = LAYOUT.boss.chair;
    g.roundRect(chair.x * T + 4, chair.y * T + 2, T * 2 - 8, T - 2, 6).fill(C.chair);
    g.rect(d.x, d.y, d.w, d.h - 6).fill(C.bossDesk);
    g.rect(d.x, d.y + d.h - 8, d.w, 10).fill(C.bossFront);
    g.roundRect(d.x + d.w / 2 - 26, d.y + d.h - 7, 52, 11, 2).fill(C.accent);
    g.rect(d.x + 12, d.y + 6, 18, 12).fill(C.monitorFrame);
    g.rect(d.x + d.w - 28, d.y + 8, 14, 10).fill(0xf8f8f2);
    g.circle(d.x + d.w - 46, d.y + 14, 5).fill(C.leaf);
    const plate = new Text({
      text: 'BOSS (you)',
      resolution: 4,
      style: {
        fontFamily: 'Menlo, Consolas, monospace',
        fontSize: 7,
        fill: 0xfffaf2,
        fontWeight: '700',
      },
    });
    plate.anchor.set(0.5, 0);
    plate.position.set(d.x + d.w / 2, d.y + d.h - 6);
    this.furniture.addChild(g, plate);
  }

  private drawDesks(): void {
    LAYOUT.desks.forEach((desk, i) => {
      const g = new Graphics();
      const d = px(desk.desk);
      g.rect(d.x + 2, d.y + 4, d.w - 4, d.h - 8).fill(C.deskTop);
      g.rect(d.x + 2, d.y + d.h - 6, d.w - 4, 6).fill(C.deskFront);
      g.rect(d.x + d.w / 2 - 3, d.y + 2, 6, 6).fill(C.monitorFrame);
      g.roundRect(d.x + d.w / 2 - 16, d.y - 18, 32, 22, 2).fill(C.monitorFrame);
      g.rect(d.x + 10, d.y + 14, 20, 5).fill(0xdddddd);
      g.circle(d.x + d.w - 10, d.y + 14, 3).fill(i % 2 ? C.leaf : C.accent);
      g.zIndex = d.y + d.h;
      const screen = new Graphics();
      screen.position.set(d.x + d.w / 2 - 14, d.y - 16);
      this.monitors[i] = screen;
      this.furniture.addChild(g, screen);
      screen.zIndex = d.y + d.h + 1;
    });
  }

  private drawProps(): void {
    const p = LAYOUT.props;
    const g = new Graphics();
    const s = px(p.bookshelf);
    g.rect(s.x, s.y - 26, s.w, s.h + 22).fill(C.shelf);
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 12; i++)
        g.rect(s.x + 4 + i * 7.5, s.y - 22 + row * 14, 6, 11).fill(
          C.books[(i + row) % C.books.length] as number,
        );

    const r = px(p.rack);
    g.rect(r.x, r.y, r.w, r.h).fill(C.rack);
    for (let i = 0; i < 6; i++) g.rect(r.x + 4, r.y + 8 + i * 14, r.w - 8, 10).fill(0x2a2e37);

    const c = px(p.coffee);
    g.rect(c.x + 4, c.y - 8, c.w - 8, c.h + 4).fill(C.coffee);
    g.circle(c.x + c.w / 2, c.y + 2, 3).fill(C.coffeeLight);

    const so = px(p.sofa);
    g.roundRect(so.x, so.y, so.w, so.h, 8).fill(C.sofaDark);
    g.roundRect(so.x + 4, so.y - 6, so.w - 8, so.h - 6, 6).fill(C.sofa);

    for (const plant of [p.plantA, p.plantB]) {
      const pl = px(plant);
      g.rect(pl.x + 9, pl.y + 16, 14, 14).fill(C.pot);
      g.circle(pl.x + 16, pl.y + 10, 10).fill(C.leaf);
      g.circle(pl.x + 12, pl.y + 6, 6).fill(C.leafLight);
    }
    this.furniture.addChild(g);
  }

  private drawScreen(g: Graphics, deskIndex: number, mode: MonitorMode): void {
    g.clear()
      .rect(0, 0, 28, 18)
      .fill(mode === 'off' ? C.screenOff : C.screenOn);
    if (mode === 'off') return;
    if (mode === 'idle') {
      g.circle(14, 9, 3).fill({
        color: C.code[1],
        alpha: 0.5 + 0.5 * Math.sin(this.elapsed / 400),
      });
      return;
    }
    // Scrolling "code": line lengths come from a seeded pattern so each desk looks different.
    const scroll = Math.floor(this.elapsed / 180) + deskIndex * 7;
    for (let line = 0; line < 5; line++) {
      const n = (scroll + line) * 2654435761;
      const indent = (n >>> 3) % 3;
      const len = 6 + ((n >>> 7) % 14);
      g.rect(2 + indent * 3, 2 + line * 3.2, Math.min(len, 24 - indent * 3), 2).fill(
        C.code[(n >>> 11) % C.code.length] as number,
      );
    }
    g.rect(2 + ((scroll * 3) % 20), 2 + 4 * 3.2, 2, 2).fill(0xffffff);
  }

  private drawLeds(): void {
    const r = px(LAYOUT.props.rack);
    this.leds.clear();
    for (let i = 0; i < 6; i++) {
      const on = Math.sin(this.elapsed / (150 + i * 37) + i) > 0;
      this.leds.rect(r.x + 7, r.y + 11 + i * 14, 3, 3).fill(on ? C.led : C.ledOff);
      this.leds.rect(r.x + 13, r.y + 11 + i * 14, 3, 3).fill(on ? C.ledOff : C.led);
    }
  }
}
