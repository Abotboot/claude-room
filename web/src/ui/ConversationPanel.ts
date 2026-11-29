import type { ConvEntry, ToolStatus } from '../../../src/shared/conversation';
import type { InboxItem, InboxStatus, InboxView } from '../../../src/shared/inbox';
import type { Messenger } from '../net/messenger';
import { MessageComposer } from './MessageComposer';

/** How often an open conversation asks for new lines (a poll with no news costs one stat). */
const POLL_MS = 2_000;
/** Within this many pixels of the bottom counts as "following along". */
const STICK_PX = 40;

const NOTE_READ_ONLY = 'Live from the session transcript. Read-only.';
const NOTE_WRITABLE = 'Live from the session transcript. Write below to message this agent.';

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

/** `inbox` is there only when messages from the screen are on. */
type Reply = ({ size: number; unchanged: true } | { size: number; entries: ConvEntry[] }) & {
  inbox?: InboxView;
};

const isInbox = (v: unknown): v is InboxView =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as { listening?: unknown }).listening === 'boolean' &&
  typeof (v as { busy?: unknown }).busy === 'boolean' &&
  Array.isArray((v as { items?: unknown }).items);

const isReply = (v: unknown): v is Reply =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as { size?: unknown }).size === 'number' &&
  ((v as { unchanged?: unknown }).unchanged === true ||
    Array.isArray((v as { entries?: unknown }).entries)) &&
  ((v as { inbox?: unknown }).inbox === undefined || isInbox((v as { inbox?: unknown }).inbox));

const SENT: Record<InboxStatus, string> = {
  waiting: 'waiting',
  delivered: 'delivered',
  cancelled: 'withdrawn',
};

/** A message you sent from this page; a waiting one can be withdrawn. */
function sentRow(m: InboxItem, onCancel: (id: string) => void): HTMLElement {
  const row = el('li', `conv-msg conv-sent conv-sent-${m.status}`);
  const who = el('span', 'conv-who', `You, from here · ${time(m.at)} · ${SENT[m.status]}`);
  row.append(who, el('p', 'conv-text', m.text));
  if (m.status === 'waiting') {
    const b = el('button', 'conv-withdraw', 'Withdraw') as HTMLButtonElement;
    b.type = 'button';
    b.addEventListener('click', () => onCancel(m.id));
    row.append(b);
  }
  return row;
}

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
  private entries: readonly ConvEntry[] = [];
  private inbox: InboxView | null = null;
  /** The problem line on screen, so an unchanged one is not re-announced. */
  private shownProblem: string | null = null;
  /** Opened from a helper agent: the note says whose conversation this is. */
  private sub = false;
  private readonly composer: MessageComposer | null;

  /** `messenger`: null where sending is not allowed (the box never shows). */
  constructor(host: HTMLElement, messenger: Messenger | null = null) {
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
    this.composer = messenger ? new MessageComposer(messenger, () => void this.poll()) : null;
    this.box.append(head, this.note, this.list, ...(this.composer ? [this.composer.root] : []));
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
    this.sub = sub;
    this.size = null;
    this.entries = [];
    this.inbox = null;
    this.shownProblem = null;
    this.composer?.reset(sessionId);
    this.title.textContent = name;
    this.note.textContent = sub
      ? 'The main agent of this session. Helpers work inside it.'
      : NOTE_READ_ONLY;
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
    this.composer?.reset(null);
    this.list.replaceChildren();
  }

  private async poll(): Promise<void> {
    const session = this.session;
    if (!session || document.hidden) return;
    const since = this.size === null ? '' : `&since=${this.size}`;
    let reply: Reply | null = null;
    let problem: string | null = null;
    /** A 404 still carries the inbox: the agent can get a message before its transcript exists. */
    let inbox404: InboxView | null = null;
    let gotAnswer = false;
    try {
      const res = await fetch(`/api/conversation?session=${encodeURIComponent(session)}${since}`);
      gotAnswer = true;
      if (res.ok) {
        const body: unknown = await res.json();
        reply = isReply(body) ? body : null;
      } else {
        if (res.status === 404) {
          const body = (await res.json().catch(() => null)) as { inbox?: unknown } | null;
          inbox404 = isInbox(body?.inbox) ? body.inbox : null;
        }
        problem =
          res.status === 404
            ? 'No conversation yet. It appears after the agent’s next step.'
            : res.status === 503
              ? 'Transcript reading is off.'
              : 'Could not load the conversation.';
      }
    } catch {
      problem = 'Could not reach the office.';
    }
    if (session !== this.session) return; // switched or closed meanwhile
    if (problem) {
      if (this.size !== null) return;
      // A network blip keeps what is shown; a 404 still updates the inbox.
      const inboxChanged = gotAnswer ? this.setInbox(inbox404) : false;
      // Re-render only on news: the list is a live region, and a screen reader re-reads it.
      if (inboxChanged || problem !== this.shownProblem) this.render(problem);
      this.shownProblem = problem;
      return;
    }
    this.shownProblem = null;
    if (!reply) return;
    const inboxChanged = this.setInbox(reply.inbox ?? null);
    if ('unchanged' in reply) {
      if (inboxChanged) this.render();
      return;
    }
    this.size = reply.size;
    this.entries = reply.entries;
    this.render();
  }

  /** True if the inbox changed. */
  private setInbox(inbox: InboxView | null): boolean {
    const changed = JSON.stringify(inbox) !== JSON.stringify(this.inbox);
    this.inbox = inbox;
    this.composer?.update(inbox);
    if (this.composer && !this.sub) {
      this.note.textContent = inbox ? NOTE_WRITABLE : NOTE_READ_ONLY;
    }
    return changed;
  }

  /** `empty`: what to say when there is nothing to show (a problem, or nothing said yet). */
  private render(empty = 'Nothing said yet.'): void {
    const atBottom = this.box.scrollHeight - this.box.scrollTop - this.box.clientHeight <= STICK_PX;
    const sent = this.inbox?.items ?? [];
    // Your messages from here sit among the transcript by time (the transcript has no copy).
    const rows = [
      ...this.entries.map((e) => ({ at: e.at, row: () => entryRow(e) })),
      ...sent.map((m) => ({
        at: m.at,
        row: () => sentRow(m, (id) => void this.composer?.cancel(id)),
      })),
    ].sort((a, b) => a.at - b.at);
    const shown = rows.map((r) => r.row());
    this.list.replaceChildren(
      ...(this.entries.length === 0 ? [el('li', 'conv-empty', empty)] : []),
      ...shown,
    );
    // Follow along like a terminal, unless you scrolled up to read.
    if (atBottom) this.box.scrollTop = this.box.scrollHeight;
  }
}
