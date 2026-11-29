import type { ShortcutRow } from './shortcuts';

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

/** The "?" key: a small list of the page's keyboard shortcuts. Esc or × closes it. */
export class ShortcutHelp {
  private root: HTMLElement | null = null;
  private returnFocus: Element | null = null;

  constructor(private readonly rows: readonly ShortcutRow[]) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(): void {
    if (this.root) return;
    this.returnFocus = document.activeElement;
    const root = el('div', 'palette-backdrop');
    const dialog = el('div', 'palette shortcuts');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'shortcuts-title');
    const head = el('div', 'shortcuts-head');
    const title = el('h2', 'palette-title', 'Keyboard shortcuts');
    title.id = 'shortcuts-title';
    const close = el('button', 'shortcuts-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close keyboard shortcuts');
    close.addEventListener('click', () => this.close());
    head.append(title, close);
    const list = el('dl', 'shortcuts-list');
    for (const r of this.rows)
      list.append(el('dt', 'shortcuts-keys', r.keys), el('dd', '', r.what));
    dialog.append(head, list);
    root.append(dialog);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });
    dialog.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || e.key === '?') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'Tab') {
        // The close button is the only control: focus stays on it.
        e.preventDefault();
      }
    });
    document.body.append(root);
    this.root = root;
    close.focus();
  }

  close(): void {
    if (!this.root) return;
    this.root.remove();
    this.root = null;
    const back = this.returnFocus;
    this.returnFocus = null;
    if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
  }
}
