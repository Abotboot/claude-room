export type TokenKind = 'kw' | 'str' | 'num' | 'com' | 'plain';

export interface Token {
  readonly kind: TokenKind;
  readonly text: string;
}

/** A small keyword set shared by the languages agents write most (TS/JS, Python, Go, Rust, shell). */
const KEYWORDS = new Set(
  (
    'const let var function return if else for while do switch case break continue new class ' +
    'extends implements interface type enum import export from default async await try catch ' +
    'finally throw typeof instanceof in of this super null undefined true false void yield ' +
    'def elif lambda pass raise with as None True False self and or not is ' +
    'func package struct go defer chan map range fn pub mut impl use mod match loop ' +
    'public private protected static readonly echo then fi done'
  ).split(' '),
);

/**
 * One regex pass: comment to end of line, quoted string, number, identifier.
 * Anything between matches is plain text.
 */
const TOKEN =
  /(\/\/.*$|#.*$|--\s.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;

const push = (out: Token[], kind: TokenKind, text: string): void => {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.kind === kind && kind === 'plain')
    out[out.length - 1] = { kind, text: last.text + text };
  else out.push({ kind, text });
};

/** Light, dependency-free syntax coloring for one line of code. Joining token texts gives the line back. */
export function tokenizeLine(line: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    const index = m.index ?? 0;
    push(out, 'plain', line.slice(at, index));
    const [text, com, str, num, word] = m;
    if (com) push(out, 'com', com);
    else if (str) push(out, 'str', str);
    else if (num) push(out, 'num', num);
    else if (word) push(out, KEYWORDS.has(word) ? 'kw' : 'plain', word);
    at = index + text.length;
  }
  push(out, 'plain', line.slice(at));
  return out;
}
