import { emptyProgress } from '../../../src/shared/achievements';
import { anonymizeLog, anonymizeState } from '../../../src/shared/anonymize';
import type { LogEntry } from '../../../src/shared/log';
import { privateLog, privateState } from '../../../src/shared/privacy';
import type { RoomState } from '../../../src/shared/state';
import { InsightsPanel } from '../stats/InsightsPanel';
import { StatsPanel } from '../stats/StatsPanel';
import { CostToday } from '../ui/costToday';
import { hidden, type Base, type Rooms } from './context';
import type { Look } from './look';
import type { Panels } from './panels';
import type { People } from './people';
import type { Side } from './side';

export interface Stats {
  readonly costToday: CostToday;
  readonly insights: InsightsPanel | null;
  readonly openWeek: (() => void) | null;
  readonly statsPanel: StatsPanel;
}

/** Today's cost, "This week" and the stats panel. */
export function wireStats(b: Base, { toasts, achievements }: Panels): Stats {
  const { page, s } = b;
  const costToday = new CostToday();
  window.addEventListener('pagehide', () => costToday.flush());
  // "This week" is counted on the computer running the office: not on phones or in the demo.
  const insights =
    page.phone.phone || page.params.has('demo') ? null : new InsightsPanel(() => s.privacy);
  const openWeek = insights ? () => void insights.open() : null;
  const statsPanel = new StatsPanel(
    document.getElementById('stats-toggle') as HTMLElement,
    () => s.costTodayUsd,
    () => achievements?.progress ?? emptyProgress(),
    () => hidden(b),
    (text) => toasts.note(text),
    openWeek,
  );
  return { costToday, insights, openWeek, statsPanel };
}

export interface Shown {
  /** "Hide project names" (in settings) goes one step further than privacy mode. */
  readonly named: () => boolean;
  /** What may be shown of a live state: privacy-filtered, and with names hidden if asked. */
  readonly forShow: (s: RoomState) => RoomState;
  readonly viewLog: (entries: readonly LogEntry[]) => readonly LogEntry[];
  readonly showState: (s: RoomState | null) => void;
  readonly showLog: (entries: readonly LogEntry[]) => void;
}

/**
 * Privacy mode is a view over the same data: keep the raw feed, render a redacted copy.
 * Replay owns the scene while active; the live feed is remembered and restored on exit.
 */
export function wireShown(
  b: Base,
  parts: { people: People; side: Side; look: Look; rooms: Rooms },
): Shown {
  const { s, late } = b;
  const named = () => hidden(b) && s.hideNames;
  const forShow = (state: RoomState): RoomState => {
    const v = s.privacy ? privateState(state) : state;
    return named() ? anonymizeState(v) : v;
  };
  const viewLog = (entries: readonly LogEntry[]) => {
    const v = s.privacy ? privateLog(entries) : entries;
    return named() ? anonymizeLog(v) : v;
  };
  const showState = (state: RoomState | null) => {
    s.shownState = state;
    if (!state) return;
    const v = forShow(state);
    s.latest = v;
    parts.people.monitor.follow(v);
    // Shirt colours are spread over every project in the office, whichever room is shown.
    parts.people.director.setProjects(Object.values(v.agents).map((a) => a.project));
    parts.look.setOfficeEmpty(Object.keys(v.agents).length === 0);
    parts.rooms.show(v);
    late.renderDesk();
    late.mounted?.items.refresh();
  };
  const showLog = (entries: readonly LogEntry[]) => {
    s.shownLog = entries;
    parts.side.sidebar.setLog(viewLog(entries));
    late.renderDesk();
  };
  return { named, forShow, viewLog, showState, showLog };
}
