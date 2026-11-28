export type DiffOp = 'same' | 'del' | 'add';

export interface DiffLine {
  readonly op: DiffOp;
  readonly text: string;
}

/** Above this many lines per side we skip the LCS table (it grows as n*m). */
export const MAX_DIFF_LINES = 400;

const split = (text: string): string[] =>
  text === '' ? [] : text.replace(/\r\n?/g, '\n').split('\n');

const tag =
  (op: DiffOp) =>
  (text: string): DiffLine => ({ op, text });

/** Longest-common-subsequence lengths, from the end: table[i][j] = LCS of a[i..] and b[j..]. */
function lcsTable(a: readonly string[], b: readonly string[]): number[][] {
  const rows = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    const row = rows[i] as number[];
    const below = rows[i + 1] as number[];
    for (let j = b.length - 1; j >= 0; j--) {
      row[j] =
        a[i] === b[j]
          ? (below[j + 1] as number) + 1
          : Math.max(below[j] as number, row[j + 1] as number);
    }
  }
  return rows;
}

/** Line diff of two snippets: removed lines before added ones, unchanged lines kept in place. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = split(before);
  const b = split(after);
  if (a.length > MAX_DIFF_LINES || b.length > MAX_DIFF_LINES)
    return [...a.map(tag('del')), ...b.map(tag('add'))];
  const t = lcsTable(a, b);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ op: 'same', text: a[i] as string });
      i++;
      j++;
    } else if ((t[i + 1]?.[j] ?? 0) >= (t[i]?.[j + 1] ?? 0)) {
      out.push({ op: 'del', text: a[i++] as string });
    } else {
      out.push({ op: 'add', text: b[j++] as string });
    }
  }
  return [...out, ...a.slice(i).map(tag('del')), ...b.slice(j).map(tag('add'))];
}
