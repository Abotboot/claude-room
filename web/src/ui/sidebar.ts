import {
  displayName,
  emptyConfig,
  resolveLook,
  shirtHex,
  type RoomConfig,
} from '../../../src/shared/config';
import type { LogEntry } from '../../../src/shared/log';
import { PRICE_NOTE, formatUsd } from '../../../src/shared/pricing';
import type { Agent, RoomState } from '../../../src/shared/state';
import { SHIRTS, pickBy } from '../scene/palette';
import { ALL_ROOMS, type RoomView } from '../scene/rooms';
import { wantFor } from '../scene/targets';
import { metaText } from './sidebar-meta';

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

export class Sidebar {
  private state: RoomState | null = null;
  /** Time used for the boss-queue wait clock (replay shows its own time). */
  private now: () => number = Date.now;
  private selected: string | null = null;
  private room = ALL_ROOMS;
  private view: RoomView | undefined;
  private config: RoomConfig = emptyConfig();

  constructor(private readonly onPick: (agentId: string) => void = () => undefined) {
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
    $('room').replaceChildren(
      ...agents.map((a) => {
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
        li.append(dot, text);
        li.tabIndex = 0;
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
      }),
    );
    this.renderQueue();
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

  addLog(entries: readonly LogEntry[]): void {
    const log = $('log');
    for (const e of entries) {
      const row = el('li', `log-row kind-${e.kind}`);
      const time = new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const head = el('div', '');
      const tag = el('span', 'tag', e.project);
      const shirt = resolveLook(this.config, e.project, {
        shirt: pickBy(SHIRTS, e.project),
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
    if (!first) return;
    $('queue-pos').textContent = `1 of ${s.bossQueue.length}`;
    const now = this.now();
    $('queue-wait').textContent = clock(now - (first.waitingSince ?? now));
    $('queue-who').textContent = `${this.nameOf(first)} · ${first.project}`;
    $('queue-question').textContent = first.question ?? '';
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
}
