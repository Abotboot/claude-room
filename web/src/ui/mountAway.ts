import {
  AWAY_MIN_MS,
  awaySummary,
  type AwayAgent,
  type AwaySummary,
} from '../../../src/shared/away';
import { githubChanges, prSnapshot } from '../../../src/shared/away-github';
import { awayLines, awaySince, type AwayTarget } from '../../../src/shared/away-lines';
import { dayKey } from '../../../src/shared/cost-ledger';
import type { GithubView } from '../../../src/shared/github';
import { formatUsd } from '../../../src/shared/pricing';
import type { Agent } from '../../../src/shared/state';
import { loadHistoryRange } from '../replay/history';
import { AwayCard } from './AwayCard';
import { firstVisitCards } from './card-gate';
import { loadLastSeen, saveLastSeen, spentSince, type LastSeen } from './away-seen';

/** How often "last seen" moves on while you look, so a closed tab leaves a recent time. */
const SEEN_EVERY_MS = 60_000;
/** After the first state arrives, a moment for the GitHub card to arrive too. */
const SETTLE_MS = 1_500;
/** Opened by hand before any break: the last hour. */
const FALLBACK_MS = 60 * 60_000;
/** Read this far back before the break, only to know each agent's todo list when you left. */
const TODO_LOOKBACK_MS = 6 * 60 * 60_000;

export interface AwayDeps {
  readonly host: HTMLElement;
  readonly privacy: () => boolean;
  /** The live office (not the replayed one). */
  readonly agents: () => readonly Agent[];
  readonly github: () => GithubView | null;
  readonly costToday: () => number | null;
  readonly canOpenAgent: (a: AwayAgent) => boolean;
  readonly openAgent: (a: AwayAgent) => void;
  /** Opens the GitHub card, or null when it is not in the office. */
  readonly openGithub: () => (() => void) | null;
  readonly openStats: () => void;
}

export interface MountedAway {
  /** Call on every live state: the first one runs the check for a page just opened. */
  ready(): void;
  /** From the command palette: the card for the last break (or the last hour). */
  open(): void;
  /** Privacy changed: redraw an open card. */
  refresh(): void;
}

function clock(ms: number, now: number): string {
  const opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  const sameDay = dayKey(ms) === dayKey(now);
  return new Date(ms).toLocaleString([], sameDay ? opts : { ...opts, weekday: 'short' });
}

/**
 * "While you were away": when the tab comes back (or the page opens) after 20 minutes or
 * more, a card says what happened meanwhile. Nothing happened: no card.
 */
export function mountAway(deps: AwayDeps): MountedAway {
  let checked = false;
  let readyOnce = false;
  let shown: AwaySummary | null = null;
  let lastBreak: LastSeen | null = null;

  const canOpen = (t: AwayTarget): boolean =>
    t.kind === 'agent'
      ? deps.canOpenAgent(t.agent)
      : t.kind === 'github'
        ? deps.openGithub() !== null
        : true;
  const onOpen = (t: AwayTarget): void => {
    if (t.kind === 'agent') deps.openAgent(t.agent);
    else if (t.kind === 'github') deps.openGithub()?.();
    else deps.openStats();
  };
  const card = new AwayCard(deps.host, canOpen, onOpen);

  const markSeen = (): void => {
    const now = Date.now();
    const prs = prSnapshot(deps.github()) ?? loadLastSeen()?.prs ?? null;
    saveLastSeen({ at: now, day: dayKey(now), cost: deps.costToday(), prs });
  };

  const draw = (s: AwaySummary, focus: boolean): void => {
    const now = Date.now();
    const words = { privacy: deps.privacy(), time: (ms: number) => clock(ms, now), usd: formatUsd };
    card.show({ since: awaySince(s, words), lines: awayLines(s, words) }, focus);
  };

  async function summarise(seen: LastSeen, now: number): Promise<AwaySummary | null> {
    const [before, during] = await Promise.all([
      loadHistoryRange(Math.max(0, seen.at - TODO_LOOKBACK_MS), seen.at - 1),
      loadHistoryRange(seen.at, now),
    ]);
    return awaySummary({
      events: [...before.events, ...during.events],
      from: seen.at,
      to: now,
      agents: deps.agents(),
      github: githubChanges(seen.prs, deps.github()),
      costUsd: spentSince(seen, dayKey(now), deps.costToday()),
      partial: !during.complete || !before.complete,
    });
  }

  async function check(): Promise<void> {
    const seen = loadLastSeen();
    const now = Date.now();
    checked = true;
    if (!seen || now - seen.at < AWAY_MIN_MS) return markSeen();
    lastBreak = seen;
    markSeen();
    try {
      const s = await summarise(seen, now);
      if (!s) return;
      // Never over the welcome tour: wait until it is closed or finished.
      await firstVisitCards.whenClear();
      shown = s;
      draw(s, false);
    } catch {
      // No history (turned off, or the office is restarting): no card this time.
    }
  }

  async function openByHand(): Promise<void> {
    const now = Date.now();
    const seen = lastBreak ?? { at: now - FALLBACK_MS, day: dayKey(now), cost: null, prs: null };
    const since = `Since ${clock(seen.at, now)}`;
    try {
      const s = await summarise(seen, now);
      shown = s;
      if (s) draw(s, true);
      else card.show({ since, lines: [] }, true);
    } catch (err) {
      shown = null;
      card.show(
        { since, lines: [], empty: (err as Error).message || 'Could not load history' },
        true,
      );
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (checked) markSeen();
    } else void check();
  });
  window.addEventListener('pagehide', () => {
    if (checked) markSeen();
  });
  window.setInterval(() => {
    if (checked && document.visibilityState === 'visible') markSeen();
  }, SEEN_EVERY_MS);

  return {
    ready() {
      if (readyOnce) return;
      readyOnce = true;
      if (document.visibilityState === 'visible') window.setTimeout(() => void check(), SETTLE_MS);
    },
    open: () => void openByHand(),
    refresh() {
      if (card.isOpen && shown) draw(shown, false);
    },
  };
}
