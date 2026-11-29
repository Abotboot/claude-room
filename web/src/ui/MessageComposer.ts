import { MESSAGE_MAX, type InboxView } from '../../../src/shared/inbox';
import type { Messenger, SendResult } from '../net/messenger';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** What happens to a message now, told honestly. */
function hintFor(view: InboxView, waiting: boolean): string {
  if (view.listening) return 'The agent is listening: it gets your message right away.';
  if (view.busy) {
    return waiting
      ? 'Your message waits until the agent finishes its current step.'
      : 'It gets your message when it finishes its current step.';
  }
  return 'Not listening right now. A message waits up to an hour for its next step; typing in its terminal withdraws it.';
}

const PROBLEM: Record<Exclude<SendResult, 'ok'>, string> = {
  busy: 'A message is already waiting for this agent.',
  gone: 'This agent is gone.',
  error: 'Could not send. Try again, or type in the terminal.',
};

/**
 * The box at the bottom of the conversation: write to the agent. A busy agent gets the message
 * when it finishes its current step; an idle one that is listening wakes up for it.
 */
export class MessageComposer {
  readonly root: HTMLElement;
  private readonly input: HTMLTextAreaElement;
  private readonly sendBtn: HTMLButtonElement;
  private readonly hint: HTMLElement;
  private session: string | null = null;
  /** Unsent text per agent: closing the drawer or looking at another agent keeps it. */
  private readonly drafts = new Map<string, string>();
  private waiting = false;
  private sending = false;

  constructor(
    private readonly messenger: Messenger,
    /** Called after a send or cancel, so the panel polls again at once. */
    private readonly onChange: () => void,
  ) {
    this.root = el('form', 'conv-compose');
    this.root.hidden = true;
    this.input = el('textarea', 'conv-input');
    this.input.maxLength = MESSAGE_MAX;
    this.input.rows = 2;
    this.input.placeholder = 'Write to this agent…';
    this.input.setAttribute('aria-label', 'Message to this agent');
    this.sendBtn = el('button', 'conv-send', 'Send');
    this.sendBtn.type = 'submit';
    this.hint = el('p', 'conv-hint');
    this.hint.setAttribute('aria-live', 'polite');
    const row = el('div', 'conv-compose-row');
    row.append(this.input, this.sendBtn);
    this.root.append(row, this.hint);
    this.root.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.send();
    });
    // Enter writes a new line; Cmd/Ctrl+Enter sends.
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void this.send();
      }
    });
    this.input.addEventListener('input', () => this.sync());
  }

  /** Another conversation (or none): its own draft comes back. */
  reset(session: string | null): void {
    if (this.session) this.keepDraft(this.session, this.input.value);
    this.session = session;
    this.input.value = session ? (this.drafts.get(session) ?? '') : '';
    this.waiting = false;
    this.root.hidden = true;
  }

  private keepDraft(session: string, text: string): void {
    if (text.trim()) this.drafts.set(session, text);
    else this.drafts.delete(session);
  }

  /** The server's view of this session's inbox; null means messages are off. */
  update(view: InboxView | null): void {
    this.root.hidden = view === null;
    if (!view) return;
    this.waiting = view.items.some((i) => i.status === 'waiting');
    if (!this.sending) this.hint.textContent = hintFor(view, this.waiting);
    this.sync();
  }

  /** Withdraws a message that is still waiting. */
  async cancel(id: string): Promise<void> {
    if (!this.session) return;
    const r = await this.messenger.cancel(this.session, id);
    if (r !== 'ok' && r !== 'gone') this.hint.textContent = PROBLEM[r];
    this.onChange();
  }

  private sync(): void {
    const empty = this.input.value.trim().length === 0;
    this.sendBtn.disabled = this.sending || this.waiting || empty;
  }

  private async send(): Promise<void> {
    const session = this.session;
    const text = this.input.value.trim();
    if (!session || !text || this.sending || this.waiting) return;
    this.sending = true;
    this.sync();
    this.hint.textContent = 'Sending…';
    const r = await this.messenger.send(session, text);
    this.sending = false;
    if (r === 'ok') this.drafts.delete(session);
    if (session !== this.session) return;
    if (r === 'ok') this.input.value = '';
    this.hint.textContent = r === 'ok' ? 'Sent.' : PROBLEM[r];
    this.sync();
    this.onChange();
  }
}
