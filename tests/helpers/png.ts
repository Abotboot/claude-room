/**
 * A tiny PNG reader for tests (8-bit RGBA or RGB, not interlaced: what the sprite sheets use),
 * so pure drawing code can be checked against the real painted sheets without a DOM.
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

export interface Png {
  readonly w: number;
  readonly h: number;
  readonly rgba: Uint8ClampedArray;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilter(raw: Buffer, w: number, h: number, bpp: number): Uint8Array {
  const stride = w * bpp;
  const out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const type = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x] ?? 0;
      const a = x >= bpp ? (out[y * stride + x - bpp] ?? 0) : 0;
      const b = y > 0 ? (out[(y - 1) * stride + x] ?? 0) : 0;
      const c = x >= bpp && y > 0 ? (out[(y - 1) * stride + x - bpp] ?? 0) : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][type] ?? 0;
      out[y * stride + x] = (v + pred) & 0xff;
    }
  }
  return out;
}

export function readPng(path: string): Png {
  const buf = readFileSync(path);
  let pos = 8;
  let w = 0;
  let h = 0;
  let colourType = 6;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      colourType = body[9] ?? 6;
    } else if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  const bpp = colourType === 2 ? 3 : 4;
  const px = unfilter(inflateSync(Buffer.concat(idat)), w, h, bpp);
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba.set(px.subarray(i * bpp, i * bpp + 3), i * 4);
    rgba[i * 4 + 3] = bpp === 4 ? (px[i * bpp + 3] ?? 255) : 255;
  }
  return { w, h, rgba };
}
