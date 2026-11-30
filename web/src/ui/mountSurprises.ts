/**
 * Surprises tied to real events (rules in scene/surprises.ts): the desk bell for a merged pull
 * request, the plumber at the rack for red checks, the morning paper, a trophy for a long helper
 * run and Friday pizza. Each is rate-limited, plays sound only when sound is on, and with reduced
 * motion shows a short note instead of anything that walks or pops. Switch: Settings, Surprises.
 */
import type { GithubView } from '../../../src/shared/github';
import { morningEdition } from '../../../src/shared/morning-paper';
import type { Agent, RoomState } from '../../../src/shared/state';
import type { WorkflowBoard } from '../../../src/shared/workflows';
import type { SoundBoard } from '../audio/SoundBoard';
import type { FeedHandlers } from '../net/socket';
import type { FxDirector } from '../scene/FxDirector';
import { freshEffects } from '../scene/fx';
import { RACK_FOOTPRINT } from '../scene/github-spots';
import type { Point } from '../scene/layout';
import {
  SURPRISES,
  fired,
  fridayPizzaDue,
  isPrMerge,
  longRunsDone,
  mayFire,
  morningIn,
  pizzaStep,
  turnedRed,
  type HoursMemo,
  type Surprise,
  type SurpriseClock,
} from '../scene/surprises';
import type { Visitors } from '../scene/Visitors';
import { EASEL } from '../scene/workflow-spot';
import { loadSurprises, saveSurprises } from './local-prefs';
import type { MountedNewspaper } from './mountNewspaper';
import { prefersReducedMotion } from './motion';
import { bindSwitch } from './switches';

/** Above the boss desk, where the bell rings. */
const BELL_AT: Point = { x: 540, y: 196 };
/** Over the flip chart, where the trophy pops. */
const TROPHY_AT: Point = { x: EASEL.x + EASEL.w / 2, y: EASEL.y + 18 };
/** In front of the GitHub rack, where the plumber works. */
const RACK_STAND: Point = { x: RACK_FOOTPRINT.x - 16, y: RACK_FOOTPRINT.y + 40 };
const PLUMBER_MS = 3 * 60_000;
const MAIL_MS = 90_000;
/** A morning older than this is no news: the paper is there, without a delivery. */
const MORNING_FRESH_MS = 10 * 60_000;
const MORNING_KEY = 'claude-room.morning-day';
const TIMES_KEEP = 1_000;
const PIZZA_CHECK_MS = 5 * 60_000;
/** "This week" is asked at most this often. */
const HOURS_TTL_MS = 30 * 60_000;

export interface SurpriseDeps {
  readonly fx: FxDirector;
  readonly visitors: Visitors;
  readonly sound: SoundBoard;
  readonly paper: MountedNewspaper | null;
  readonly note: (text: string) => void;
  /** The live office with extras on: not replaying, no focus mode, effects on. */
  readonly live: () => boolean;
  /** Active hours this week, or null where there is no history (phones, the demo). */
  readonly weekHours: (() => Promise<number>) | null;
}

export interface MountedSurprises {
  /** The same feed handlers, with the surprises watching what comes in. */
  wrap(h: FeedHandlers): FeedHandlers;
  /** For the end-to-end tests: how often each surprise happened on this page. */
  snapshot(): Readonly<Record<Surprise, number>>;
}

const readDay = (): string | null => {
  try {
    return localStorage.getItem(MORNING_KEY);
  } catch {
    return null;
  }
};
const writeDay = (day: string): void => {
  try {
    localStorage.setItem(MORNING_KEY, day);
  } catch {
    // Not remembered: at most one more delivery.
  }
};

export function mountSurprises(deps: SurpriseDeps): MountedSurprises {
  let on = loadSurprises();
  bindSwitch('settings-surprises', on, (next) => {
    on = next;
    saveSurprises(next);
  });
  let clock: SurpriseClock = {};
  const counts = new Map<Surprise, number>(SURPRISES.map((k) => [k, 0]));
  /** Runs `act` when the surprise is on, live and not too soon after the last one. */
  const attempt = (kind: Surprise, act: (calm: boolean) => boolean | void): void => {
    const now = Date.now();
    if (!on || !deps.live() || !mayFire(clock, kind, now)) return;
    if (act(prefersReducedMotion()) === false) return;
    clock = fired(clock, kind, now);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  };
  const watch = watchers(deps, attempt, () => on);
  return {
    wrap: (h) => ({
      ...h,
      onState: (s) => (watch.state(s), h.onState(s)),
      onLog: (entries, replace) => (watch.log(entries, replace), h.onLog(entries, replace)),
      onGithub: (v) => (watch.github(v), h.onGithub?.(v)),
      onWorkflows: (b) => (watch.workflows(b), h.onWorkflows?.(b)),
    }),
    snapshot: () => Object.fromEntries(counts) as Record<Surprise, number>,
  };
}

type Attempt = (kind: Surprise, act: (calm: boolean) => boolean | void) => void;

/** What each surprise does once it may happen. */
function acts(deps: SurpriseDeps) {
  return {
    bell: (calm: boolean) => {
      deps.sound.cue('deskbell');
      deps.sound.cue('cheer');
      if (calm) deps.note('A pull request was merged. Ding!');
      else deps.fx.layer.pop('bell', BELL_AT);
    },
    plumber: (calm: boolean) => {
      if (calm) deps.note('Checks failed on a pull request. The plumber is on it.');
      else deps.visitors.call('plumber', PLUMBER_MS, RACK_STAND);
    },
    trophy: (calm: boolean) => {
      deps.sound.cue('bell');
      if (calm) deps.note('A long helper run is done. Trophy!');
      else deps.fx.layer.pop('trophy', TROPHY_AT);
    },
    pizza: (calm: boolean): boolean => {
      const ok = deps.fx.deliverPizza(!calm);
      if (ok) deps.sound.cue('ding');
      if (ok && calm) deps.note('Friday pizza: it was a busy week.');
      return ok;
    },
  };
}

/** Watches the feed and asks for a surprise when its trigger comes in. */
function watchers(deps: SurpriseDeps, attempt: Attempt, enabled: () => boolean) {
  const act = acts(deps);
  let seen = new Map<string, number>();
  let first = true;
  let agents: readonly Agent[] = [];
  let github: GithubView | null = null;
  let boards: readonly WorkflowBoard[] = [];
  const morning = morningWatch(deps, attempt, enabled);
  const pizza = pizzaWatch(deps, attempt, act.pizza, () => agents, enabled);
  window.setInterval(pizza, PIZZA_CHECK_MS);
  return {
    state(s: RoomState) {
      agents = Object.values(s.agents);
      const r = freshEffects(seen, agents, first);
      seen = r.seen;
      first = false;
      if (r.fire.some((f) => isPrMerge(f.effect))) attempt('bell', act.bell);
    },
    log: morning,
    github(v: GithubView | null) {
      if (!v) return;
      if (turnedRed(github, v).length > 0) attempt('plumber', act.plumber);
      github = v;
    },
    workflows(next: readonly WorkflowBoard[]) {
      if (longRunsDone(boards, next).length > 0) attempt('trophy', act.trophy);
      boards = next;
    },
  };
}

/** The morning paper: on the desk all day once work started after a quiet night. */
function morningWatch(deps: SurpriseDeps, attempt: Attempt, enabled: () => boolean) {
  let times: number[] = [];
  return (entries: readonly { at: number }[], replace?: boolean) => {
    const add = entries.map((e) => e.at);
    times = (replace ? add : [...times, ...add]).slice(-TIMES_KEEP);
    const now = Date.now();
    const m = morningIn(times, now);
    if (!m || !deps.paper || !enabled()) return;
    const edition = morningEdition(m.at, m.lastBefore);
    deps.paper.morning(edition);
    if (readDay() === edition.day || now - m.at > MORNING_FRESH_MS) return;
    attempt('morning', (calm) => {
      writeDay(edition.day);
      deps.sound.cue('ding');
      if (!calm) deps.visitors.call('mail', MAIL_MS);
    });
  };
}

/** Friday pizza: checked every few minutes while someone works on a Friday afternoon. */
function pizzaWatch(
  deps: SurpriseDeps,
  attempt: Attempt,
  deliver: (calm: boolean) => boolean,
  agents: () => readonly Agent[],
  enabled: () => boolean,
) {
  let memo: HoursMemo | null = null;
  const check = (value: number | null) => {
    if (fridayPizzaDue(Date.now(), value, deps.fx.lastPizzaDay)) attempt('pizza', deliver);
  };
  return () => {
    const ask = deps.weekHours;
    if (!ask) return;
    const now = Date.now();
    const step = pizzaStep({
      enabled: enabled(),
      live: deps.live(),
      now,
      lastPizzaDay: deps.fx.lastPizzaDay,
      working: agents().some((a) => a.status === 'working'),
      memo,
      ttlMs: HOURS_TTL_MS,
    });
    if (step === 'memo') check(memo?.value ?? null);
    if (step !== 'ask') return;
    ask()
      .then((value) => {
        memo = { value, at: now };
        check(value);
      })
      .catch(() => {
        // No history (turned off, or the office is restarting): no pizza, and not asked again
        // until the wait is over.
        memo = { value: null, at: now };
      });
  };
}
