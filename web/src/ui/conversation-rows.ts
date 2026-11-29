/**
 * One row of the conversation drawer. Claude's replies are formatted (Markdown, text nodes
 * only); long messages fold behind "Show all"; a failed step shows its first error line; search
 * words are highlighted. Agent output never becomes HTML.
 */
import { MAX_TEXT, type ConvEntry, type ToolStatus } from '../../../src/shared/conversation';
import type { InboxItem, InboxStatus } from '../../../src/shared/inbox';
import { renderMarkdown } from './markdown';

/** Longer than this (characters or lines) folds behind "Show all". */
export const FOLD_CHARS = 1_200;
export const FOLD_LINES = 20;

const STATUS: Record<ToolStatus, string> = { running: '…', ok: '✓', fail: '✗' };
const SENT: Record<InboxStatus, string> = {
  waiting: 'waiting',
  delivered: 'delivered',
  cancelled: 'withdrawn',
};

export const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export const time = (at: number) =>
  at ? new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';

export const isLong = (text: string) =>
  text.length > FOLD_CHARS || text.split('\n').length > FOLD_LINES;

/** Stable across polls, so a row you opened stays open. */
export const rowKey = (kind: string, at: number, text: string) => `${kind}:${at}:${text.length}`;

/** What a search looks at in an entry. */
export function searchText(e: ConvEntry | InboxItem): string {
  if ('kind' in e) return e.kind === 'tool' ? `${e.label} ${e.error ?? ''}` : e.text;
  return e.text;
}

export const matches = (e: ConvEntry | InboxItem, query: string): boolean =>
  !query || searchText(e).toLowerCase().includes(query);

/** Wraps every match of `query` (lower case) in <mark>, inside text nodes only. */
export function highlight(root: HTMLElement, query: string): void {
  if (!query) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  for (const t of texts) {
    const value = t.data;
    const lower = value.toLowerCase();
    if (!lower.includes(query)) continue;
    const parts: Node[] = [];
    let from = 0;
    for (let at = lower.indexOf(query); at >= 0; at = lower.indexOf(query, from)) {
      if (at > from) parts.push(document.createTextNode(value.slice(from, at)));
      parts.push(el('mark', 'conv-mark', value.slice(at, at + query.length)));
      from = at + query.length;
    }
    if (from < value.length) parts.push(document.createTextNode(value.slice(from)));
    t.replaceWith(...parts);
  }
}

export interface RowOptions {
  /** Rows the user opened with "Show all". */
  readonly open: ReadonlySet<string>;
  readonly onToggle: (key: string) => void;
  /** Lower-case search words; while searching nothing is folded. */
  readonly query: string;
}

/** The message body, folded when long, with a "Show all" / "Show less" button. */
function body(
  kind: string,
  at: number,
  text: string,
  opts: RowOptions,
  md: boolean,
): HTMLElement[] {
  const content = el('div', `conv-text${md ? ' conv-md' : ''}`);
  if (md) content.append(...renderMarkdown(text));
  else content.textContent = text;
  const parts: HTMLElement[] = [content];
  // clip() cut it: say where the rest is.
  if (text.length > MAX_TEXT)
    parts.push(el('p', 'conv-cut', 'Cut here. The full text is in the terminal.'));
  if (!isLong(text) || opts.query) return parts;
  const key = rowKey(kind, at, text);
  const open = opts.open.has(key);
  content.classList.toggle('conv-folded', !open);
  const toggle = el('button', 'conv-more', open ? 'Show less' : 'Show all') as HTMLButtonElement;
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', String(open));
  toggle.dataset.focus = `more:${key}`;
  toggle.addEventListener('click', () => opts.onToggle(key));
  return [...parts, toggle];
}

export function entryRow(e: ConvEntry, opts: RowOptions): HTMLElement {
  if (e.kind === 'tool') {
    const row = el('li', `conv-tool conv-${e.status}`);
    const line = el('div', 'conv-tool-line');
    line.append(el('span', 'conv-status', STATUS[e.status]), el('span', '', e.label));
    row.append(line);
    if (e.error) row.append(el('div', 'conv-error', e.error));
    row.title = time(e.at);
    highlight(row, opts.query);
    return row;
  }
  const row = el('li', `conv-msg conv-${e.kind}`);
  row.append(
    el('span', 'conv-who', `${e.kind === 'you' ? 'You' : 'Claude'} · ${time(e.at)}`),
    ...body(e.kind, e.at, e.text, opts, e.kind === 'claude'),
  );
  highlight(row, opts.query);
  return row;
}

/** A message you sent from this page; a waiting one can be withdrawn. */
export function sentRow(
  m: InboxItem,
  opts: RowOptions,
  onCancel: (id: string) => void,
): HTMLElement {
  const row = el('li', `conv-msg conv-sent conv-sent-${m.status}`);
  const who = el('span', 'conv-who', `You, from here · ${time(m.at)} · ${SENT[m.status]}`);
  row.append(who, ...body('sent', m.at, m.text, opts, false));
  if (m.status === 'waiting') {
    const b = el('button', 'conv-withdraw', 'Withdraw') as HTMLButtonElement;
    b.type = 'button';
    b.dataset.focus = `withdraw:${m.id}`;
    b.addEventListener('click', () => onCancel(m.id));
    row.append(b);
  }
  highlight(row, opts.query);
  return row;
}
