import type { RoomState } from '../../../src/shared/state';
import { newStuck, newWaits } from './toast-plan';

const SHOW_MS = 6_000;
const MAX_SHOWN = 3;

/**
 * Small in-page toasts when an agent starts waiting for you. Clicking one picks that agent.
 * Only the live feed drives them (never replay). Sound for this comes from the sound board.
 */
export class Toasts {
  private seen: ReadonlySet<string> | null = null;
  private stuckSeen: ReadonlySet<string> | null = null;

  constructor(
    private readonly box: HTMLElement,
    private readonly onPick: (agentId: string) => void,
  ) {}

  /** `stuckAlerts`: also toast when an agent starts looking stuck (off in focus mode). */
  update(state: RoomState, privacy: boolean, stuckAlerts = false): void {
    const r = newWaits(this.seen, state, privacy);
    this.seen = r.seen;
    for (const t of r.toasts) this.show(t.agentId, t.text);
    const s = newStuck(this.stuckSeen, state);
    this.stuckSeen = s.seen;
    if (stuckAlerts) for (const t of s.toasts) this.show(t.agentId, t.text);
  }

  /** A plain note (no agent to pick), e.g. the cost limit warning. */
  note(text: string): void {
    this.show(null, text);
  }

  private show(agentId: string | null, text: string): void {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'toast';
    el.textContent = text;
    el.title = agentId ? 'Show this agent' : 'Dismiss';
    el.addEventListener('click', () => {
      if (agentId) this.onPick(agentId);
      el.remove();
    });
    this.box.append(el);
    while (this.box.children.length > MAX_SHOWN) this.box.firstElementChild?.remove();
    setTimeout(() => el.remove(), SHOW_MS);
  }
}
