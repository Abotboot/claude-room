import { morningPaper, type MorningEdition } from '../../../src/shared/morning-paper';
import { lastWeek, newspaper, WEEK_MS, type Paper, type Week } from '../../../src/shared/newspaper';
import { fetchLevel } from '../net/level';
import { loadHistory } from '../replay/history';
import { VISITOR_RULES, visitorPresent } from '../scene/visitor-schedule';

const READ_KEY = 'claude-room.paper-read';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** The printed paper: masthead, dateline, headline and stories (text only). */
function paperBody(p: Paper): HTMLElement[] {
  const list = el('ul', 'paper-stories');
  for (const s of p.stories) list.append(el('li', '', s));
  return [
    el('div', 'paper-masthead', p.title),
    el('div', 'paper-dateline', p.dateline),
    el('h2', 'paper-headline', p.headline),
    list,
  ];
}

/** Hours the office cat spent napping that week (the same clock-based visitor schedule). */
function catNapHours(week: Week): number {
  const slot = VISITOR_RULES.cat.slotMs;
  let n = 0;
  for (let t = Math.ceil(week.from / slot) * slot; t < week.to; t += slot)
    if (visitorPresent('cat', t, 'evening')) n++;
  return Math.round((n * slot) / 3_600_000);
}

const readEdition = (): string | null => {
  try {
    return localStorage.getItem(READ_KEY);
  } catch {
    return null;
  }
};

/** "The Claude Room Times": last week's story, opened from the paper on the boss desk. */
export class NewspaperDialog {
  private root: HTMLElement | null = null;

  constructor(
    private readonly onRead: () => void,
    /** Privacy mode right now: the paper prints no project names. */
    private readonly hideNames: () => boolean = () => false,
  ) {}

  /** True while the dialog is on screen (it owns the Esc key then). */
  get isOpen(): boolean {
    return this.root !== null;
  }

  /** Whether this week's edition is still unread. */
  unread(now = Date.now()): boolean {
    return readEdition() !== lastWeek(now).edition;
  }

  /** Opens last week's edition, or an older one (`weeksBack`, from the bookshelf). */
  async open(weeksBack = 0): Promise<void> {
    const week = lastWeek(Date.now() - weeksBack * WEEK_MS);
    const read = await this.print('The Claude Room Times', async () => {
      const [events, level] = await Promise.all([loadHistory(week.from, week.to), fetchLevel()]);
      return newspaper(events, week, catNapHours(week), {
        hideNames: this.hideNames(),
        levelUps: level?.levelUps ?? [],
      });
    });
    if (!read || weeksBack > 0) return;
    try {
      localStorage.setItem(READ_KEY, week.edition);
    } catch {
      // Not remembered: the dot just stays.
    }
    this.onRead();
  }

  /** Opens the morning paper: the last working day, from the event history. */
  async openMorning(edition: MorningEdition, onRead: () => void): Promise<void> {
    const read = await this.print('The Morning Paper', async () =>
      morningPaper(await loadHistory(edition.from, edition.to), edition, this.hideNames()),
    );
    if (read) onRead();
  }

  /** Shows the dialog, then the paper once printed; true when it printed and is still open. */
  private async print(label: string, load: () => Promise<Paper>): Promise<boolean> {
    this.close();
    const root = el('div', 'stats-backdrop');
    const sheet = el('article', 'stats paper');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', label);
    const close = el('button', 'stats-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close the newspaper');
    close.addEventListener('click', () => this.close());
    sheet.append(close, el('p', 'stats-note', 'Printing…'));
    root.append(sheet);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });
    document.addEventListener('keydown', this.onKey);
    document.body.append(root);
    this.root = root;
    close.focus();
    let body: HTMLElement[];
    let ok = false;
    try {
      body = paperBody(await load());
      ok = true;
    } catch (err) {
      body = [el('p', 'stats-note', (err as Error).message || 'Could not print the paper')];
    }
    if (this.root !== root) return false;
    sheet.replaceChildren(close, ...body);
    return ok;
  }

  close(): void {
    if (!this.root) return;
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.root = null;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.close();
  };
}
