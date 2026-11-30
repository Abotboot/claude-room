import type { Insights } from '../../../src/shared/insights';
import {
  barShare,
  busiestText,
  hoursText,
  insightsNote,
  insightTiles,
  parseInsights,
  type InsightTile,
} from '../../../src/shared/insights-lines';
import { formatUsd, PRICE_NOTE } from '../../../src/shared/pricing';
import { focusStep, monitorKey } from '../monitor/view';

export const INSIGHTS_URL = '/api/insights?days=7';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const LONG = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const HIDDEN = 'Hidden in privacy mode.';

function tileEl(t: InsightTile): HTMLElement {
  const box = el('div', 'stat-tile');
  box.append(el('div', 'stat-value', t.value), el('div', 'stat-label', t.label));
  if (t.change) {
    const good = t.delta === 0 ? '' : t.delta > 0 === t.upIsGood ? ' good' : ' bad';
    box.append(el('div', `week-change${good}`, t.change));
  }
  if (t.label === 'est. cost') box.title = PRICE_NOTE;
  return box;
}

/** Active hours per day: a small pixel bar chart drawn with plain boxes. */
function dayBars(ins: Insights): HTMLElement {
  const max = Math.max(0, ...ins.daily.map((d) => d.hours));
  const chart = el('div', 'week-bars');
  chart.setAttribute('role', 'img');
  chart.setAttribute(
    'aria-label',
    ins.daily
      .map((d) => `${LONG.format(new Date(d.start))}: ${hoursText(d.hours)} active`)
      .join('. '),
  );
  for (const d of ins.daily) {
    const col = el('div', 'week-day');
    col.setAttribute('aria-hidden', 'true');
    const track = el('div', 'week-track');
    const bar = el('i', 'week-bar');
    bar.style.height = `${Math.round(barShare(d.hours, max) * 100)}%`;
    track.title = `${LONG.format(new Date(d.start))} · ${hoursText(d.hours)} active`;
    track.append(bar);
    col.append(track, el('span', 'week-day-name', WEEKDAY.format(new Date(d.start))));
    chart.append(col);
  }
  return chart;
}

function list(
  title: string,
  rows: readonly { name: string; value: string }[],
  empty: string,
  hidden: boolean,
): HTMLElement[] {
  const head = el('h3', 'stat-sub', title);
  if (hidden) return [head, el('p', 'week-empty', HIDDEN)];
  if (rows.length === 0) return [head, el('p', 'week-empty', empty)];
  const ol = el('ol', 'week-list');
  for (const r of rows) {
    const li = el('li', '');
    li.append(el('span', 'week-name', r.name), el('b', 'week-num', r.value));
    ol.append(li);
  }
  return [head, ol];
}

/** Everything below the title, built from the server's numbers. */
export function insightsBody(ins: Insights, privacy: boolean): HTMLElement[] {
  const note = insightsNote(ins);
  const tiles = el('div', 'stat-tiles');
  tiles.append(...insightTiles(ins).map(tileEl));
  const busy = busiestText(ins);
  const costs = ins.costByProject.map((c) => ({ name: c.project, value: formatUsd(c.usd) }));
  const fails = ins.failing.map((f) => ({ name: f.text, value: `${f.count}×` }));
  return [
    ...(note ? [el('p', 'stats-note', note)] : []),
    tiles,
    el('h3', 'stat-sub', 'ACTIVE HOURS PER DAY'),
    dayBars(ins),
    ...(busy ? [el('p', 'stat-busiest', busy)] : []),
    ...list('COST BY PROJECT', costs, 'No cost known yet.', privacy),
    ...list('MOST FAILING COMMANDS', fails, 'No failed commands. Nice.', privacy),
    ...(ins.partial
      ? [el('p', 'week-empty', 'Some very busy days were only partly counted.')]
      : []),
  ];
}

export async function fetchInsights(): Promise<Insights> {
  const res = await fetch(INSIGHTS_URL);
  if (!res.ok) throw new Error(res.status === 503 ? 'History is off' : 'Could not load this week');
  const ins = parseInsights(await res.json());
  if (!ins) throw new Error('Could not load this week');
  return ins;
}

/** "This week": the last 7 days next to the 7 before. Text via textContent only. */
export class InsightsPanel {
  private root: HTMLElement | null = null;
  private returnFocus: Element | null = null;
  private seq = 0;
  /** What is on screen now, so a privacy change can redraw it without asking again. */
  private shown: { readonly ins: Insights; readonly content: HTMLElement } | null = null;

  constructor(private readonly isPrivate: () => boolean = () => false) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  async open(): Promise<void> {
    this.close();
    this.returnFocus = document.activeElement;
    const root = el('div', 'stats-backdrop');
    const dialog = el('div', 'stats week');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'week-title');
    const head = el('div', 'stats-head');
    const title = el('h2', 'stats-title', 'THIS WEEK');
    title.id = 'week-title';
    const date = el('div', 'stats-date', 'The last 7 days, next to the 7 before');
    const label = el('div', '');
    label.append(title, date);
    const close = el('button', 'stats-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close this week');
    close.addEventListener('click', () => this.close());
    head.append(label, close);
    const content = el('div', 'stats-body');
    content.append(el('p', 'stats-note', 'Counting the week…'));
    dialog.append(head, content);
    root.append(dialog);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });
    document.addEventListener('keydown', this.onKey);
    document.body.append(root);
    this.root = root;
    close.focus();
    await this.fill(content, date);
  }

  /** Privacy changed: redraw the open view so names and commands hide (or show) at once. */
  refresh(): void {
    if (!this.root || !this.shown) return;
    this.shown.content.replaceChildren(...insightsBody(this.shown.ins, this.isPrivate()));
  }

  close(): void {
    if (!this.root) return;
    this.seq++;
    this.shown = null;
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.root = null;
    if (this.returnFocus instanceof HTMLElement && this.returnFocus.isConnected)
      this.returnFocus.focus();
    this.returnFocus = null;
  }

  private async fill(content: HTMLElement, date: HTMLElement): Promise<void> {
    const seq = ++this.seq;
    try {
      const ins = await fetchInsights();
      if (seq !== this.seq) return;
      date.textContent = `${SHORT.format(new Date(ins.from))} – ${SHORT.format(new Date(ins.to))}`;
      content.replaceChildren(...insightsBody(ins, this.isPrivate()));
      this.shown = { ins, content };
    } catch (err) {
      if (seq !== this.seq) return;
      const text = err instanceof Error && err.message ? err.message : 'Could not load this week';
      content.replaceChildren(el('p', 'stats-note', text));
    }
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    const key = monitorKey(e.key);
    if (key === 'close') {
      e.preventDefault();
      this.close();
      return;
    }
    if (key !== 'tab' || !this.root) return;
    const items = [...this.root.querySelectorAll<HTMLElement>('button')];
    const next = focusStep(
      items.findIndex((i) => i === document.activeElement),
      items.length,
      e.shiftKey,
    );
    if (next === null) return;
    e.preventDefault();
    items[next]?.focus();
  };
}
