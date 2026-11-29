/**
 * The little Markdown Claude writes, shown as formatted text: paragraphs, headings, bold,
 * italics, inline code, code blocks, lists, quotes and tables. Built from text nodes only:
 * agent output never becomes HTML, and links show their text without being clickable.
 */

export type Inline =
  | { readonly t: 'text'; readonly text: string }
  | { readonly t: 'code'; readonly text: string }
  | { readonly t: 'bold'; readonly text: string }
  | { readonly t: 'italic'; readonly text: string };

export type Block =
  | { readonly kind: 'p'; readonly inline: readonly Inline[] }
  | { readonly kind: 'heading'; readonly level: number; readonly inline: readonly Inline[] }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'list'; readonly ordered: boolean; readonly items: readonly Inline[][] }
  | { readonly kind: 'quote'; readonly inline: readonly Inline[] }
  /** The first row is the header; the |---| line under it is dropped. */
  | { readonly kind: 'table'; readonly rows: readonly (readonly Inline[][])[] };

const INLINE =
  /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\s][^*\n]*)\*|(?<![\w])_([^_\s][^_\n]*)_(?![\w])|\[([^\]\n]+)\]\([^)\s]+\)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ t: 'text', text: text.slice(last, at) });
    const [, code, bold1, bold2, it1, it2, link] = m;
    if (code !== undefined) out.push({ t: 'code', text: code });
    else if (bold1 !== undefined || bold2 !== undefined)
      out.push({ t: 'bold', text: bold1 ?? bold2 ?? '' });
    else if (it1 !== undefined || it2 !== undefined)
      out.push({ t: 'italic', text: it1 ?? it2 ?? '' });
    else out.push({ t: 'text', text: link ?? '' });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ t: 'text', text: text.slice(last) });
  return out;
}

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const TABLE = /^\s*\|.*\|\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
/** The |---|:--:| line between a table's header and body. */
const SEPARATOR = /^\s*\|(\s*:?-+:?\s*\|)+\s*$/;

/** A table row's cells, without the outer pipes. Escaped pipes (\|) stay in their cell. */
const cells = (row: string): string[] =>
  row
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'));

/** Splits a message into blocks. Never throws; unknown syntax stays as text. */
export function parseMarkdown(text: string): Block[] {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  let i = 0;
  const take = (test: (l: string) => boolean): string[] => {
    const got: string[] = [];
    while (i < lines.length && test(lines[i] ?? '')) got.push(lines[i++] ?? '');
    return got;
  };
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.trim() || RULE.test(line)) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      i++;
      const body = take((l) => !l.trimStart().startsWith(fence[1] ?? '```'));
      i++; // the closing fence (or the end of a message cut short)
      blocks.push({ kind: 'code', text: body.join('\n') });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      i++;
      const level = heading[1]?.length ?? 1;
      blocks.push({ kind: 'heading', level, inline: parseInline(heading[2] ?? '') });
      continue;
    }
    if (TABLE.test(line)) {
      const rows = take((l) => TABLE.test(l))
        .filter((l) => !SEPARATOR.test(l))
        .map((l) => cells(l).map(parseInline));
      blocks.push({ kind: 'table', rows });
      continue;
    }
    if (BULLET.test(line) || NUMBERED.test(line)) {
      const ordered = !BULLET.test(line);
      const re = ordered ? NUMBERED : BULLET;
      const items = take((l) => re.test(l)).map((l) => parseInline(re.exec(l)?.[1] ?? ''));
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }
    if (QUOTE.test(line)) {
      const body = take((l) => QUOTE.test(l)).map((l) => QUOTE.exec(l)?.[1] ?? '');
      blocks.push({ kind: 'quote', inline: parseInline(body.join('\n')) });
      continue;
    }
    const para = take(
      (l) =>
        !!l.trim() &&
        !FENCE.test(l) &&
        !HEADING.test(l) &&
        !TABLE.test(l) &&
        !BULLET.test(l) &&
        !NUMBERED.test(l) &&
        !QUOTE.test(l),
    );
    blocks.push({ kind: 'p', inline: parseInline(para.join('\n')) });
  }
  return blocks;
}

const node = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

function inlineNodes(parts: readonly Inline[]): Node[] {
  return parts.map((p) => {
    if (p.t === 'code') return node('code', 'md-icode', p.text);
    if (p.t === 'bold') return node('strong', '', p.text);
    if (p.t === 'italic') return node('em', '', p.text);
    return document.createTextNode(p.text);
  });
}

function blockNode(b: Block): HTMLElement {
  switch (b.kind) {
    case 'heading': {
      const h = node('p', `md-h md-h${Math.min(b.level, 3)}`);
      h.append(...inlineNodes(b.inline));
      return h;
    }
    case 'code':
      return node('pre', 'md-code', b.text);
    case 'table': {
      const table = node('table', 'md-table');
      b.rows.forEach((row, i) => {
        const tr = node('tr', '');
        for (const cell of row) {
          const td = node(i === 0 ? 'th' : 'td', '');
          td.append(...inlineNodes(cell));
          tr.append(td);
        }
        table.append(tr);
      });
      // Wide tables scroll sideways inside the message.
      const wrap = node('div', 'md-table-wrap');
      wrap.append(table);
      return wrap;
    }
    case 'list': {
      const list = node(b.ordered ? 'ol' : 'ul', 'md-list');
      for (const item of b.items) {
        const li = node('li', '');
        li.append(...inlineNodes(item));
        list.append(li);
      }
      return list;
    }
    case 'quote': {
      const q = node('blockquote', 'md-quote');
      q.append(...inlineNodes(b.inline));
      return q;
    }
    default: {
      const p = node('p', 'md-p');
      p.append(...inlineNodes(b.inline));
      return p;
    }
  }
}

/** The message as formatted elements, ready to append. */
export const renderMarkdown = (text: string): HTMLElement[] => parseMarkdown(text).map(blockNode);
