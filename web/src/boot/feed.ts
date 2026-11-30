import { anonymizeState } from '../../../src/shared/anonymize';
import type { RoomState } from '../../../src/shared/state';
import type { SoundBoard } from '../audio/SoundBoard';
import type { FeedHandlers } from '../net/socket';
import { fetchInsights } from '../stats/InsightsPanel';
import { mountSurprises, type MountedSurprises } from '../ui/mountSurprises';
import type { Base } from './context';
import type { Config } from './config';
import type { ItemParts } from './items';

const LOG_KEEP = 200;

/** Surprises tied to real events: desk bell, plumber, morning paper, trophy, Friday pizza. */
export function wireSurprises(b: Base, p: ItemParts, sound: SoundBoard): MountedSurprises {
  const { page, st, s } = b;
  const { insights } = p.stats;
  return mountSurprises({
    fx: p.people.director.fx,
    visitors: st.visitors,
    sound,
    paper: p.props.paper,
    note: (text) => p.panels.toasts.note(text),
    live: () => !s.inReplay && s.fxOn && !s.focus && !page.view.overlay && !page.phone.phone,
    weekHours: insights ? async () => (await fetchInsights()).week.activeHours : null,
  });
}

function onState(b: Base, p: ItemParts, config: Config, state: RoomState): void {
  const { page, st, s, late } = b;
  const { panels, shown } = p;
  s.liveState = state;
  s.costTodayUsd = p.stats.costToday.update(state);
  p.side.sidebar.setCostToday(s.costTodayUsd);
  config.budget.guard.setCost(s.costTodayUsd);
  late.sound?.onState(state);
  panels.notifier.setState(shown.named() ? anonymizeState(state) : state);
  // A kiosk is a wall display: never show permission questions there.
  const quiet = s.privacy || page.phone.forcePrivacy || page.view.kiosk;
  panels.toasts.update(shown.forShow(state), quiet, s.stuckAlerts && !s.focus);
  panels.compact.update(shown.forShow(state));
  config.settings.setState(state);
  if (!p.replay.active) shown.showState(state);
  late.away?.ready();
  // The plumber comes while any agent is stuck and leaves once nobody is.
  st.visitors.hold(
    'plumber',
    Object.values(state.agents).some((a) => a.stuck !== null),
  );
}

/** What the live feed (or the demo script) drives on the page. */
export function feedHandlers(
  b: Base,
  p: ItemParts,
  config: Config,
  refreshApprovals: () => void,
): FeedHandlers {
  const { s, late } = b;
  const { sidebar } = p.side;
  const { workflow, github } = p.props;
  return {
    onState: (state) => onState(b, p, config, state),
    onLog: (entries, replace) => {
      s.liveLog = (replace ? entries : [...s.liveLog, ...entries]).slice(-LOG_KEEP);
      if (p.replay.active) return;
      if (replace) return p.shown.showLog(s.liveLog);
      s.shownLog = s.liveLog;
      sidebar.addLog(p.shown.viewLog(entries));
    },
    onNote: (note) => p.people.director.sendNote(note),
    onConfig: config.applyConfig,
    onStatus: (status) => sidebar.setStatus(status),
    onApprovals: (items) => {
      s.approvals = items;
      refreshApprovals();
    },
    onWorkflows: (boards) => workflow?.set(boards),
    onGithub: (v) => {
      github?.set(v);
      late.mounted?.items.refresh();
      late.renderDesk();
    },
  };
}
