import type { RoomState } from '../../../src/shared/state';
import { FaviconBadge } from './favicon';
import { bellDecision, isPrivacyMode, planNotices, type PermissionState } from './notify';

const KEY = 'claude-room.notify';
const PRIVACY_KEY = 'claude-room.privacy';
const TICK_MS = 1000;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Remembering the choice is optional.
  }
};

const permission = (): PermissionState =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

const TIP: Record<'on' | 'off' | 'blocked', string> = {
  on: 'Notify me when an agent waits 30s for you (tab hidden)',
  off: 'Notifications off. Click to get one when an agent waits 30s for you',
  blocked: 'Notifications are blocked or unsupported in this browser',
};

/** Bell toggle + "waiting for the boss" notifications and favicon badge. Off by default. */
export class WaitNotifier {
  private state: RoomState | null = null;
  private seen: ReadonlySet<string> = new Set();
  private enabled = read(KEY) === 'on' && permission() === 'granted';
  private readonly favicon = new FaviconBadge();
  private readonly button: HTMLButtonElement | null;

  constructor() {
    this.button = document.getElementById('bell') as HTMLButtonElement | null;
    this.button?.addEventListener('click', () => void this.toggle());
    this.render(permission() === 'denied' || permission() === 'unsupported');
    setInterval(() => this.check(), TICK_MS);
  }

  setState(state: RoomState): void {
    this.state = state;
    this.favicon.set(state.bossQueue.length > 0);
    this.check();
  }

  private async toggle(): Promise<void> {
    const action = bellDecision(!this.enabled, permission());
    if (action === 'ask') {
      const answer = await Notification.requestPermission().catch(() => 'denied' as const);
      this.setEnabled(answer === 'granted', answer !== 'granted');
      return;
    }
    this.setEnabled(action === 'on', action === 'blocked');
  }

  private setEnabled(on: boolean, blocked: boolean): void {
    this.enabled = on;
    write(KEY, on ? 'on' : 'off');
    this.render(blocked);
  }

  private render(blocked: boolean): void {
    if (!this.button) return;
    this.button.setAttribute('aria-pressed', String(this.enabled));
    this.button.title = TIP[this.enabled ? 'on' : blocked ? 'blocked' : 'off'];
    this.button.dataset.blocked = String(blocked && !this.enabled);
  }

  private check(): void {
    if (!this.state) return;
    const plan = planNotices(
      this.state,
      Date.now(),
      {
        enabled: this.enabled,
        hidden: document.visibilityState === 'hidden',
        permission: permission(),
        privacy: isPrivacyMode(location.search, read(PRIVACY_KEY)),
      },
      this.seen,
    );
    this.seen = plan.seen;
    plan.notices.forEach((n) => {
      try {
        const note = new Notification(n.title, {
          body: n.body,
          tag: n.tag,
          icon: './logo-192.png',
        });
        note.onclick = () => {
          window.focus();
          note.close();
        };
      } catch {
        // Some browsers only allow notifications from a service worker; skip quietly.
      }
    });
  }
}
