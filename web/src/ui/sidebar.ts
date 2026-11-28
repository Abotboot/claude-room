import type { LogEntry } from '../../../src/shared/log';
import type { RoomState } from '../../../src/shared/state';
import { SHIRTS, pickBy } from '../scene/palette';

const LOG_LIMIT = 200;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text; // textContent: never inject HTML from events
  return e;
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class Sidebar {
  private readonly counters = $<HTMLElement>('#counters');
  private readonly status = $<HTMLElement>('#status');
  private readonly queue = $<HTMLElement>('#queue');
  private readonly queueBox = $<HTMLElement>('#queue-box');
  private readonly log = $<HTMLElement>('#log');
  private readonly empty = $<HTMLElement>('#empty');
  private state: RoomState | null = null;

  constructor() {
    setInterval(() => this.renderQueue(), 1000);
  }

  setStatus(status: 'live' | 'connecting' | 'offline'): void {
    this.status.className = `status ${status}`;
    this.status.textContent =
      status === 'live' ? 'live' : status === 'connecting' ? 'connecting…' : 'offline';
  }

  setState(state: RoomState): void {
    this.state = state;
    const agents = Object.values(state.agents).filter((a) => a.status !== 'leaving');
    const working = agents.filter((a) => a.status === 'working').length;
    const waiting = state.bossQueue.length;
    this.counters.textContent = `${working} working · ${waiting} waiting for you · ${agents.length} in the office`;
    document.title = waiting > 0 ? `(${waiting}) Claude Room` : 'Claude Room';
    this.empty.hidden = agents.length > 0;
    this.renderQueue();
  }

  addLog(entries: LogEntry[]): void {
    for (const e of entries) {
      const row = el('li', `log-row kind-${e.kind}`);
      const time = new Date(e.at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const who = el('span', 'who', e.agentName);
      who.style.setProperty('--c', hex(pickBy(SHIRTS, e.project)));
      row.append(el('span', 'time', time), who, el('span', 'what', e.text));
      this.log.prepend(row);
    }
    while (this.log.children.length > LOG_LIMIT) this.log.lastElementChild?.remove();
  }

  private renderQueue(): void {
    const s = this.state;
    if (!s) return;
    this.queueBox.hidden = s.bossQueue.length === 0;
    this.queue.replaceChildren(
      ...s.bossQueue.flatMap((id) => {
        const a = s.agents[id];
        if (!a) return [];
        const li = el('li', 'queue-row');
        const who = el('span', 'who', a.name);
        who.style.setProperty('--c', hex(pickBy(SHIRTS, a.project)));
        li.append(
          who,
          el('span', 'wait', clock(Date.now() - (a.waitingSince ?? Date.now()))),
          el('div', 'question', a.question ?? ''),
        );
        return [li];
      }),
    );
  }
}
