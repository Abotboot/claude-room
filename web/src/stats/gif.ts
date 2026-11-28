/**
 * GIF export for "Record": frames are quantized and written as they arrive, so memory stays
 * at one frame plus the growing file. Pure (no DOM), so it runs in tests too.
 */
import { applyPalette, GIFEncoder, quantize, type GifEncoderInstance } from 'gifenc';

export const GIF_FPS = 8;
/** Small enough to share in chat, big enough to read the speech bubbles. */
export const GIF_MAX_WIDTH = 480;
const GIF_COLORS = 128;

export function gifSize(
  width: number,
  height: number,
  maxWidth: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const scale = Math.min(1, maxWidth / width);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Whether the next frame is due, at GIF_FPS. */
export const gifFrameDue = (lastAt: number | null, now: number): boolean =>
  lastAt === null || now - lastAt >= 1000 / GIF_FPS;

export class GifBuilder {
  private readonly encoder: GifEncoderInstance = GIFEncoder();
  private count = 0;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  get frames(): number {
    return this.count;
  }

  /** Adds one RGBA frame of exactly width × height pixels; other sizes are skipped. */
  add(rgba: Uint8ClampedArray): void {
    if (rgba.length !== this.width * this.height * 4) return;
    const palette = quantize(rgba, GIF_COLORS);
    const index = applyPalette(rgba, palette);
    this.encoder.writeFrame(index, this.width, this.height, {
      palette,
      delay: Math.round(1000 / GIF_FPS),
      repeat: 0,
    });
    this.count += 1;
  }

  finish(): Uint8Array {
    this.encoder.finish();
    return this.encoder.bytes();
  }
}
