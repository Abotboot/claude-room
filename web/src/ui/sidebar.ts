import {
  displayName,
  emptyConfig,
  resolveLook,
  shirtHex,
  type RoomConfig,
} from '../../../src/shared/config';
import type { LogEntry } from '../../../src/shared/log';
import type { Agent, RoomState } from '../../../src/shared/state';
import { SHIRTS, pickBy } from '../scene/palette';
import { wantFor } from '../scene/targets';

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
};

export class Sidebar {
  private state: RoomState | null = null;
  private config: RoomConfig = emptyConfig();

  constructor() {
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
        text.append(
          el('span', 'name', this.nameOf(a)),
          el('span', 'where', whereText(a, state.bossQueue)),
        );
        li.append(dot, text);
        return li;
      }),
    );
    this.renderQueue();
  }

  addLog(entries: LogEntry[]): void {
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
    $('queue-wait').textContent = clock(Date.now() - (first.waitingSince ?? Date.now()));
    $('queue-who').textContent = `${this.nameOf(first)} · ${first.project}`;
    $('queue-question').textContent = first.question ?? '';
    $('queue-rest').replaceChildren(
      ...s.bossQueue.slice(1).flatMap((id) => {
        const a = s.agents[id];
        return a ? [el('li', '', `${this.nameOf(a)}: ${a.question ?? ''}`)] : [];
      }),
    );
  }
}
