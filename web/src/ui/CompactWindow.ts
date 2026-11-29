import type { RoomState } from '../../../src/shared/state';
import { compactSummary } from './compact';
import { followPageTheme } from './pip-theme';

/** Chrome's Document Picture-in-Picture: a small always-on-top window with our own DOM. */
interface DocumentPip {
  requestWindow(opts: { width: number; height: number }): Promise<Window>;
}
const pipApi = (): DocumentPip | null =>
  (window as unknown as { documentPictureInPicture?: DocumentPip }).documentPictureInPicture ??
  null;

const TICK_MS = 1_000;

/** Copy the page's styles (fonts and tokens) into the little window. */
function copyStyles(into: Document): void {
  for (const node of document.querySelectorAll('link[rel="stylesheet"], style'))
    into.head.append(node.cloneNode(true));
}

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * "Mini": the boss queue and counters in an always-on-top window, for when the office tab is
 * buried behind other windows. Hidden in browsers without Document Picture-in-Picture.
 */
export class CompactWindow {
  private win: Window | null = null;
  private state: RoomState | null = null;
  private timer = 0;
  private shownKey = '';
  private stopTheme: () => void = () => undefined;

  constructor(
    private readonly button: HTMLButtonElement,
    private readonly privacy: () => boolean,
    private readonly onPick: (agentId: string) => void,
  ) {
    if (!pipApi()) {
      button.hidden = true;
      return;
    }
    button.addEventListener('click', () => void (this.win ? this.close() : this.open()));
  }

  update(state: RoomState): void {
    this.state = state;
    this.render();
  }

  private async open(): Promise<void> {
    const api = pipApi();
    if (!api) return;
    try {
      this.win = await api.requestWindow({ width: 300, height: 260 });
    } catch {
      this.button.title = 'Could not open the mini window';
      return;
    }
    const doc = this.win.document;
    copyStyles(doc);
    this.stopTheme = followPageTheme(document.documentElement, doc.documentElement);
    doc.title = 'Claude Room';
    doc.body.className = 'compact';
    this.win.addEventListener('pagehide', () => this.closed());
    this.button.setAttribute('aria-pressed', 'true');
    this.timer = window.setInterval(() => this.render(), TICK_MS);
    this.render();
  }

  private close(): void {
    this.win?.close();
    this.closed();
  }

  private closed(): void {
    window.clearInterval(this.timer);
    this.stopTheme();
    this.stopTheme = () => undefined;
    this.shownKey = '';
    this.win = null;
    this.button.setAttribute('aria-pressed', 'false');
  }

  private render(): void {
    const doc = this.win?.document;
    if (!doc || !this.state) return;
    const s = compactSummary(this.state, this.privacy(), Date.now());
    // Waiting times tick every second: update them in place, and rebuild only when the queue
    // itself changes, so a button is never swapped out under the cursor.
    const key = JSON.stringify({ ...s, queue: s.queue.map((q) => ({ ...q, waited: '' })) });
    if (key === this.shownKey) {
      const waits = doc.querySelectorAll('.compact-wait');
      s.queue.forEach((q, i) => {
        const w = waits[i];
        if (w && w.textContent !== q.waited) w.textContent = q.waited;
      });
      return;
    }
    this.shownKey = key;
    const head = el(doc, 'div', 'compact-head');
    head.append(
      el(doc, 'span', 'chip', `${s.working} working`),
      el(doc, 'span', s.waiting > 0 ? 'chip ask on' : 'chip ask', `${s.waiting} waiting for you`),
    );
    const list = el(doc, 'ol', 'compact-queue');
    for (const row of s.queue) {
      const li = el(doc, 'li', '');
      const b = el(doc, 'button', 'compact-row');
      b.type = 'button';
      b.title = 'Show this agent in the office';
      b.append(
        el(doc, 'span', 'compact-name', row.name),
        el(doc, 'span', 'compact-wait', row.waited),
        el(doc, 'span', 'compact-q', row.question || 'needs you at the boss desk'),
      );
      b.addEventListener('click', () => {
        this.onPick(row.id);
        window.focus();
      });
      li.append(b);
      list.append(li);
    }
    const empty = el(doc, 'p', 'compact-empty', 'Nobody is waiting for you.');
    doc.body.replaceChildren(head, s.queue.length > 0 ? list : empty);
  }
}
