import type { RoomSummary } from '../scene/rooms';
import { showRooms, tabText } from './room-choice';

const $ = (id: string) => document.getElementById(id) as HTMLElement;

/** Text-only element builder: project names come from event data. */
const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/**
 * Room tabs above the canvas and the overview cards in the sidebar. Both stay hidden
 * until there are two or more projects, so a single-project office looks as before.
 */
export class RoomPicker {
  private key = '';

  constructor(private readonly onSelect: (room: string) => void) {}

  render(rooms: readonly RoomSummary[], selected: string): void {
    const key = JSON.stringify([rooms, selected]);
    if (key === this.key) return;
    this.key = key;
    const visible = showRooms(rooms);
    const tabs = $('room-tabs');
    const overview = $('rooms-overview');
    tabs.hidden = !visible;
    overview.hidden = !visible;
    if (!visible) return;
    tabs.replaceChildren(...rooms.map((r) => this.tab(r, selected)));
    $('rooms-cards').replaceChildren(...rooms.map((r) => this.card(r, selected)));
  }

  private tab(r: RoomSummary, selected: string): HTMLElement {
    const b = this.button('', r);
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(r.id === selected));
    b.append(el('span', '', tabText(r)));
    if (r.waiting > 0) b.append(el('i', 'wait-dot'));
    return b;
  }

  private card(r: RoomSummary, selected: string): HTMLElement {
    const b = this.button('room-card', r);
    b.setAttribute('aria-pressed', String(r.id === selected));
    const head = el('div', 'room-card-head');
    head.append(el('span', 'room-card-name', r.label));
    if (r.waiting > 0) head.append(el('i', 'wait-dot'));
    const people = `${r.count} agent${r.count === 1 ? '' : 's'}`;
    const sub = r.waiting > 0 ? `${people} · ${r.waiting} waiting` : people;
    b.append(head, el('span', 'room-card-sub', sub));
    b.title = sub;
    return b;
  }

  private button(cls: string, r: RoomSummary): HTMLButtonElement {
    const b = el('button', cls) as HTMLButtonElement;
    b.type = 'button';
    b.dataset.room = r.id;
    b.addEventListener('click', () => this.onSelect(r.id));
    return b;
  }
}
