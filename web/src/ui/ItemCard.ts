import { safeGithubUrl } from '../../../src/shared/github';
import { focusKeys, type FocusKeys } from './focus-keys';
import { barParts } from '../scene/workflow-spot';
import type { CardChoice, CardProgress, CardSection, ItemCardModel } from './item-card';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export interface ItemCardHandlers {
  /** A row or button with an action was clicked. */
  readonly onAction: (action: string) => void;
  /** A picker changed (posters on/off, a plant). */
  readonly onChoice: (id: string, value: string) => void;
  readonly onClose: () => void;
  /** Draws the card's picture (the view out of the window); null when it cannot. */
  readonly picture: (kind: 'window') => HTMLElement | null;
}

function button(text: string, cls: string, onClick: () => void, key: string): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.dataset.focus = key;
  b.addEventListener('click', onClick);
  return b;
}

/** A github.com link in a new tab that learns nothing about this page. */
function link(text: string, href: string, key: string): HTMLAnchorElement {
  const a = el('a', 'item-link', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.dataset.focus = key;
  return a;
}

/** A bar in three colours (done, failed, running), with the numbers for screen readers. */
function progressBar(p: CardProgress): HTMLElement {
  const bar = el('div', 'item-progress');
  const finished = p.done + p.failed;
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(p.total));
  bar.setAttribute('aria-valuenow', String(finished));
  bar.setAttribute('aria-valuetext', `${finished} of ${p.total} finished`);
  for (const part of barParts(p, 100)) {
    const fill = el('span', `item-progress-${part.kind}`);
    fill.style.left = `${part.x}%`;
    fill.style.width = `${part.w}%`;
    bar.append(fill);
  }
  return bar;
}

/**
 * One card for every office item: a title, a few short lists, pickers and buttons. Text only
 * (textContent), so nothing an agent wrote can ever become markup. Esc or × closes it.
 */
export class ItemCard {
  private readonly box: HTMLElement;
  private shownKey = '';
  private returnFocus: Element | null = null;
  /** Takes the card's page-wide Esc listener away again (destroy). */
  private readonly listening = new AbortController();

  constructor(
    host: HTMLElement,
    private readonly handlers: ItemCardHandlers,
    /** True while something on top (the monitor) owns the Esc key. */
    private readonly escBlocked: () => boolean = () => false,
  ) {
    this.box = el('aside', 'item-view');
    this.box.setAttribute('role', 'dialog');
    this.box.hidden = true;
    host.append(this.box);
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.open && !this.escBlocked()) this.handlers.onClose();
      },
      { signal: this.listening.signal },
    );
  }

  /** Closes the card and takes it out for good: nothing of it stays on the page. */
  destroy(): void {
    this.hide();
    this.listening.abort();
    this.box.remove();
  }

  get open(): boolean {
    return !this.box.hidden;
  }

  show(model: ItemCardModel): void {
    const key = JSON.stringify(model);
    if (this.open && key === this.shownKey) return;
    const wasOpen = this.open;
    if (!wasOpen) this.returnFocus = document.activeElement;
    // Live numbers (waiting 12s) rebuild the card often: focus stays on the same control.
    const focused = wasOpen ? this.focusedKey() : null;
    this.shownKey = key;
    this.box.hidden = false;
    this.box.setAttribute('aria-label', model.title);
    this.box.classList.toggle('item-board', model.look === 'board');
    const keys = focusKeys();
    const close = button('×', 'desk-close', () => this.handlers.onClose(), keys('close'));
    close.setAttribute('aria-label', `Close ${model.title}`);
    const head = el('header', 'desk-head');
    head.append(el('h2', 'desk-title', model.title), close);
    const parts: HTMLElement[] = [head];
    const picture = model.picture ? this.handlers.picture(model.picture) : null;
    if (picture) parts.push(picture);
    if (model.lead) parts.push(el('p', 'desk-doing', model.lead));
    parts.push(...model.sections.flatMap((s) => this.section(s, keys)));
    if (model.choices.length > 0) parts.push(this.choices(model.choices, keys));
    if (model.buttons.length > 0) {
      const row = el('div', 'desk-actions');
      for (const b of model.buttons) {
        const onClick = () => this.handlers.onAction(b.action);
        row.append(button(b.label, 'desk-full', onClick, keys(`button:${b.action}`)));
      }
      parts.push(row);
    }
    this.box.replaceChildren(...parts);
    if (!wasOpen) close.focus();
    else if (focused !== null) this.refocus(focused);
  }

  /** The focus name of the card's control that has focus, or null when focus is elsewhere. */
  private focusedKey(): string | null {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !this.box.contains(active)) return null;
    return active.dataset.focus ?? null;
  }

  private refocus(key: string): void {
    const all = Array.from(this.box.querySelectorAll<HTMLElement>('[data-focus]'));
    // The same control, or the close button when it is gone (an approval was answered).
    const target = all.find((e) => e.dataset.focus === key) ?? all[0];
    target?.focus();
  }

  hide(): void {
    if (!this.open) return;
    this.shownKey = '';
    this.box.hidden = true;
    this.box.replaceChildren();
    const back = this.returnFocus;
    this.returnFocus = null;
    if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
  }

  private section(s: CardSection, keys: FocusKeys): HTMLElement[] {
    const heading = el('h3', 'desk-sub', s.heading);
    const bar = s.progress ? [progressBar(s.progress)] : [];
    if (s.rows.length === 0)
      return s.empty ? [heading, ...bar, el('p', 'item-empty', s.empty)] : [];
    const list = el('ul', s.code ? 'item-rows item-code' : 'item-rows');
    for (const r of s.rows) {
      const li = el('li', 'item-row');
      const action = r.action;
      const href = r.href ? safeGithubUrl(r.href) : null;
      const main = href
        ? link(r.text, href, keys(`link:${href}`))
        : action
          ? button(r.text, 'item-link', () => this.handlers.onAction(action), keys(`row:${action}`))
          : el('span', 'item-text', r.text);
      li.append(main);
      if (r.note) li.append(el('span', 'item-note', r.note));
      list.append(li);
    }
    return [heading, ...bar, list];
  }

  private choices(choices: readonly CardChoice[], keys: FocusKeys): HTMLElement {
    const wrap = el('div', 'item-choices');
    for (const c of choices) {
      const select = el('select', 'item-select');
      select.id = `item-choice-${c.id.replace(/[^a-z0-9-]/gi, '-')}`;
      select.dataset.focus = keys(`choice:${c.id}`);
      for (const o of c.options) {
        const opt = el('option', '', o.label);
        opt.value = o.value;
        opt.disabled = o.disabled === true;
        select.append(opt);
      }
      select.value = c.value;
      select.addEventListener('change', () => this.handlers.onChoice(c.id, select.value));
      const label = el('label', 'item-choice', c.label);
      label.htmlFor = select.id;
      label.append(select);
      wrap.append(label);
    }
    return wrap;
  }
}
