import { formatUsd } from '../../../src/shared/pricing';
import { costAlert, parseLimit } from './cost-limit';

const LIMIT_KEY = 'claude-room.cost-limit';
const WARNED_KEY = 'claude-room.cost-warned';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not remembered in a private window; the limit still works for this visit.
  }
};

const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * The General part of the settings panel. Sound and privacy switches drive the same control
 * bar buttons, so there is one source of truth. The daily cost limit lives in this browser.
 */
export class GeneralSettings {
  private limit = parseLimit(read(LIMIT_KEY));
  private lastCost: number | null = null;

  constructor(private readonly warn: (text: string) => void) {
    this.mirror('settings-sound', 'sound-toggle');
    this.mirror('settings-privacy', 'privacy-toggle');
    const input = byId<HTMLInputElement>('settings-limit');
    input.value = this.limit === null ? '' : String(this.limit);
    input.addEventListener('change', () => {
      this.limit = parseLimit(input.value);
      input.value = this.limit === null ? '' : String(this.limit);
      write(LIMIT_KEY, this.limit === null ? null : String(this.limit));
      this.setCost(this.lastCost);
    });
  }

  /** Call whenever today's estimated cost changes. */
  setCost(cost: number | null): void {
    this.lastCost = cost;
    const today = dayKey();
    const alert = costAlert(cost, this.limit, read(WARNED_KEY), today);
    byId('chip-cost').classList.toggle('over', alert.over);
    if (!alert.warn || this.limit === null) return;
    write(WARNED_KEY, today);
    this.warn(`Today's estimated cost passed your ${formatUsd(this.limit)} limit`);
  }

  /** A panel switch that clicks (and follows) a control bar button. */
  private mirror(switchId: string, targetId: string): void {
    const sw = byId<HTMLButtonElement>(switchId);
    const target = document.getElementById(targetId);
    if (!target) {
      sw.closest('.settings-row')?.remove();
      return;
    }
    const sync = () => {
      const on = target.getAttribute('aria-pressed') === 'true';
      sw.setAttribute('aria-pressed', String(on));
      sw.textContent = on ? 'On' : 'Off';
    };
    sw.addEventListener('click', () => target.click());
    new MutationObserver(sync).observe(target, {
      attributes: true,
      attributeFilter: ['aria-pressed'],
    });
    sync();
  }
}
