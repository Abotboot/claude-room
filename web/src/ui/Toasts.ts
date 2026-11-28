import type { RoomState } from '../../../src/shared/state';
import { newWaits } from './toast-plan';

const SHOW_MS = 6_000;
const MAX_SHOWN = 3;

/**
 * Small in-page toasts when an agent starts waiting for you. Clicking one picks that agent.
 * Only the live feed drives them (never replay). Sound for this comes from the sound board.
 */
export class Toasts {
  private seen: ReadonlySet<string> | null = null;

  constructor(
    private readonly box: HTMLElement,
    private readonly onPick: (agentId: string) => void,
  ) {}

  update(state: RoomState, privacy: boolean): void {
    const r = newWaits(this.seen, state, privacy);
    this.seen = r.seen;
    for (const t of r.toasts) this.show(t.agentId, t.text);
  }

  private show(agentId: string, text: string): void {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'toast';
    el.textContent = text;
    el.title = 'Show this agent';
    el.addEventListener('click', () => {
      this.onPick(agentId);
      el.remove();
    });
    this.box.append(el);
    while (this.box.children.length > MAX_SHOWN) this.box.firstElementChild?.remove();
    setTimeout(() => el.remove(), SHOW_MS);
  }
}
