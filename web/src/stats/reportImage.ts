/** Draws the office report card as a 1200×630 PNG (the usual social card size). */
import { pixelText } from '../scene/glyphs';
import type { ReportCard } from './report';

const W = 1200;
const H = 630;
const INK = '#2a1d1a';
const BG = '#1c1715';
const CREAM = '#fbf3e2';
const MUTED = '#7a5a44';
const ACCENT = '#d97757';
const PIXEL = "'Pixelify Sans', monospace";
const MONO = "'JetBrains Mono', monospace";

/** A cream box with the chunky pixel shadow used across the app. */
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(x + 6, y + 6, w, h);
  ctx.fillStyle = INK;
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = CREAM;
  ctx.fillRect(x, y, w, h);
}

function loadLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = './logo-192.png';
  });
}

function drawTiles(ctx: CanvasRenderingContext2D, card: ReportCard): void {
  const cols = 3;
  const tw = 340;
  const th = 120;
  const gap = 24;
  const x0 = (W - (cols * tw + (cols - 1) * gap)) / 2;
  card.tiles.forEach((t, i) => {
    const x = x0 + (i % cols) * (tw + gap);
    const y = 150 + Math.floor(i / cols) * (th + gap);
    box(ctx, x, y, tw, th);
    ctx.fillStyle = INK;
    ctx.font = `48px ${PIXEL}`;
    ctx.fillText(pixelText(t.value), x + 22, y + 66);
    ctx.fillStyle = MUTED;
    ctx.font = `18px ${MONO}`;
    ctx.fillText(t.label, x + 22, y + 98);
  });
}

function drawBars(ctx: CanvasRenderingContext2D, bars: readonly number[]): void {
  const x0 = 64;
  const base = 560;
  const maxH = 44;
  const bw = 12;
  const step = 16;
  ctx.fillStyle = 'rgba(251,243,226,0.12)';
  ctx.fillRect(x0 - 4, base + 2, bars.length * step + 4, 2);
  bars.forEach((v, h) => {
    const bh = Math.max(v > 0 ? 4 : 2, Math.round(v * maxH));
    ctx.fillStyle = v > 0 ? ACCENT : 'rgba(251,243,226,0.18)';
    ctx.fillRect(x0 + h * step, base - bh, bw, bh);
  });
  ctx.fillStyle = '#a8977f';
  ctx.font = `14px ${MONO}`;
  ctx.fillText('activity by hour', x0, base + 26);
}

/** Renders the card; resolves to a PNG blob. Fonts must already be loaded by the page. */
export async function reportImage(card: ReportCard): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the report');
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  const logo = await loadLogo();
  if (logo) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(logo, 64, 40, 72, 72);
  }
  ctx.fillStyle = CREAM;
  ctx.font = `44px ${PIXEL}`;
  ctx.fillText(pixelText(card.title), logo ? 156 : 64, 82);
  ctx.fillStyle = '#a8977f';
  ctx.font = `18px ${MONO}`;
  ctx.fillText(card.date, logo ? 158 : 64, 110);
  drawTiles(ctx, card);
  ctx.fillStyle = CREAM;
  ctx.font = `20px ${MONO}`;
  ctx.fillText(card.busiest, 64, 470);
  drawBars(ctx, card.bars);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#a8977f';
  ctx.font = `18px ${PIXEL}`;
  ctx.fillText('Claude Room', W - 64, 586);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not save the image'))),
      'image/png',
    ),
  );
}
