import type { QrMatrix } from './qr';

export interface RenderOptions {
  /** Light border in modules (the spec asks for 4). */
  readonly quiet?: number;
  /** Force dark-on-light colors so the code scans on dark terminals too. */
  readonly ansi?: boolean;
}

const ON = '\x1b[30;107m';
const OFF = '\x1b[0m';

/** Two module rows per text line using half blocks; returns the lines. */
export function renderQr(matrix: QrMatrix, opts: RenderOptions = {}): string[] {
  const quiet = opts.quiet ?? 4;
  const size = matrix.length + quiet * 2;
  const dark = (x: number, y: number) => matrix[y - quiet]?.[x - quiet] === true;
  const lines: string[] = [];
  for (let y = 0; y < size; y += 2) {
    let line = '';
    for (let x = 0; x < size; x++) {
      const top = dark(x, y);
      const bottom = y + 1 < size && dark(x, y + 1);
      line += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' ';
    }
    lines.push(opts.ansi ? `${ON}${line}${OFF}` : line);
  }
  return lines;
}
