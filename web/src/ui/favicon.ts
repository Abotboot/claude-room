import { badgeDot } from './notify';

const SIZE = 32;
const SOURCE = './favicon-32.png';
const ACCENT = '#D97757';
const INK = '#2A1D1A';

/** Draws a small dot on the favicon while someone waits; restores the plain icon otherwise. */
export class FaviconBadge {
  private readonly links: HTMLLinkElement[];
  private readonly originals: ReadonlyMap<HTMLLinkElement, string>;
  private badged: string | null = null;
  private loading: Promise<string | null> | null = null;
  private on = false;

  constructor() {
    this.links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')];
    this.originals = new Map(this.links.map((l) => [l, l.getAttribute('href') ?? '']));
  }

  set(waiting: boolean): void {
    if (waiting === this.on) return;
    this.on = waiting;
    if (!waiting) {
      this.links.forEach((l) => l.setAttribute('href', this.originals.get(l) ?? ''));
      return;
    }
    void this.render().then((href) => {
      if (!href || !this.on) return;
      this.links.forEach((l) => {
        l.setAttribute('href', href);
        l.removeAttribute('type');
      });
    });
  }

  private render(): Promise<string | null> {
    if (this.badged) return Promise.resolve(this.badged);
    this.loading ??= new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(this.draw(img));
      img.onerror = () => resolve(this.draw(null));
      img.src = SOURCE;
    }).then((href) => (this.badged = href));
    return this.loading;
  }

  private draw(img: HTMLImageElement | null): string | null {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    if (img) ctx.drawImage(img, 0, 0, SIZE, SIZE);
    const d = badgeDot(SIZE);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(d.cx, d.cy, d.r + d.border, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(d.cx, d.cy, d.r, 0, Math.PI * 2);
    ctx.fill();
    try {
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }
}
