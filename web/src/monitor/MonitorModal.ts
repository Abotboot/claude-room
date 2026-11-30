import type { Agent, RoomState } from '../../../src/shared/state';
import { tokenizeLine } from './highlight';
import type { ScreenLine } from './screen';
import { typingSchedule, visibleAt, type TypingPlan } from './typing';
import { focusStep, monitorKey, monitorScreen, stuckLine } from './view';
import { prefersReducedMotion as reducedMotion } from '../ui/motion';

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

/**
 * "Monitor zoom": a retro-monitor dialog showing an agent's real code, typed out line by line.
 * All event text goes in through textContent / text nodes only.
 */
export class MonitorModal {
  private root: HTMLElement | null = null;
  private frame = 0;
  private returnFocus: Element | null = null;
  private shown: { readonly dialog: HTMLElement; readonly agent: Agent } | null = null;
  /** The "why it looks stuck" line; it follows the live state while the monitor is open. */
  private stuckRow: HTMLElement | null = null;

  constructor(
    private readonly isPrivate: () => boolean,
    /** Opens this agent's conversation, or null where that is not allowed (privacy, phone). */
    private readonly talkFor: (agent: Agent) => (() => void) | null = () => null,
  ) {}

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
    this.shown = { dialog, agent };
    this.render(dialog, agent);
  }

  /** Re-render after privacy changes, so switching it on while open hides the code at once. */
  refresh(): void {
    if (this.shown) this.render(this.shown.dialog, this.shown.agent);
  }

  /** The agent changed while open: update the stuck line only (the code keeps typing). */
  follow(state: RoomState): void {
    const agent = this.shown ? state.agents[this.shown.agent.id] : undefined;
    if (!agent || !this.stuckRow) return;
    const line = stuckLine(agent, this.isPrivate());
    this.stuckRow.textContent = line ?? '';
    this.stuckRow.hidden = line === null;
  }

  close(): void {
    if (!this.root) return;
    this.stuckRow = null;
    cancelAnimationFrame(this.frame);
    this.shown = null;
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.root = null;
    if (this.returnFocus instanceof HTMLElement) this.returnFocus.focus();
    this.returnFocus = null;
  }

  private render(dialog: HTMLElement, agent: Agent): void {
    cancelAnimationFrame(this.frame);
    const screen = monitorScreen(agent, this.isPrivate());
    const head = el('div', 'monitor-head');
    const title = el('h2', 'monitor-title', screen.title);
    title.id = 'monitor-title';
    const who = el('div', 'monitor-who', `${agent.name} · ${screen.subtitle}`);
    const close = el('button', 'monitor-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close monitor');
    close.addEventListener('click', () => this.close());
    const line = stuckLine(agent, this.isPrivate());
    const stuck = el('p', 'monitor-stuck', line ?? '');
    stuck.setAttribute('role', 'status');
    stuck.hidden = line === null;
    this.stuckRow = stuck;
    const label = el('div', 'monitor-label');
    label.append(title, who, stuck);
    const actions = el('div', 'monitor-actions');
    const talk = this.talkFor(agent);
    if (talk) {
      const b = el('button', 'monitor-talk', 'Conversation');
      b.type = 'button';
      b.title = 'What you asked and what it answered and ran, live';
      b.addEventListener('click', () => {
        this.close();
        talk();
      });
      actions.append(b);
    }
    actions.append(close);
    head.append(label, actions);
    const glass = el('div', 'monitor-screen');
    glass.tabIndex = 0;
    glass.setAttribute('aria-label', 'Code on screen');
    const pre = el('pre', 'monitor-code');
    pre.setAttribute('role', 'document');
    pre.setAttribute('aria-live', 'off');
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
    const key = monitorKey(e.key);
    if (key === 'close') {
      e.preventDefault();
      this.close();
      return;
    }
    if (key !== 'tab' || !this.root) return;
    // Focus trap: cycle between the close button and the scrollable screen.
    const items = [...this.root.querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
    const active = items.findIndex((i) => i === document.activeElement);
    const next = focusStep(active, items.length, e.shiftKey);
    if (next === null) return;
    e.preventDefault();
    items[next]?.focus();
  };
}
