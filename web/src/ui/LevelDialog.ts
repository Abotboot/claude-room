import type { LevelView } from '../../../src/shared/levels';
import { ladder, pointsHint, progressLine, statLines } from './level-text';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** A progress bar (role progressbar) filled to `progress` (0..1). */
export function levelBar(progress: number, label: string): HTMLElement {
  const bar = el('span', 'level-bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', String(Math.floor(progress * 100)));
  bar.setAttribute('aria-label', label);
  const fill = el('span', 'level-fill');
  fill.style.width = `${Math.round(progress * 100)}%`;
  bar.append(fill);
  return bar;
}

/** The office level card: where the office is, what counted and what each level brings. */
export class LevelDialog {
  private root: HTMLElement | null = null;
  private back: HTMLElement | null = null;

  constructor(
    private readonly worldName: (id: string) => string,
    private readonly unlockAll: () => boolean,
  ) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(v: LevelView): void {
    this.close();
    this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = el('div', 'stats-backdrop');
    const sheet = el('article', 'stats level-card');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Office level');
    const close = el('button', 'stats-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close the office level');
    close.addEventListener('click', () => this.close());
    const head = el('div', 'stats-head');
    head.append(el('h2', 'stats-title', `Level ${v.level} · ${v.name}`), close);
    sheet.append(head, ...this.body(v));
    root.append(sheet);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });
    document.addEventListener('keydown', this.onKey);
    document.body.append(root);
    this.root = root;
    close.focus();
  }

  private body(v: LevelView): HTMLElement[] {
    const stats = el('ul', 'level-stats');
    for (const line of statLines(v)) stats.append(el('li', '', line));
    const rows = el('ol', 'level-ladder');
    for (const r of ladder(v.level, this.worldName)) {
      const li = el('li', r.reached ? 'reached' : 'locked');
      li.append(el('b', '', r.title), el('span', '', `: ${r.unlocks}${r.reached ? ' ✓' : ''}`));
      rows.append(li);
    }
    const out = [
      levelBar(v.progress, 'Progress to the next level'),
      el('p', 'level-progress', progressLine(v)),
      stats,
      el('p', 'stats-note', pointsHint()),
      rows,
    ];
    out.push(
      el(
        'p',
        'stats-note',
        this.unlockAll()
          ? 'Everything unlocked is on: the whole office shows.'
          : 'Want it all now? Turn on Everything unlocked in Settings, under Look.',
      ),
    );
    return out;
  }

  close(): void {
    if (!this.root) return;
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.root = null;
    this.back?.focus();
    this.back = null;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.close();
  };
}
