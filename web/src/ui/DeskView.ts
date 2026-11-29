import type { Todo } from '../../../src/shared/todos';
import type { DeskCard } from './desk-card';

import { copyButton } from './copy';
import { safeGithubUrl } from '../../../src/shared/github';
import { rebuildKeepingFocus } from './keep-focus';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const COLUMN: Record<Todo['status'], string> = {
  pending: 'To do',
  in_progress: 'Doing',
  completed: 'Done',
};

/** The agent's pull request (GitHub in the office): a github.com link in a new tab. */
function prLine(pr: DeskCard['pr']): HTMLElement[] {
  const href = pr ? safeGithubUrl(pr.url) : null;
  if (!pr || !href) return [];
  const p = el('p', 'desk-pr');
  const a = el('a', 'item-link', pr.text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.dataset.focus = 'pr';
  p.append(a);
  return [p];
}

/**
 * The card beside a zoomed-in desk: who works there, the screen, their todos as sticky notes
 * and their latest actions. Text via textContent only.
 */
export class DeskView {
  private readonly box: HTMLElement;
  /** What is on screen now: an unchanged card is not rebuilt, so its buttons stay clickable. */
  private shownKey = '';
  /** Where keyboard focus was when the desk opened: it goes back there on zoom out. */
  private returnFocus: Element | null = null;

  constructor(
    host: HTMLElement,
    private readonly onClose: () => void,
    private readonly onMonitor: (agentId: string) => void,
    /** Opens an agent's conversation; null where that is not allowed. */
    private readonly onTalk: () => ((agentId: string) => void) | null = () => null,
  ) {
    this.box = el('aside', 'desk-view');
    this.box.setAttribute('role', 'dialog');
    this.box.setAttribute('aria-label', 'Desk');
    this.box.hidden = true;
    host.append(this.box);
  }

  get open(): boolean {
    return !this.box.hidden;
  }

  show(card: DeskCard): void {
    const key = `${this.onTalk() !== null}|${JSON.stringify(card)}`;
    if (this.open && key === this.shownKey) return;
    this.shownKey = key;
    const wasOpen = this.open;
    if (!wasOpen) this.returnFocus = document.activeElement;
    this.box.hidden = false;
    const close = el('button', 'desk-close', '×');
    close.type = 'button';
    close.dataset.focus = 'close';
    close.setAttribute('aria-label', 'Zoom out');
    close.addEventListener('click', () => this.onClose());
    const head = el('header', 'desk-head');
    const titles = el('div', '');
    titles.append(el('h2', 'desk-title', `${card.title} · ${card.who}`));
    if (card.meta) titles.append(el('div', 'desk-meta', card.meta));
    if (card.personality) titles.append(el('div', 'desk-meta', card.personality));
    head.append(titles, close);

    const doing = el('p', 'desk-doing', card.doing);
    const stuck = card.stuck ? el('p', 'desk-stuck', card.stuck) : null;
    const thought = card.thought ? el('p', 'desk-thought', `“${card.thought}”`) : null;
    const screen = el('div', 'desk-screen');
    screen.append(el('div', 'desk-screen-title', card.screen.title));
    const pre = el('pre', 'desk-code');
    for (const line of card.screen.lines.slice(0, 14))
      pre.append(el('div', `ln ln-${line.op}`, line.text));
    screen.append(pre);
    const parts: HTMLElement[] = [
      head,
      doing,
      ...(thought ? [thought] : []),
      ...(stuck ? [stuck] : []),
      ...prLine(card.pr),
      screen,
    ];
    if (card.agentId) {
      const id = card.agentId;
      const full = el('button', 'desk-full', 'Open the monitor');
      full.type = 'button';
      full.dataset.focus = 'monitor';
      full.addEventListener('click', () => this.onMonitor(id));
      const row = el('div', 'desk-actions');
      row.append(full);
      const talk = this.onTalk();
      if (talk) {
        const b = el('button', 'desk-full', 'Conversation');
        (b as HTMLButtonElement).type = 'button';
        b.dataset.focus = 'talk';
        b.addEventListener('click', () => talk(id));
        row.append(b);
      }
      if (card.resume) {
        const copy = copyButton('Copy resume command', card.resume, 'desk-full');
        copy.dataset.focus = 'copy';
        row.append(copy);
      }
      parts.push(row);
    }
    if (card.todos.length > 0) {
      parts.push(el('h3', 'desk-sub', 'Sticky notes'));
      const notes = el('ul', 'desk-notes');
      for (const t of card.todos.slice(0, 8)) {
        const li = el('li', `desk-note desk-note-${t.status}`);
        li.append(el('span', 'desk-note-col', COLUMN[t.status]), el('span', '', t.text));
        notes.append(li);
      }
      parts.push(notes);
    }
    if (card.recent.length > 0) {
      parts.push(el('h3', 'desk-sub', 'Latest'));
      const list = el('ol', 'desk-recent');
      for (const r of card.recent) {
        const li = el('li', '');
        li.append(el('span', 'time', TIME.format(r.at)), el('span', '', r.text));
        list.append(li);
      }
      parts.push(list);
    }
    // Live updates rebuild the card: a focused button keeps focus.
    rebuildKeepingFocus(this.box, () => this.box.replaceChildren(...parts));
    if (!wasOpen) close.focus();
  }

  hide(): void {
    const hadFocus = this.box.contains(document.activeElement);
    this.shownKey = '';
    this.box.hidden = true;
    this.box.replaceChildren();
    const back = this.returnFocus;
    this.returnFocus = null;
    if (hadFocus && back instanceof HTMLElement && back.isConnected) back.focus();
  }
}
