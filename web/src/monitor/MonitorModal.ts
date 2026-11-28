import type { Agent } from '../../../src/shared/state';
import { tokenizeLine } from './highlight';
import { screenLines, type Screen, type ScreenLine } from './screen';
import { typingSchedule, visibleAt, type TypingPlan } from './typing';

const PRIVATE: Screen = {
  title: 'Privacy mode',
  subtitle: 'code is hidden',
  lines: [{ op: 'note', text: 'Privacy mode is on, so code and commands stay hidden.' }],
};
const EMPTY: Screen = {
  title: 'Nothing on screen yet',
  subtitle: 'no code so far',
  lines: [{ op: 'note', text: 'This agent has not edited a file or run a command yet.' }],
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Code lines get light syntax coloring; diff lines keep their red/green and color the tokens too. */
const COLORED = new Set(['code', 'same', 'add', 'del']);

function fillLine(row: HTMLElement, line: ScreenLine): void {
  if (!COLORED.has(line.op)) {
    row.textContent = line.text;
    return;
  }
  row.replaceChildren(
    ...tokenizeLine(line.text).map((t) =>
      t.kind === 'plain' ? document.createTextNode(t.text) : el('span', `tok-${t.kind}`, t.text),
    ),
  );
}

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * "Monitor zoom": a retro-monitor dialog showing an agent's real code, typed out line by line.
 * All event text goes in through textContent / text nodes only.
 */
export class MonitorModal {
  private root: HTMLElement | null = null;
  private frame = 0;
  private returnFocus: Element | null = null;
  private observer: MutationObserver | null = null;

  constructor(private readonly isPrivate: () => boolean) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(agent: Agent): void {
    this.close();
    this.returnFocus = document.activeElement;
    const root = el('div', 'monitor-backdrop');
    const dialog = el('div', 'monitor');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'monitor-title');
    root.append(dialog);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) this.close();
    });
    document.addEventListener('keydown', this.onKey);
    document.body.append(root);
    this.root = root;
    this.render(dialog, agent);
    // Privacy can be switched on while the monitor is open: hide the code right away.
    this.observer = new MutationObserver(() => {
      if (this.isPrivate()) this.render(dialog, agent);
    });
    this.observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  close(): void {
    if (!this.root) return;
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.observer = null;
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.root = null;
    if (this.returnFocus instanceof HTMLElement) this.returnFocus.focus();
    this.returnFocus = null;
  }

  private render(dialog: HTMLElement, agent: Agent): void {
    cancelAnimationFrame(this.frame);
    const screen = this.isPrivate() ? PRIVATE : agent.detail ? screenLines(agent.detail) : EMPTY;
    const head = el('div', 'monitor-head');
    const title = el('h2', 'monitor-title', screen.title);
    title.id = 'monitor-title';
    const who = el('div', 'monitor-who', `${agent.name} · ${screen.subtitle}`);
    const close = el('button', 'monitor-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close monitor');
    close.addEventListener('click', () => this.close());
    const label = el('div', 'monitor-label');
    label.append(title, who);
    head.append(label, close);
    const glass = el('div', 'monitor-screen');
    glass.tabIndex = 0;
    glass.setAttribute('aria-label', 'Code on screen');
    const pre = el('pre', 'monitor-code');
    glass.append(pre);
    const stand = el('div', 'monitor-stand');
    dialog.replaceChildren(head, glass, stand);
    close.focus();
    this.type(pre, screen.lines);
    glass.addEventListener('click', () => this.type(pre, screen.lines, true));
  }

  /** Type lines out over time; `instant` (or reduced motion) shows everything at once. */
  private type(pre: HTMLElement, lines: readonly ScreenLine[], instant = false): void {
    cancelAnimationFrame(this.frame);
    const rows = lines.map((l) => el('div', `ln ln-${l.op}`));
    pre.replaceChildren(...rows);
    const lengths = lines.map((l) => l.text.length);
    const plan: TypingPlan = typingSchedule(lengths);
    const start = performance.now();
    let shown = 0;
    const step = (now: number) => {
      const v = visibleAt(plan, lengths, instant || reducedMotion() ? Infinity : now - start);
      for (; shown < v.line; shown++)
        fillLine(rows[shown] as HTMLElement, lines[shown] as ScreenLine);
      const current = rows[v.line];
      if (!v.done && current)
        current.textContent = (lines[v.line] as ScreenLine).text.slice(0, v.chars) + '▌';
      if (!v.done) this.frame = requestAnimationFrame(step);
    };
    step(start);
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key !== 'Tab' || !this.root) return;
    // Focus trap: cycle between the close button and the scrollable screen.
    const items = [...this.root.querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
}
