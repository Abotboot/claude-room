import type { ConvEntry, ToolStatus } from '../../../src/shared/conversation';

/** How often an open conversation asks for new lines (a poll with no news costs one stat). */
const POLL_MS = 2_000;
/** Within this many pixels of the bottom counts as "following along". */
const STICK_PX = 40;

const STATUS: Record<ToolStatus, string> = { running: '…', ok: '✓', fail: '✗' };

/** Text-only element builder: conversation text is agent output and never becomes HTML. */
const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const time = (at: number) =>
  at ? new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';

type Reply = { size: number; unchanged: true } | { size: number; entries: ConvEntry[] };

const isReply = (v: unknown): v is Reply =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as { size?: unknown }).size === 'number' &&
  ((v as { unchanged?: unknown }).unchanged === true ||
    Array.isArray((v as { entries?: unknown }).entries));

function entryRow(e: ConvEntry): HTMLElement {
  if (e.kind === 'tool') {
    const row = el('li', `conv-tool conv-${e.status}`);
    row.append(el('span', 'conv-status', STATUS[e.status]), el('span', '', e.label));
    row.title = time(e.at);
    return row;
  }
  const row = el('li', `conv-msg conv-${e.kind}`);
  row.append(
    el('span', 'conv-who', `${e.kind === 'you' ? 'You' : 'Claude'} · ${time(e.at)}`),
    el('p', 'conv-text', e.text),
  );
  return row;
}

/**
 * The conversation drawer: what you asked and what the agent answered and ran, read live from
 * its session transcript. Read-only, this computer only; privacy mode closes it.
 */
export class ConversationPanel {
  private readonly box: HTMLElement;
  private readonly title: HTMLElement;
  private readonly note: HTMLElement;
  private readonly list: HTMLElement;
  private session: string | null = null;
  private size: number | null = null;
  private timer = 0;

  constructor(host: HTMLElement) {
    this.box = el('aside', 'conv');
    this.box.setAttribute('role', 'dialog');
    this.box.setAttribute('aria-label', 'Conversation');
    this.box.hidden = true;
    const head = el('div', 'conv-head');
    this.title = el('h2', 'conv-title');
    const close = el('button', 'conv-close', '×');
    close.setAttribute('aria-label', 'Close the conversation');
    (close as HTMLButtonElement).type = 'button';
    close.addEventListener('click', () => this.close());
    head.append(this.title, close);
    this.note = el('p', 'conv-note');
    this.list = el('ol', 'conv-list');
    this.list.setAttribute('aria-live', 'polite');
    this.box.append(head, this.note, this.list);
    host.append(this.box);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.isOpen) void this.poll();
    });
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  /** `sub`: a helper agent; its own steps are not in the transcript, so say whose talk this is. */
  open(sessionId: string, name: string, sub = false): void {
    if (this.isOpen && sessionId === this.session) return;
    this.session = sessionId;
    this.size = null;
    this.title.textContent = name;
    this.note.textContent = sub
      ? 'The main agent of this session. Helpers work inside it.'
      : 'Live from the session transcript. Read-only.';
    this.list.replaceChildren(el('li', 'conv-empty', 'Loading…'));
    this.box.hidden = false;
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => void this.poll(), POLL_MS);
    void this.poll();
  }

  close(): void {
    window.clearInterval(this.timer);
    this.box.hidden = true;
    this.session = null;
    this.list.replaceChildren();
  }

  private async poll(): Promise<void> {
    const session = this.session;
    if (!session || document.hidden) return;
    const since = this.size === null ? '' : `&since=${this.size}`;
    let reply: Reply | null = null;
    let problem: string | null = null;
    try {
      const res = await fetch(`/api/conversation?session=${encodeURIComponent(session)}${since}`);
      if (res.ok) {
        const body: unknown = await res.json();
        reply = isReply(body) ? body : null;
      } else
        problem =
          res.status === 404
            ? 'No conversation yet. It appears after the agent’s next step.'
            : res.status === 503
              ? 'Transcript reading is off.'
              : 'Could not load the conversation.';
    } catch {
      problem = 'Could not reach the office.';
    }
    if (session !== this.session) return; // switched or closed meanwhile
    if (problem) {
      if (this.size === null) this.list.replaceChildren(el('li', 'conv-empty', problem));
      return;
    }
    if (!reply || 'unchanged' in reply) return;
    this.size = reply.size;
    this.render(reply.entries);
  }

  private render(entries: readonly ConvEntry[]): void {
    const atBottom = this.box.scrollHeight - this.box.scrollTop - this.box.clientHeight <= STICK_PX;
    this.list.replaceChildren(
      ...(entries.length > 0
        ? entries.map(entryRow)
        : [el('li', 'conv-empty', 'Nothing said yet.')]),
    );
    // Follow along like a terminal, unless you scrolled up to read.
    if (atBottom) this.box.scrollTop = this.box.scrollHeight;
  }
}
