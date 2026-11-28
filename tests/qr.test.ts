import { describe, expect, it } from 'vitest';
import {
  encodeQr,
  formatBits,
  pickVersion,
  rsDivisor,
  rsRemainder,
  versionBits,
} from '../src/cli/qr';
import { renderQr } from '../src/cli/qr-render';

const bitsToString = (bits: number, len: number) => bits.toString(2).padStart(len, '0');

describe('qr encoder', () => {
  it('computes Reed-Solomon error correction (HELLO WORLD 1-M reference)', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(rsRemainder(data, rsDivisor(10))).toEqual([
      196, 35, 39, 119, 235, 215, 231, 226, 93, 23,
    ]);
  });

  it('builds the standard format and version information words', () => {
    expect(bitsToString(formatBits('L', 0), 15)).toBe('111011111000100');
    expect(bitsToString(formatBits('M', 0), 15)).toBe('101010000010010');
    expect(bitsToString(formatBits('M', 5), 15)).toBe('100000011001110');
    expect(bitsToString(versionBits(7), 18)).toBe('000111110010010100');
  });

  it('picks the smallest version that holds the bytes at level M', () => {
    expect(pickVersion(14)).toBe(1);
    expect(pickVersion(15)).toBe(2);
    expect(pickVersion(62)).toBe(4);
    expect(pickVersion(63)).toBe(5);
    expect(pickVersion(213)).toBe(10);
    expect(() => pickVersion(214)).toThrow(/too long/);
  });

  it('draws finder, timing and dark-module patterns', () => {
    const m = encodeQr('http://192.168.1.20:4777/lan?token=abcdefghijklmnopqrstuv');
    const size = m.length;
    expect(size).toBe(33); // version 4
    expect(m.every((row) => row.length === size)).toBe(true);
    const finder = (x0: number, y0: number) => {
      for (let y = 0; y < 7; y++)
        for (let x = 0; x < 7; x++) {
          const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
          expect(m[y0 + y]?.[x0 + x]).toBe(d !== 2);
        }
    };
    finder(0, 0);
    finder(size - 7, 0);
    finder(0, size - 7);
    for (let i = 8; i < size - 8; i++) {
      expect(m[6]?.[i]).toBe(i % 2 === 0);
      expect(m[i]?.[6]).toBe(i % 2 === 0);
    }
    expect(m[size - 8]?.[8]).toBe(true);
  });

  it('writes the same format word in both copies', () => {
    const m = encodeQr('hello phone');
    const size = m.length;
    const bit = (x: number, y: number) => (m[y]?.[x] ? 1 : 0);
    const first: number[] = [];
    for (let i = 0; i <= 5; i++) first.push(bit(8, i));
    first.push(bit(8, 7), bit(8, 8), bit(7, 8));
    for (let i = 9; i < 15; i++) first.push(bit(14 - i, 8));
    const second: number[] = [];
    for (let i = 0; i < 8; i++) second.push(bit(size - 1 - i, 8));
    for (let i = 8; i < 15; i++) second.push(bit(8, size - 15 + i));
    expect(second).toEqual(first);
    const word = first.reduce((acc, b, i) => acc | (b << i), 0);
    const masks = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => formatBits('M', k));
    expect(masks).toContain(word);
  });

  it('adds version information from version 7 up', () => {
    const m = encodeQr('x'.repeat(110));
    expect(m.length).toBe(45);
    const size = m.length;
    let bits = 0;
    for (let i = 0; i < 18; i++) {
      const x = size - 11 + (i % 3);
      const y = Math.floor(i / 3);
      if (m[y]?.[x]) bits |= 1 << i;
      expect(m[x]?.[y]).toBe(m[y]?.[x]);
    }
    expect(bits).toBe(versionBits(7));
  });

  it('is deterministic', () => {
    expect(encodeQr('same')).toEqual(encodeQr('same'));
  });
});

describe('qr rendering', () => {
  it('packs two module rows per line with a quiet zone', () => {
    const lines = renderQr(
      [
        [true, false],
        [false, true],
      ],
      { quiet: 1, ansi: false },
    );
    // 2 modules + 2 quiet = 4 rows -> 2 lines of 4 columns.
    expect(lines).toEqual([' ▄  ', '  ▀ ']);
  });

  it('wraps lines in dark-on-light colors for terminals', () => {
    const [line] = renderQr([[true]], { quiet: 0, ansi: true });
    expect(line).toBe('\x1b[30;107m▀\x1b[0m');
  });
});
