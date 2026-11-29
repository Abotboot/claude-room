import type { ConvEntry } from '../../../src/shared/conversation';
import type { InboxView } from '../../../src/shared/inbox';
import type { Messenger } from '../net/messenger';
import { el, entryRow, matches, sentRow, type RowOptions } from './conversation-rows';
import { MessageComposer } from './MessageComposer';
import { rebuildKeepingFocus } from './keep-focus';

/** How often an open conversation asks for new lines (a poll with no news costs one stat). */
const POLL_MS = 2_000;
/** Within this many pixels of the bottom counts as "following along". */
const STICK_PX = 40;

const NOTE_READ_ONLY = 'Live from the session transcript. Read-only.';
const NOTE_WRITABLE = 'Live from the session transcript. Write below to message this agent.';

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
  private readonly search: HTMLInputElement;
  private readonly found: HTMLElement;
  /** Lower-case search words; empty shows everything. */
  private query = '';
  /** Long rows opened with "Show all" (kept across polls). */
  private opened = new Set<string>();
  /** Says "3 new steps" to screen readers (the list itself is not read out again). */
  private readonly news: HTMLElement;
  private readonly closeButton: HTMLElement;
  /** Rows shown last time, to tell how many are new. */
  private shownRows = 0;
  /** Where keyboard focus was when the panel opened: it goes back there on close. */
  private returnFocus: Element | null = null;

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
    this.closeButton = close;
    head.append(this.title, close);
    this.note = el('p', 'conv-note');
    this.search = el('input', 'conv-search') as HTMLInputElement;
    this.search.type = 'search';
    this.search.placeholder = 'Search this conversation';
    this.search.setAttribute('aria-label', 'Search this conversation');
    this.search.addEventListener('input', () => {
      this.query = this.search.value.trim().toLowerCase();
      this.render();
    });
    this.found = el('span', 'conv-found');
    this.found.setAttribute('aria-live', 'polite');
    const find = el('div', 'conv-find');
    find.append(this.search, this.found);
    this.list = el('ol', 'conv-list');
    // Not a live region: every update rebuilds it, and a screen reader would read it all again.
    this.news = el('span', 'sr-only');
    this.news.setAttribute('role', 'status');
    this.composer = messenger ? new MessageComposer(messenger, () => void this.poll()) : null;
    this.box.append(
      head,
      this.note,
      find,
      this.news,
      this.list,
      ...(this.composer ? [this.composer.root] : []),
    );
    host.append(this.box);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.isOpen) return;
      // The first Escape clears a search; the next one closes.
      if (this.query) {
        this.clearSearch();
        this.search.focus();
      } else this.close();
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
    this.opened = new Set();
    this.clearSearch();
    this.composer?.reset(sessionId);
    this.title.textContent = name;
    this.note.textContent = sub
      ? 'The main agent of this session. Helpers work inside it.'
      : NOTE_READ_ONLY;
    this.list.replaceChildren(el('li', 'conv-empty', 'Loading…'));
    this.shownRows = 0;
    this.news.textContent = '';
    if (!this.isOpen) this.returnFocus = document.activeElement;
    this.box.hidden = false;
    this.closeButton.focus();
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => void this.poll(), POLL_MS);
    void this.poll();
  }

  close(): void {
    window.clearInterval(this.timer);
    const hadFocus = this.box.contains(document.activeElement);
    this.box.hidden = true;
    this.session = null;
    this.composer?.reset(null);
    this.list.replaceChildren();
    const back = this.returnFocus;
    this.returnFocus = null;
    if (hadFocus && back instanceof HTMLElement && back.isConnected) back.focus();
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

  private clearSearch(): void {
    this.search.value = '';
    this.query = '';
    this.found.textContent = '';
    if (this.isOpen) this.render(this.shownProblem ?? undefined);
  }

  private toggle(key: string): void {
    const next = new Set(this.opened);
    if (!next.delete(key)) next.add(key);
    this.opened = next;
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
    const opts: RowOptions = {
      open: this.opened,
      onToggle: (key) => this.toggle(key),
      query: this.query,
    };
    const q = this.query;
    const sent = (this.inbox?.items ?? []).filter((m) => matches(m, q));
    const entries = this.entries.filter((e) => matches(e, q));
    // Your messages from here sit among the transcript by time (the transcript has no copy).
    const rows = [
      ...entries.map((e) => ({ at: e.at, row: () => entryRow(e, opts) })),
      ...sent.map((m) => ({
        at: m.at,
        row: () => sentRow(m, opts, (id) => void this.composer?.cancel(id)),
      })),
    ].sort((a, b) => a.at - b.at);
    const n = rows.length;
    this.found.textContent = q ? (n === 1 ? '1 match' : `${n} matches`) : '';
    const blank = q ? (n === 0 ? 'No matches.' : null) : this.entries.length === 0 ? empty : null;
    rebuildKeepingFocus(this.list, () =>
      this.list.replaceChildren(
        ...(blank ? [el('li', 'conv-empty', blank)] : []),
        ...rows.map((r) => r.row()),
      ),
    );
    if (!q) this.announce(n);
    // Follow along like a terminal, unless you scrolled up to read or are searching.
    if (atBottom && !q) this.box.scrollTop = this.box.scrollHeight;
  }

  /** Tells screen readers how many steps arrived since the last look (the first load is quiet). */
  private announce(rows: number): void {
    const added = rows - this.shownRows;
    if (this.shownRows > 0 && added > 0)
      this.news.textContent = added === 1 ? '1 new step' : `${added} new steps`;
    this.shownRows = rows;
  }
}
