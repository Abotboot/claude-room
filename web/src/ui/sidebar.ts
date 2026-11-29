import {
  approvalsForAgent,
  type Decision,
  type PendingApproval,
} from '../../../src/shared/approvals';
import {
  displayName,
  emptyConfig,
  resolveLook,
  shirtHex,
  type RoomConfig,
} from '../../../src/shared/config';
import type { LogEntry } from '../../../src/shared/log';
import { PRICE_NOTE, formatUsd } from '../../../src/shared/pricing';
import type { ApprovalTarget, DecideResult } from '../net/approver';
import type { Agent, RoomState } from '../../../src/shared/state';
import { SHIRTS, pickBy } from '../scene/palette';
import { ALL_ROOMS, type RoomView } from '../scene/rooms';
import { wantFor } from '../scene/targets';
import { metaText } from './sidebar-meta';
import { rebuildKeepingFocus } from './keep-focus';
import { scrollBehavior } from './motion';

const LOG_LIMIT = 200;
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
  lounging: '',
};

export type DecideFn = (target: ApprovalTarget, decision: Decision) => Promise<DecideResult>;

const NOTE: Record<DecideResult, string> = {
  ok: '',
  gone: 'Already answered or timed out.',
  error: 'Could not send. Answer in the terminal.',
};
/** How long Allow / Deny stay disabled after another request appears on the card. */
export const ARM_DELAY_MS = 400;
const linesLabel = (detail: string) => {
  const n = detail.split('\n').length;
  return n === 1 ? '1 line' : `${n} lines, all shown`;
};
const TOO_LONG = 'Too long to review here. Deny, or answer in the terminal.';

export class Sidebar {
  private state: RoomState | null = null;
  /** Time used for the boss-queue wait clock (replay shows its own time). */
  private now: () => number = Date.now;
  private selected: string | null = null;
  private room = ALL_ROOMS;
  private view: RoomView | undefined;
  private config: RoomConfig = emptyConfig();
  /** A project's shirt colour (the room's choice, so the log tags match the people). */
  private shirtOf: (project: string) => number = (project) => pickBy(SHIRTS, project);
  private approvals: readonly PendingApproval[] = [];
  /** The approval the Allow / Deny buttons currently act on. */
  private shownApproval: string | null = null;
  private shownTruncated = false;
  /** Told whenever the card starts showing another approval (bubbles follow the card). */
  private cardListener: (id: string | null) => void = () => undefined;
  private armTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly onPick: (agentId: string) => void = () => undefined,
    private readonly decideFn: DecideFn = () => Promise.resolve('error'),
  ) {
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

  /** Where the log's project tags get their colour from (the room's shirt for each project). */
  setShirtOf(shirtOf: (project: string) => number): void {
    this.shirtOf = shirtOf;
  }

  setConfig(config: RoomConfig): void {
    this.config = config;
    if (this.state) this.setState(this.state);
  }

  /** Helpers keep their own type name; main agents get the project's display name. */
  private nameOf(a: Agent): string {
    return a.parentId ? a.name : displayName(this.config, a.project, a.name);
  }

  setStatus(status: 'live' | 'connecting' | 'offline'): void {
    const s = $('status');
    s.className = `status ${status}`;
    s.textContent = status;
  }

  /** `state` is the whole office; `view` is the selected room (desks numbered within it). */
  setState(state: RoomState, view?: RoomView): void {
    this.state = state;
    this.view = view;
    this.room = view?.room ?? ALL_ROOMS;
    const everyone = Object.values(state.agents).filter((a) => a.status !== 'leaving');
    const agents = view
      ? Object.values(view.state.agents).filter(
          (a) => a.status !== 'leaving' && !view.guests.has(a.id),
        )
      : everyone;
    const waiting = state.bossQueue.length;
    $('count-working').textContent = String(everyone.filter((a) => a.status === 'working').length);
    $('count-waiting').textContent = String(waiting);
    $('chip-waiting').dataset.zero = String(waiting === 0);
    $('room-count').textContent = String(agents.length);
    document.title = waiting > 0 ? `(${waiting}) Claude Room` : 'Claude Room';
    $('empty').hidden = everyone.length > 0;
    // Most state pushes change nothing in this list: keep the rows (and keyboard focus) then.
    const rows = agents.map((a) => [
      a.id,
      a.status,
      this.nameOf(a),
      whereText(a, state.bossQueue),
      metaText(a),
      a.thought,
      a.id === this.selected,
    ]);
    const key = JSON.stringify(rows);
    if (key !== this.roomKey) {
      this.roomKey = key;
      this.renderRoom(agents, state);
    }
    this.renderQueue();
  }

  private roomKey = '';

  private renderRoom(agents: readonly Agent[], state: RoomState): void {
    const list = $('room');
    // Choosing a row (or any status change) rebuilds the list: the focused row keeps focus.
    rebuildKeepingFocus(list, () =>
      list.replaceChildren(...agents.map((a) => this.roomRow(a, state))),
    );
  }

  private roomRow(a: Agent, state: RoomState): HTMLElement {
    const li = el('li', '');
    const dot = el('i', `dot ${DOT[a.status]}`);
    const text = el('div', '');
    text.append(
      el('span', 'name', this.nameOf(a)),
      el('span', 'where', whereText(a, state.bossQueue)),
    );
    const meta = metaText(a);
    if (meta) {
      const m = el('span', 'meta', meta);
      m.title = PRICE_NOTE;
      text.append(m);
    }
    if (a.thought) {
      const t = el('span', 'thought', `“${a.thought}”`);
      t.title = a.thought;
      text.append(t);
    }
    li.append(dot, text);
    li.tabIndex = 0;
    li.dataset.focus = `agent:${a.id}`;
    li.setAttribute('role', 'button');
    li.setAttribute('aria-pressed', String(a.id === this.selected));
    li.title = "Show this agent's tasks";
    li.addEventListener('click', () => this.onPick(a.id));
    li.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      this.onPick(a.id);
    });
    return li;
  }

  /** "$X.XX today" chip in the header (estimated, see PRICE_NOTE). */
  setCostToday(usd: number): void {
    $('cost-today').textContent = formatUsd(usd);
    $('chip-cost').title = PRICE_NOTE;
  }

  setNow(now: () => number): void {
    this.now = now;
    this.renderQueue();
  }

  /** Replace the whole log, e.g. when privacy mode changes how entries read. */
  setLog(entries: readonly LogEntry[]): void {
    $('log').replaceChildren();
    this.addLog(entries);
  }

  setSelected(agentId: string | null): void {
    this.selected = agentId;
    if (this.state) this.setState(this.state, this.view);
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
    // The nonce of this exact request goes along, so the answer can only apply to it.
    const target = id ? this.approvals.find((a) => a.id === id) : undefined;
    if (!target) return;
    // Allow only for what the card shows in full; the server refuses it too.
    if (decision === 'allow' && (id !== this.shownApproval || this.shownTruncated)) return;
    const buttons = [$('queue-allow'), $('queue-deny')] as HTMLButtonElement[];
    const mine = id === this.shownApproval;
    if (mine) buttons.forEach((b) => (b.disabled = true));
    const result = await this.decideFn(target, decision);
    if (id === this.shownApproval) {
      $('queue-note').textContent = NOTE[result];
      buttons.forEach((b) => (b.disabled = result === 'ok'));
      if (this.shownTruncated && result !== 'ok') $('queue-note').textContent = TOO_LONG;
    }
  }

  addLog(entries: readonly LogEntry[]): void {
    const log = $('log');
    for (const e of entries) {
      const row = el('li', `log-row kind-${e.kind}`);
      const time = new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const head = el('div', '');
      const tag = el('span', 'tag', e.project);
      const shirt = resolveLook(this.config, e.project, {
        shirt: this.shirtOf(e.project),
        hat: null,
      }).shirt;
      tag.style.setProperty('--c', shirtHex(shirt));
      head.append(el('span', 'who', displayName(this.config, e.project, e.agentName)), tag);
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
    const now = this.now();
    $('queue-wait').textContent = clock(now - (first.waitingSince ?? now));
    $('queue-who').textContent = `${this.nameOf(first)} · ${first.project}`;
    $('queue-question').textContent = first.question ?? '';
    this.renderApproval(first.id);
    $('queue-rest').replaceChildren(
      ...s.bossQueue.slice(1).flatMap((id) => {
        const a = s.agents[id];
        if (!a) return [];
        const other = this.room !== ALL_ROOMS && a.project !== this.room;
        const who = other ? `${this.nameOf(a)} (${a.project})` : this.nameOf(a);
        return [el('li', other ? 'other-room' : '', `${who}: ${a.question ?? ''}`)];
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
    $('queue-lines').textContent = pending ? linesLabel(pending.detail) : '';
    if (id === this.shownApproval) return;
    this.shownApproval = id;
    this.shownTruncated = pending?.truncated ?? false;
    $('queue-detail').textContent = pending ? `${pending.tool}: ${pending.detail}` : '';
    $('queue-note').textContent = this.shownTruncated ? TOO_LONG : '';
    $('queue-allow').hidden = this.shownTruncated;
    this.armButtons(id);
    this.cardListener(id);
  }

  /**
   * A request that just swapped in under the cursor must not take a click meant for the one
   * before it: the buttons wake up only after a short pause (clickjacking, double clicks).
   */
  private armButtons(id: string | null): void {
    const buttons = [$('queue-allow'), $('queue-deny')] as HTMLButtonElement[];
    buttons.forEach((b) => (b.disabled = true));
    clearTimeout(this.armTimer);
    if (!id) return;
    this.armTimer = setTimeout(() => {
      if (this.shownApproval === id) buttons.forEach((b) => (b.disabled = false));
    }, ARM_DELAY_MS);
  }

  /** Bring the boss to the card (the bubble's Review button). */
  review(): void {
    const card = $('queue-box');
    card.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
    card.classList.remove('flash');
    void card.offsetWidth;
    card.classList.add('flash');
  }
}
