/**
 * Tiny dependency-free QR code encoder (byte mode, versions 1-10), used to print the
 * phone link in the terminal. Follows ISO/IEC 18004 and Project Nayuki's reference design.
 * Everything here is pure: the working grid is local to encodeQr and never escapes mutable.
 */

export type Ecl = 'L' | 'M';
export type QrMatrix = ReadonlyArray<ReadonlyArray<boolean>>;

const MAX_VERSION = 10;
const FORMAT_ECL: Record<Ecl, number> = { L: 1, M: 0 };
// Index 0 unused; versions 1..10.
const ECC_PER_BLOCK: Record<Ecl, readonly number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
};
const BLOCKS: Record<Ecl, readonly number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
};

const bit = (x: number, i: number): boolean => ((x >>> i) & 1) !== 0;

function rawDataModules(ver: number): number {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const align = Math.floor(ver / 7) + 2;
    result -= (25 * align - 10) * align - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

const dataCodewords = (ver: number, ecl: Ecl): number =>
  Math.floor(rawDataModules(ver) / 8) - (ECC_PER_BLOCK[ecl][ver] ?? 0) * (BLOCKS[ecl][ver] ?? 0);

const countBits = (ver: number): number => (ver < 10 ? 8 : 16);

/** Smallest version that holds this many bytes. */
export function pickVersion(byteLength: number, ecl: Ecl = 'M'): number {
  for (let v = 1; v <= MAX_VERSION; v++) {
    if (4 + countBits(v) + byteLength * 8 <= dataCodewords(v, ecl) * 8) return v;
  }
  throw new Error('QR text too long');
}

// --- Reed-Solomon over GF(2^8), polynomial 0x11D ---

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

export function rsDivisor(degree: number): number[] {
  const result: number[] = [...Array<number>(degree - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j] ?? 0, root) ^ (result[j + 1] ?? 0);
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

export function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  let result = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ (result[0] ?? 0);
    result = [...result.slice(1), 0].map((r, i) => r ^ gfMul(divisor[i] ?? 0, factor));
  }
  return result;
}

// --- format / version words ---

export function formatBits(ecl: Ecl, mask: number): number {
  const data = (FORMAT_ECL[ecl] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

export function versionBits(ver: number): number {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

// --- codewords ---

function dataBytes(bytes: Uint8Array, ver: number, ecl: Ecl): number[] {
  const bits: number[] = [];
  const push = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, countBits(ver));
  bytes.forEach((b) => push(b, 8));
  const capacity = dataCodewords(ver, ecl) * 8;
  push(0, Math.min(4, capacity - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8)
    out.push(bits.slice(i, i + 8).reduce((acc, b) => (acc << 1) | b, 0));
  return out;
}

function withEcc(data: readonly number[], ver: number, ecl: Ecl): number[] {
  const numBlocks = BLOCKS[ecl][ver] ?? 1;
  const eccLen = ECC_PER_BLOCK[ecl][ver] ?? 0;
  const raw = Math.floor(rawDataModules(ver) / 8);
  const shortBlocks = numBlocks - (raw % numBlocks);
  const shortLen = Math.floor(raw / numBlocks);
  const div = rsDivisor(eccLen);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < shortBlocks ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, div);
    blocks.push([...dat, ...(i < shortBlocks ? [0] : []), ...ecc]);
  }
  const out: number[] = [];
  for (let i = 0; i < (blocks[0]?.length ?? 0); i++)
    blocks.forEach((b, j) => {
      if (i !== shortLen - eccLen || j >= shortBlocks) out.push(b[i] ?? 0);
    });
  return out;
}

// --- module placement ---

interface Grid {
  readonly size: number;
  readonly dark: boolean[][];
  readonly fixed: boolean[][];
}

const newGrid = (size: number): Grid => ({
  size,
  dark: Array.from({ length: size }, () => Array<boolean>(size).fill(false)),
  fixed: Array.from({ length: size }, () => Array<boolean>(size).fill(false)),
});

function setFixed(g: Grid, x: number, y: number, dark: boolean): void {
  const row = g.dark[y];
  const fixedRow = g.fixed[y];
  if (!row || !fixedRow || x < 0 || x >= g.size) return;
  row[x] = dark;
  fixedRow[x] = true;
}

function alignmentPositions(ver: number, size: number): number[] {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < n; pos -= step) result.splice(1, 0, pos);
  return result;
}

function drawFormat(g: Grid, bits: number): void {
  const s = g.size;
  for (let i = 0; i <= 5; i++) setFixed(g, 8, i, bit(bits, i));
  setFixed(g, 8, 7, bit(bits, 6));
  setFixed(g, 8, 8, bit(bits, 7));
  setFixed(g, 7, 8, bit(bits, 8));
  for (let i = 9; i < 15; i++) setFixed(g, 14 - i, 8, bit(bits, i));
  for (let i = 0; i < 8; i++) setFixed(g, s - 1 - i, 8, bit(bits, i));
  for (let i = 8; i < 15; i++) setFixed(g, 8, s - 15 + i, bit(bits, i));
  setFixed(g, 8, s - 8, true);
}

function drawFunctionPatterns(g: Grid, ver: number): void {
  const s = g.size;
  for (let i = 0; i < s; i++) {
    setFixed(g, 6, i, i % 2 === 0);
    setFixed(g, i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [s - 4, 3],
    [3, s - 4],
  ] as const)
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (cy + dy >= 0 && cy + dy < s) setFixed(g, cx + dx, cy + dy, d !== 2 && d !== 4);
      }
  const pos = alignmentPositions(ver, s);
  const last = pos.length - 1;
  pos.forEach((px, i) =>
    pos.forEach((py, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          setFixed(g, px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }),
  );
  drawFormat(g, 0);
  if (ver >= 7) {
    const vb = versionBits(ver);
    for (let i = 0; i < 18; i++) {
      const a = s - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFixed(g, a, b, bit(vb, i));
      setFixed(g, b, a, bit(vb, i));
    }
  }
}

function drawCodewords(g: Grid, codewords: readonly number[]): void {
  const s = g.size;
  let i = 0;
  for (let right = s - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < s; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? s - 1 - vert : vert;
        const row = g.dark[y];
        if (!row || g.fixed[y]?.[x] || i >= codewords.length * 8) continue;
        row[x] = bit(codewords[i >>> 3] ?? 0, 7 - (i & 7));
        i++;
      }
  }
}

const MASKS: ReadonlyArray<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function masked(g: Grid, mask: number): boolean[][] {
  const fn = MASKS[mask] ?? MASKS[0]!;
  return g.dark.map((row, y) => row.map((d, x) => (g.fixed[y]?.[x] ? d : d !== fn(x, y))));
}

/** Standard mask penalty (runs, 2x2 boxes, finder look-alikes, dark balance). */
export function penalty(m: QrMatrix): number {
  const s = m.length;
  const lines = [...m.map((r) => [...r]), ...m.map((_r, x) => m.map((row) => row[x] ?? false))];
  let score = 0;
  const finder = [true, false, true, true, true, false, true];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= line.length; i++) {
      if (i < line.length && line[i] === line[i - 1]) run++;
      else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    for (let i = 0; i + 7 <= line.length; i++) {
      if (!finder.every((f, k) => line[i + k] === f)) continue;
      const before = line.slice(Math.max(0, i - 4), i);
      const after = line.slice(i + 7, i + 11);
      if ((i >= 4 && !before.some(Boolean)) || (after.length === 4 && !after.some(Boolean)))
        score += 40;
    }
  }
  for (let y = 0; y + 1 < s; y++)
    for (let x = 0; x + 1 < s; x++) {
      const c = m[y]?.[x];
      if (m[y]?.[x + 1] === c && m[y + 1]?.[x] === c && m[y + 1]?.[x + 1] === c) score += 3;
    }
  const dark = m.reduce((n, r) => n + r.filter(Boolean).length, 0);
  const total = s * s;
  score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}

/** Encode text (UTF-8, byte mode) as a QR matrix; true = dark module. */
export function encodeQr(text: string, ecl: Ecl = 'M'): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const ver = pickVersion(bytes.length, ecl);
  const g = newGrid(ver * 4 + 17);
  drawFunctionPatterns(g, ver);
  drawCodewords(g, withEcc(dataBytes(bytes, ver, ecl), ver, ecl));
  let best: { score: number; matrix: boolean[][] } | null = null;
  for (let mask = 0; mask < 8; mask++) {
    drawFormat(g, formatBits(ecl, mask));
    const matrix = masked(g, mask);
    const score = penalty(matrix);
    if (!best || score < best.score) best = { score, matrix };
  }
  return best?.matrix ?? [];
}
