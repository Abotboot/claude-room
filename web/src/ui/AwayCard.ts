import type { AwayLine, AwayTarget } from '../../../src/shared/away-lines';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export interface AwayView {
  /** "Since 14:05" */
  readonly since: string;
  /** Empty: `empty` is shown instead (only when opened by hand). */
  readonly lines: readonly AwayLine[];
  readonly empty?: string;
}

/**
 * The "While you were away" card over the office: one line per thing that happened, each a
 * button when it opens something. Not modal: the office stays usable under it. Esc or × closes.
 */
export class AwayCard {
  private root: HTMLElement | null = null;

  constructor(
    private readonly host: HTMLElement,
    /** Whether a line can open its target right now (an agent who left may have no conversation). */
    private readonly canOpen: (t: AwayTarget) => boolean,
    private readonly onOpen: (t: AwayTarget) => void,
  ) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  /** Shows the card, or redraws it in place when it is open already. */
  show(view: AwayView, focus = false): void {
    const card = el('section', 'away-card');
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'While you were away');
    card.dataset.testid = 'away-card';
    const close = el('button', 'away-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss what happened while you were away');
    close.addEventListener('click', () => this.close());
    const head = el('header', 'away-head');
    head.append(el('h2', 'away-title', 'While you were away'), el('p', 'away-since', view.since));
    const list = el('ul', 'away-lines');
    for (const line of view.lines) list.append(this.row(line));
    if (view.lines.length === 0)
      list.append(el('li', 'away-empty', view.empty ?? 'Nothing happened.'));
    card.append(close, head, list);
    if (this.root) this.root.replaceWith(card);
    else {
      document.addEventListener('keydown', this.onKey);
      this.host.append(card);
    }
    this.root = card;
    if (focus) close.focus();
  }

  close(): void {
    if (!this.root) return;
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.root = null;
  }

  private row(line: AwayLine): HTMLLIElement {
    const li = el('li', `away-line away-${line.tone}`);
    const target = line.target;
    if (!target || !this.canOpen(target)) {
      li.textContent = line.text;
      return li;
    }
    const b = el('button', 'away-open', line.text);
    b.type = 'button';
    b.addEventListener('click', () => {
      this.onOpen(target);
      this.close();
    });
    li.append(b);
    return li;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !this.root) return;
    // Only when the card has focus or nothing does: Esc elsewhere belongs to what has it.
    const at = document.activeElement;
    if (at && at !== document.body && !this.root.contains(at)) return;
    this.close();
  };
}
