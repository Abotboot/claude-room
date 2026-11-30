import {
  budgetLevel,
  budgetNoticeText,
  localDay,
  parseBudgetInput,
  parseSeen,
  planBudgetNotice,
  type BudgetLevel,
  type BudgetSeen,
} from '../../../src/shared/budget';
import { emptyConfig, withDailyBudget, type RoomConfig } from '../../../src/shared/config';
import { formatUsd } from '../../../src/shared/pricing';
import type { Notice } from './notify';

const SEEN_KEY = 'claude-room.budget-seen';

function readSeen(): BudgetSeen {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return parseSeen(raw ? JSON.parse(raw) : null);
  } catch {
    return parseSeen(null);
  }
}

function writeSeen(seen: BudgetSeen): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Not remembered in a private window: the note may show again after a reload.
  }
}

export interface BudgetGuardDeps {
  /** Saves the whole config on the server (or this tab, in the demo). */
  readonly save: (config: RoomConfig) => Promise<RoomConfig>;
  readonly toast: (text: string) => void;
  /** A browser notification, when the bell is on. */
  readonly notify: (notice: Notice) => void;
  readonly privacy: () => boolean;
  /** Over budget or not: dims the lights and shows the spend in the office. */
  readonly over: (spent: string | null) => void;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

/**
 * The cost guard: a daily budget kept in the office's config (so every tab agrees). It only
 * shows things: a calm note at 80%, and past 100% dimmer lights, the spend on the coffee
 * machine, one notification a day and a sign on the boss desk. It never stops an agent.
 */
export class BudgetGuard {
  private config: RoomConfig = emptyConfig();
  private cost: number | null = null;
  private level: BudgetLevel = 'off';
  private readonly input = $<HTMLInputElement>('settings-budget');
  private readonly status = $<HTMLElement>('settings-budget-status');

  constructor(private readonly deps: BudgetGuardDeps) {
    this.input?.addEventListener('change', () => void this.commit());
    this.render();
  }

  get budget(): number | null {
    return this.config.dailyBudgetUsd ?? null;
  }

  /** Puts the cursor in the budget field (from the command palette). */
  focus(): void {
    this.input?.focus();
  }

  setConfig(config: RoomConfig): void {
    this.config = config;
    if (this.input && document.activeElement !== this.input) this.input.value = this.inputText();
    this.render();
  }

  /** Call whenever today's estimated cost changes. */
  setCost(cost: number | null): void {
    this.cost = cost;
    this.render();
  }

  private inputText(): string {
    return this.budget === null ? '' : this.budget.toFixed(2);
  }

  private async commit(): Promise<void> {
    if (!this.input) return;
    const typed = this.input.value;
    const usd = parseBudgetInput(typed);
    if (usd === null && typed.trim() !== '') {
      this.say('That is not an amount. Type a number like 5 or 12.50, or leave it empty.');
      return;
    }
    if (usd === this.budget) return this.render();
    this.say('Saving…');
    try {
      this.setConfig(await this.deps.save(withDailyBudget(this.config, usd)));
      this.input.value = this.inputText();
    } catch (err) {
      this.say(err instanceof Error ? err.message : 'Could not save the budget.');
    }
  }

  private say(text: string): void {
    if (this.status) this.status.textContent = text;
  }

  private statusText(): string {
    const budget = this.budget;
    if (budget === null) return 'Off.';
    if (this.cost === null) return `On: ${formatUsd(budget)} a day.`;
    const pct = Math.round((this.cost / budget) * 100);
    return `${formatUsd(this.cost)} of your ${formatUsd(budget)} used today (${pct}%).`;
  }

  private render(): void {
    const level = budgetLevel(this.cost, this.budget);
    this.level = level;
    document.getElementById('chip-cost')?.classList.toggle('over', level === 'over');
    document.getElementById('chip-cost')?.classList.toggle('near', level === 'near');
    this.say(this.statusText());
    const spent = this.cost === null ? null : formatUsd(this.cost);
    this.deps.over(level === 'over' ? (this.deps.privacy() ? 'Over budget' : spent) : null);
    this.maybeNotify();
  }

  private maybeNotify(): void {
    if (this.budget === null || this.cost === null) return;
    const plan = planBudgetNotice(this.level, readSeen(), localDay(new Date()));
    if (plan.notice === null) return;
    writeSeen(plan.seen);
    const text = budgetNoticeText(
      plan.notice,
      formatUsd(this.cost),
      formatUsd(this.budget),
      this.deps.privacy(),
    );
    this.deps.toast(text);
    if (plan.notice === 'over')
      this.deps.notify({ tag: 'budget', title: 'Claude Room', body: text });
  }
}
