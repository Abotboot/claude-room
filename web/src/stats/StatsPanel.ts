import {
  dayStats,
  formatWait,
  heatLevel,
  HOURS,
  startOfDay,
  type DayStats,
} from '../../../src/shared/day-stats';
import { formatUsd, PRICE_NOTE } from '../../../src/shared/pricing';
import { focusStep, monitorKey } from '../monitor/view';
import { loadHistory } from '../replay/history';
import { chunkFailureText, loadChunk } from '../net/lazy';
import { download } from './download';
import { ACHIEVEMENTS, type Progress } from '../../../src/shared/achievements';
import { reportCard, reportFileName } from './report';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const DATE = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

function tile(value: string, label: string, title?: string): HTMLElement {
  const t = el('div', 'stat-tile');
  t.append(el('div', 'stat-value', value), el('div', 'stat-label', label));
  if (title) t.title = title;
  return t;
}

function testsTile(s: DayStats): HTMLElement {
  const t = el('div', 'stat-tile');
  const v = el('div', 'stat-value');
  v.append(
    el('span', 'stat-ok', String(s.tests.pass)),
    ' / ',
    el('span', 'stat-bad', String(s.tests.fail)),
  );
  t.append(v, el('div', 'stat-label', 'tests pass / fail'));
  return t;
}

function heatmap(hourly: readonly number[]): HTMLElement {
  const max = Math.max(0, ...hourly);
  const wrap = el('div', 'stat-heat');
  const grid = el('div', 'heat-grid');
  grid.setAttribute('role', 'img');
  const busiest = hourly.indexOf(max);
  grid.setAttribute(
    'aria-label',
    max > 0 ? `Tool calls per hour, busiest at ${busiest}:00 with ${max}` : 'No tool calls yet',
  );
  for (let h = 0; h < HOURS; h++) {
    const n = hourly[h] ?? 0;
    const cell = el('i', `heat-cell l${heatLevel(n, max)}`);
    cell.title = `${String(h).padStart(2, '0')}:00 · ${n} tool call${n === 1 ? '' : 's'}`;
    grid.append(cell);
  }
  const axis = el('div', 'heat-axis');
  axis.setAttribute('aria-hidden', 'true');
  axis.append(
    ...[0, 6, 12, 18, 23].map((h) => {
      const tick = el('span', '', String(h));
      tick.style.left = `${(((h + 0.5) / HOURS) * 100).toFixed(2)}%`;
      return tick;
    }),
  );
  wrap.append(el('h3', 'stat-sub', 'ACTIVITY BY HOUR'), grid, axis);
  return wrap;
}

function body(s: DayStats, cost: number | null): HTMLElement[] {
  const tiles = el('div', 'stat-tiles');
  tiles.append(
    tile(String(s.filesChanged), 'files changed', 'Distinct files edited or written'),
    testsTile(s),
    tile(String(s.commits), s.pushes ? `commits · ${s.pushes} pushed` : 'commits'),
    tile(cost === null ? '–' : formatUsd(cost), 'est. cost', PRICE_NOTE),
    tile(String(s.boss.visits), 'boss visits'),
    tile(formatWait(s.boss.avgWaitMs), 'avg wait', `Longest: ${formatWait(s.boss.longestWaitMs)}`),
  );
  const busy = el('p', 'stat-busiest');
  if (s.busiest) {
    busy.append('Busiest: ', el('b', '', s.busiest.name), ` · ${s.busiest.tools} tool calls`);
  } else busy.textContent = 'No one has used a tool yet today.';
  const { runs, helpers } = s.workflows;
  const flows =
    runs > 0 ? [el('p', 'stat-busiest', `Helper runs: ${runs} · ${helpers} helpers in all`)] : [];
  return [tiles, busy, ...flows, heatmap(s.hourly)];
}

/** Badges: earned ones bright, the rest dim with a progress bar and what they unlock. */
function badges(p: Progress): HTMLElement[] {
  const grid = el('ul', 'badges');
  for (const a of ACHIEVEMENTS) {
    const got = p.earned.includes(a.id);
    const li = el('li', got ? 'badge earned' : 'badge');
    li.append(el('b', 'badge-title', a.title), el('span', 'badge-hint', a.hint));
    if (!got) {
      const bar = el('span', 'badge-bar');
      const fill = el('span', 'badge-fill');
      fill.style.width = `${Math.round(a.progress(p) * 100)}%`;
      bar.append(fill);
      li.append(bar);
    }
    if (a.unlock)
      li.append(el('span', 'badge-unlock', `${got ? 'Unlocked' : 'Unlocks'}: ${a.unlock.label}`));
    grid.append(li);
  }
  const earned = ACHIEVEMENTS.filter((a) => p.earned.includes(a.id)).length;
  return [el('h3', 'stats-sub', `Achievements · ${earned} of ${ACHIEVEMENTS.length}`), grid];
}

/** "Today" stats wall: a dialog built from today's stored events. Text via textContent only. */
export class StatsPanel {
  private root: HTMLElement | null = null;
  private returnFocus: Element | null = null;
  private seq = 0;

  constructor(
    private readonly button: HTMLElement,
    private readonly costToday: () => number | null,
    private readonly achievements: () => Progress,
    private readonly isPrivate: () => boolean = () => false,
    /** Shows a short message to the person (a toast). */
    private readonly notify: (text: string) => void = () => {},
    /** Opens "This week", where the page has one (not on phones or in the demo). */
    private readonly openWeek: (() => void) | null = null,
  ) {
    button.addEventListener('click', () => (this.root ? this.close() : void this.open()));
  }

  /** True while the dialog is on screen (it owns the Esc key then). */
  get isOpen(): boolean {
    return this.root !== null;
  }

  async open(): Promise<void> {
    this.close();
    this.returnFocus = document.activeElement;
    const root = el('div', 'stats-backdrop');
    const dialog = el('div', 'stats');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'stats-title');
    const head = el('div', 'stats-head');
    const title = el('h2', 'stats-title', 'TODAY');
    title.id = 'stats-title';
    const label = el('div', '');
    label.append(title, el('div', 'stats-date', DATE.format(new Date())));
    const close = el('button', 'stats-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close stats');
    close.addEventListener('click', () => this.close());
    head.append(label, close);
    const content = el('div', 'stats-body');
    content.append(el('p', 'stats-note', 'Counting today…'));
    dialog.append(head, content);
    root.append(dialog);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });
    document.addEventListener('keydown', this.onKey);
    document.body.append(root);
    this.root = root;
    this.button.setAttribute('aria-pressed', 'true');
    close.focus();
    await this.fill(content);
  }

  close(): void {
    if (!this.root) return;
    this.seq++;
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.root = null;
    this.button.setAttribute('aria-pressed', 'false');
    if (this.returnFocus instanceof HTMLElement) this.returnFocus.focus();
    this.returnFocus = null;
  }

  private async fill(content: HTMLElement): Promise<void> {
    const seq = ++this.seq;
    const now = Date.now();
    try {
      const events = await loadHistory(startOfDay(now), now);
      if (seq !== this.seq) return;
      const stats = dayStats(events);
      const cost = this.costToday();
      content.replaceChildren(
        ...body(stats, cost),
        this.saveButton(stats, cost),
        ...this.weekButton(),
        ...badges(this.achievements()),
      );
    } catch (err) {
      if (seq !== this.seq) return;
      content.replaceChildren(
        el('p', 'stats-note', (err as Error).message || 'Could not load stats'),
      );
    }
  }

  /** "This week": closes today's wall and opens the week next to the one before. */
  private weekButton(): HTMLElement[] {
    const open = this.openWeek;
    if (!open) return [];
    const b = el('button', 'stats-save stats-week', 'This week');
    b.type = 'button';
    b.title = 'The last 7 days next to the 7 before';
    b.addEventListener('click', () => {
      this.close();
      open();
    });
    return [b];
  }

  /** "Save as image": the day as a shareable office report card (PNG). */
  private saveButton(stats: DayStats, cost: number | null): HTMLElement {
    const b = el('button', 'stats-save', 'Save as image');
    b.type = 'button';
    b.title = 'Download today as an office report card (PNG)';
    b.addEventListener('click', () => {
      const day = new Date();
      b.disabled = true;
      // The image painter loads on the first save.
      loadChunk(() => import('./reportImage'))
        .then((m) => m.reportImage(reportCard(stats, cost, day, this.isPrivate())))
        .then((blob) => download(blob, reportFileName(day)))
        .catch((err: unknown) => {
          const text = chunkFailureText(err, 'save the image', 'Could not save the image');
          b.title = text;
          this.notify(text);
        })
        .finally(() => (b.disabled = false));
    });
    return b;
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
