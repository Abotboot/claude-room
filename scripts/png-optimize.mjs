// Shrinks PNGs losslessly, in place: every pixel stays exactly the same.
//
//   node scripts/png-optimize.mjs docs/screenshots docs/logo-512.png
//
// For 8-bit RGB / RGBA, non-interlaced PNGs (what Playwright saves): drops an alpha channel
// that is fully opaque, stores images of up to 256 colours as a palette, picks the best row filter per row, re-compresses at the highest zlib
// level and keeps only the image chunks. A file is only rewritten when the result is smaller
// and decodes to the same pixels. Other PNG kinds are left alone.
import { Buffer } from 'node:buffer';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { constants, deflateSync, inflateSync } from 'node:zlib';

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const say = (line) => process.stdout.write(`${line}\n`);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunks(buf) {
  const out = [];
  for (let at = 8; at < buf.length;) {
    const len = buf.readUInt32BE(at);
    out.push({
      type: buf.toString('latin1', at + 4, at + 8),
      data: buf.subarray(at + 8, at + 8 + len),
    });
    at += 12 + len;
  }
  return out;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

function predict(type, raw, prev, i, bpp) {
  const a = i >= bpp ? raw[i - bpp] : 0;
  const b = prev ? prev[i] : 0;
  const c = prev && i >= bpp ? prev[i - bpp] : 0;
  if (type === 1) return a;
  if (type === 2) return b;
  if (type === 3) return (a + b) >> 1;
  if (type === 4) return paeth(a, b, c);
  return 0;
}

/** Raw pixel rows (no filter bytes) from the inflated IDAT data. */
function unfilter(data, width, height, bpp) {
  const stride = width * bpp;
  const rows = [];
  let prev = null;
  for (let y = 0; y < height; y++) {
    const type = data[y * (stride + 1)];
    const src = data.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) row[i] = (src[i] + predict(type, row, prev, i, bpp)) & 0xff;
    rows.push(row);
    prev = row;
  }
  return rows;
}

/** Each row with the filter whose output has the smallest sum of absolute values. */
function filterRows(rows, bpp) {
  const out = [];
  rows.forEach((row, y) => {
    const prev = y > 0 ? rows[y - 1] : null;
    let best = null;
    let bestScore = Infinity;
    for (let type = 0; type <= 4; type++) {
      const line = Buffer.alloc(row.length + 1);
      line[0] = type;
      let score = 0;
      for (let i = 0; i < row.length; i++) {
        const v = (row[i] - predict(type, row, prev, i, bpp)) & 0xff;
        line[i + 1] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) [best, bestScore] = [line, score];
    }
    out.push(best);
  });
  return Buffer.concat(out);
}

const dropAlpha = (rows) =>
  rows.every((r) => r.every((v, i) => i % 4 !== 3 || v === 255))
    ? rows.map((r) => Buffer.from(r.filter((_, i) => i % 4 !== 3)))
    : null;

function decode(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) return null;
  const list = chunks(buf);
  const ihdr = list[0]?.type === 'IHDR' ? list[0].data : null;
  if (!ihdr) return null;
  const [width, height] = [ihdr.readUInt32BE(0), ihdr.readUInt32BE(4)];
  const [depth, color, interlace] = [ihdr[8], ihdr[9], ihdr[12]];
  if (depth !== 8 || interlace !== 0 || ![2, 3, 6].includes(color)) return null;
  const bpp = color === 6 ? 4 : color === 2 ? 3 : 1;
  const idat = Buffer.concat(list.filter((c) => c.type === 'IDAT').map((c) => c.data));
  const rows = unfilter(inflateSync(idat), width, height, bpp);
  const plte = list.find((c) => c.type === 'PLTE')?.data ?? null;
  const trns = list.find((c) => c.type === 'tRNS')?.data ?? null;
  return { width, height, color, bpp, rows, plte, trns };
}

/** Palette PNGs usually pack best unfiltered; true-colour ones with per-row filters. */
function compressed(rows, bpp) {
  const plain = Buffer.concat(rows.map((r) => Buffer.concat([Buffer.from([0]), r])));
  const inputs = bpp === 1 ? [plain, filterRows(rows, bpp)] : [filterRows(rows, bpp)];
  const tries = inputs.flatMap((data) =>
    [constants.Z_DEFAULT_STRATEGY, constants.Z_FILTERED].map((strategy) =>
      deflateSync(data, { level: 9, memLevel: 9, strategy }),
    ),
  );
  return tries.reduce((a, b) => (b.length < a.length ? b : a));
}

function encode({ width, height, color, bpp, rows, plte, trns }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = color;
  const extra = [...(plte ? [chunk('PLTE', plte)] : []), ...(trns ? [chunk('tRNS', trns)] : [])];
  const idat = chunk('IDAT', compressed(rows, bpp));
  return Buffer.concat([SIG, chunk('IHDR', ihdr), ...extra, idat, chunk('IEND', Buffer.alloc(0))]);
}

/** Up to 256 colours: the same pixels as palette indexes, else null. */
function toIndexed(img) {
  const index = new Map();
  const rows = [];
  for (const row of img.rows) {
    const out = Buffer.alloc(row.length / img.bpp);
    for (let x = 0; x < out.length; x++) {
      const key = row.subarray(x * img.bpp, (x + 1) * img.bpp).toString('latin1');
      if (!index.has(key)) {
        if (index.size === 256) return null;
        index.set(key, index.size);
      }
      out[x] = index.get(key);
    }
    rows.push(out);
  }
  const colours = [...index.keys()].map((k) => Buffer.from(k, 'latin1'));
  const plte = Buffer.concat(colours.map((c) => c.subarray(0, 3)));
  const alpha = img.bpp === 4 ? Buffer.from(colours.map((c) => c[3])) : null;
  const trns = alpha && alpha.some((a) => a !== 255) ? alpha : null;
  return { ...img, color: 3, bpp: 1, rows, plte, trns };
}

/** Rows as RGBA, whatever the colour type, so two encodings can be compared pixel by pixel. */
function rgba(img) {
  return img.rows.map((row) => {
    const out = Buffer.alloc((row.length / img.bpp) * 4);
    for (let x = 0; x < out.length / 4; x++) {
      const i = img.color === 3 ? row[x] : x;
      const src =
        img.color === 3
          ? img.plte.subarray(i * 3, i * 3 + 3)
          : row.subarray(x * img.bpp, x * img.bpp + 3);
      src.copy(out, x * 4);
      const a =
        img.color === 6 ? row[x * 4 + 3] : img.color === 3 && img.trns ? (img.trns[i] ?? 255) : 255;
      out[x * 4 + 3] = a;
    }
    return out;
  });
}

function samePixels(a, b) {
  const [ra, rb] = [rgba(a), rgba(b)];
  return ra.length === rb.length && ra.every((r, y) => r.equals(rb[y]));
}

export function optimize(buf) {
  const img = decode(buf);
  if (!img || img.color === 3) return null;
  const rgb = img.color === 6 ? dropAlpha(img.rows) : null;
  const flat = rgb ? { ...img, color: 2, bpp: 3, rows: rgb } : img;
  const out = [toIndexed(flat), flat]
    .filter(Boolean)
    .map((next) => encode(next))
    .reduce((a, b) => (b.length < a.length ? b : a));
  const check = decode(out);
  if (!check || !samePixels(check, img) || out.length >= buf.length) return null;
  return out;
}

function files(path) {
  if (!statSync(path).isDirectory()) return path.endsWith('.png') ? [path] : [];
  return readdirSync(path).flatMap((name) => files(join(path, name)));
}

function main(paths) {
  let before = 0;
  let after = 0;
  for (const file of paths.flatMap(files)) {
    const buf = readFileSync(file);
    const out = optimize(buf);
    before += buf.length;
    after += out ? out.length : buf.length;
    if (out) writeFileSync(file, out);
    say(`  ${file}: ${buf.length} → ${out ? out.length : `${buf.length} (kept)`}`);
  }
  say(`Total: ${before} → ${after} bytes`);
}

main(process.argv.slice(2).length ? process.argv.slice(2) : ['docs/screenshots']);
