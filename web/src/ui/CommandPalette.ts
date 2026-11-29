import { moveActive, rankCommands } from './palette-filter';
import type { PaletteAction, PaletteCommand } from './palette-commands';

const LIST_ID = 'palette-list';
/** Arrow and page keys: how far they move the highlight (it wraps at both ends). */
const STEPS: Readonly<Record<string, number>> = {
  ArrowDown: 1,
  ArrowUp: -1,
  PageDown: 5,
  PageUp: -5,
};
const optionId = (i: number) => `palette-opt-${i}`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** What the status line under the list reads out after each keystroke. */
const statusText = (count: number, query: string): string =>
  count === 0
    ? `Nothing matches "${query.trim()}"`
    : `${count} ${count === 1 ? 'command' : 'commands'}`;

/**
 * Ctrl+K / Cmd+K: a search box over everything the page can do. A combobox with a listbox,
 * so screen readers hear the highlighted command; ↑ ↓ choose, Enter runs, Esc closes and
 * focus goes back where it was. Text only (no HTML is ever parsed).
 */
export class CommandPalette {
  private root: HTMLElement | null = null;
  private input: HTMLInputElement | null = null;
  private list: HTMLElement | null = null;
  private status: HTMLElement | null = null;
  private all: readonly PaletteCommand[] = [];
  private shown: readonly PaletteCommand[] = [];
  private active = -1;
  private returnFocus: Element | null = null;

  constructor(
    private readonly commands: () => readonly PaletteCommand[],
    private readonly run: (action: PaletteAction) => void,
  ) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(): void {
    if (this.root) return this.input?.focus();
    this.returnFocus = document.activeElement;
    this.all = this.commands();
    const root = this.build();
    document.body.append(root);
    this.root = root;
    this.filter();
    this.input?.focus();
  }

  close(): void {
    if (!this.root) return;
    this.root.remove();
    this.root = this.input = this.list = this.status = null;
    const back = this.returnFocus;
    this.returnFocus = null;
    if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
  }

  private build(): HTMLElement {
    const root = el('div', 'palette-backdrop');
    const dialog = el('div', 'palette');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'palette-title');
    const title = el('h2', 'palette-title', 'Command palette');
    title.id = 'palette-title';
    const input = el('input', 'palette-input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = 'Type an agent, an item or a command';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', LIST_ID);
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-labelledby', 'palette-title');
    input.addEventListener('input', () => this.filter());
    const list = el('ul', 'palette-list');
    list.id = LIST_ID;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Commands');
    // Clicks choose without taking focus from the search box.
    list.addEventListener('mousedown', (e) => e.preventDefault());
    const status = el('p', 'palette-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const foot = el('p', 'palette-foot', '↑ ↓ to choose · Enter to run · Esc to close');
    dialog.append(title, input, list, status, foot);
    root.append(dialog);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });
    dialog.addEventListener('keydown', (e) => this.onKey(e));
    Object.assign(this, { input, list, status });
    return root;
  }

  private filter(): void {
    const query = this.input?.value ?? '';
    this.shown = rankCommands(this.all, query);
    this.active = this.shown.length > 0 ? 0 : -1;
    this.renderList();
    if (this.status) this.status.textContent = statusText(this.shown.length, query);
  }

  private renderList(): void {
    if (!this.list) return;
    const rows = this.shown.map((c, i) => this.option(c, i));
    this.list.replaceChildren(...rows);
    this.highlight();
  }

  private option(c: PaletteCommand, i: number): HTMLElement {
    const li = el('li', 'palette-option');
    li.id = optionId(i);
    li.setAttribute('role', 'option');
    li.dataset.key = c.key;
    const label = el('span', 'palette-label', c.label);
    const note = el('span', 'palette-note', c.hint ? `${c.group} · ${c.hint}` : c.group);
    li.append(label, note);
    li.addEventListener('mousemove', () => {
      if (this.active === i) return;
      this.active = i;
      this.highlight();
    });
    li.addEventListener('click', () => this.choose(i));
    return li;
  }

  private highlight(): void {
    const rows = this.list ? [...this.list.children] : [];
    rows.forEach((r, i) => r.setAttribute('aria-selected', String(i === this.active)));
    const current = rows[this.active];
    if (current) {
      this.input?.setAttribute('aria-activedescendant', current.id);
      current.scrollIntoView({ block: 'nearest' });
    } else this.input?.removeAttribute('aria-activedescendant');
  }

  private choose(i: number): void {
    const c = this.shown[i];
    if (!c) return;
    // Close first: whatever opens next remembers the focus from before the palette.
    this.close();
    this.run(c.action);
  }

  /** Where an arrow or page key moves the highlight; null for keys that are not moves. */
  private moved(key: string): number | null {
    const step = STEPS[key];
    return step === undefined ? null : moveActive(this.active, this.shown.length, step);
  }

  private onKey(e: KeyboardEvent): void {
    // The palette owns the keyboard while open: page shortcuts never see these keys.
    e.stopPropagation();
    const next = this.moved(e.key);
    if (next !== null) {
      e.preventDefault();
      this.active = next;
      this.highlight();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.choose(this.active);
    } else if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      this.close();
    } else if (e.key === 'Tab') {
      // One control: Tab stays in the search box instead of leaving the dialog.
      e.preventDefault();
    }
  }
}
