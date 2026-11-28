import {
  approvalsForAgent,
  type Decision,
  type PendingApproval,
} from '../../../src/shared/approvals';
import type { LogEntry } from '../../../src/shared/log';
import type { DecideResult } from '../net/approver';
import type { Agent, RoomState } from '../../../src/shared/state';
import { SHIRTS, pickBy } from '../scene/palette';
import { wantFor } from '../scene/targets';

const LOG_LIMIT = 200;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const $ = (id: string) => document.getElementById(id) as HTMLElement;

/** Build an element with text content only: event data must never become HTML. */
const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const PLACE: Record<string, string> = {
  bookshelf: 'Bookshelf',
  terminal: 'Server rack',
  window: 'Window',
  whiteboard: 'Whiteboard',
  coffee: 'Coffee',
  sofa: 'Sofa',
  door: 'Door',
};

export function whereText(a: Agent, queue: readonly string[]): string {
  const want = wantFor(a);
  if (want.place === 'queue') return `Boss queue · spot ${queue.indexOf(a.id) + 1}`;
  if (want.place === 'door') return 'Door · leaving';
  const place =
    want.place === 'seat'
      ? a.deskIndex >= 0
        ? `Desk ${a.deskIndex + 1}`
        : 'Lounge'
      : PLACE[want.place];
  const doing = a.status === 'working' ? (a.activity?.kind ?? 'working') : a.status;
  return `${place} · ${doing}`;
}

const DOT: Record<Agent['status'], string> = {
  working: 'ok',
  asking: 'askc',
  error: 'bad',
  break: 'warn',
  idle: '',
  done: '',
  leaving: '',
};

export type DecideFn = (id: string, decision: Decision) => Promise<DecideResult>;

const NOTE: Record<DecideResult, string> = {
  ok: '',
  gone: 'Already answered or timed out.',
  error: 'Could not send. Answer in the terminal.',
};
const TOO_LONG = 'Too long to review here. Deny, or answer in the terminal.';

export class Sidebar {
  private state: RoomState | null = null;
  private approvals: readonly PendingApproval[] = [];
  /** The approval the Allow / Deny buttons currently act on. */
  private shownApproval: string | null = null;
  private shownTruncated = false;
  /** Told whenever the card starts showing another approval (bubbles follow the card). */
  private cardListener: (id: string | null) => void = () => undefined;

  constructor(private readonly decideFn: DecideFn) {
    $('queue-allow').addEventListener('click', () => void this.decide('allow'));
    $('queue-deny').addEventListener('click', () => void this.decide('deny'));
    const tick = () => {
      $('clock').textContent = new Date().toLocaleString([], {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      this.renderQueue();
    };
    tick();
    setInterval(tick, 1000);
  }

  setStatus(status: 'live' | 'connecting' | 'offline'): void {
    const s = $('status');
    s.className = `status ${status}`;
    s.textContent = status;
  }

  setState(state: RoomState): void {
    this.state = state;
    const agents = Object.values(state.agents).filter((a) => a.status !== 'leaving');
    const waiting = state.bossQueue.length;
    $('count-working').textContent = String(agents.filter((a) => a.status === 'working').length);
    $('count-waiting').textContent = String(waiting);
    $('chip-waiting').dataset.zero = String(waiting === 0);
    $('room-count').textContent = String(agents.length);
    document.title = waiting > 0 ? `(${waiting}) Claude Room` : 'Claude Room';
    $('empty').hidden = agents.length > 0;
    $('room').replaceChildren(
      ...agents.map((a) => {
        const li = el('li', '');
        const dot = el('i', `dot ${DOT[a.status]}`);
        const text = el('div', '');
        text.append(el('span', 'name', a.name), el('span', 'where', whereText(a, state.bossQueue)));
        li.append(dot, text);
        return li;
      }),
    );
    this.renderQueue();
  }

  onCardChange(listener: (id: string | null) => void): void {
    this.cardListener = listener;
    listener(this.shownApproval);
  }

  setApprovals(items: readonly PendingApproval[]): void {
    this.approvals = items;
    this.renderQueue();
  }

  /** Same entry point for the queue card buttons and the ask bubble buttons. */
  async decide(decision: Decision, id = this.shownApproval): Promise<void> {
    if (!id) return;
    // Allow only for what the card shows in full; the server refuses it too.
    if (decision === 'allow' && (id !== this.shownApproval || this.shownTruncated)) return;
    const buttons = [$('queue-allow'), $('queue-deny')] as HTMLButtonElement[];
    const mine = id === this.shownApproval;
    if (mine) buttons.forEach((b) => (b.disabled = true));
    const result = await this.decideFn(id, decision);
    if (id === this.shownApproval) {
      $('queue-note').textContent = NOTE[result];
      buttons.forEach((b) => (b.disabled = result === 'ok'));
      if (this.shownTruncated && result !== 'ok') $('queue-note').textContent = TOO_LONG;
    }
  }

  addLog(entries: LogEntry[]): void {
    const log = $('log');
    for (const e of entries) {
      const row = el('li', `log-row kind-${e.kind}`);
      const time = new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const head = el('div', '');
      const tag = el('span', 'tag', e.project);
      tag.style.setProperty('--c', hex(pickBy(SHIRTS, e.project)));
      head.append(el('span', 'who', e.agentName), tag);
      row.append(el('span', 'time', time), head, el('span', 'what', e.text));
      log.prepend(row);
    }
    while (log.children.length > LOG_LIMIT) log.lastElementChild?.remove();
  }

  private renderQueue(): void {
    const s = this.state;
    if (!s) return;
    const box = $('queue-box');
    const firstId = s.bossQueue[0];
    const first = firstId ? s.agents[firstId] : undefined;
    box.hidden = !first;
    if (!first) return void this.renderApproval(null);
    $('queue-pos').textContent = `1 of ${s.bossQueue.length}`;
    $('queue-wait').textContent = clock(Date.now() - (first.waitingSince ?? Date.now()));
    $('queue-who').textContent = `${first.name} · ${first.project}`;
    $('queue-question').textContent = first.question ?? '';
    this.renderApproval(first.id);
    $('queue-rest').replaceChildren(
      ...s.bossQueue.slice(1).flatMap((id) => {
        const a = s.agents[id];
        return a ? [el('li', '', `${a.name}: ${a.question ?? ''}`)] : [];
      }),
    );
  }

  private renderApproval(agentId: string | null): void {
    const mine = agentId ? approvalsForAgent(this.approvals, agentId) : [];
    const pending = mine[0];
    const id = pending?.id ?? null;
    $('queue-approve').hidden = !pending;
    $('queue-tip').textContent = pending
      ? 'Answer here or in the terminal. No click: the terminal asks as usual.'
      : "Answer it in that agent's Claude Code terminal.";
    $('queue-count').textContent =
      mine.length > 1 ? `Request 1 of ${mine.length} from this agent` : '';
    if (id === this.shownApproval) return;
    this.shownApproval = id;
    this.shownTruncated = pending?.truncated ?? false;
    $('queue-detail').textContent = pending ? `${pending.tool}: ${pending.detail}` : '';
    $('queue-note').textContent = this.shownTruncated ? TOO_LONG : '';
    $('queue-allow').hidden = this.shownTruncated;
    for (const b of [$('queue-allow'), $('queue-deny')] as HTMLButtonElement[]) b.disabled = false;
    this.cardListener(id);
  }
}
