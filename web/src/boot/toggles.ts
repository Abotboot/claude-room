import { SoundBoard } from '../audio/SoundBoard';
import { ReplayMode } from '../replay/ReplayMode';
import { CanvasRecorder } from '../stats/Recorder';
import { saveHideNames, saveStuckAlerts } from '../ui/local-prefs';
import { mountCoffeeTalk } from '../ui/mountCoffeeTalk';
import { bindPrivacyToggle } from '../ui/privacy';
import { bindSoundControls } from '../ui/soundControls';
import { bindSwitch } from '../ui/switches';
import type { Base } from './context';
import type { Panels } from './panels';
import type { People } from './people';
import type { Shown, Stats } from './show';
import type { Side } from './side';

export interface ToggleParts {
  readonly people: People;
  readonly side: Side;
  readonly panels: Panels;
  readonly stats: Stats;
  readonly shown: Shown;
  readonly showTasks: () => void;
  readonly refreshApprovals: () => void;
}

/** Sound, and privacy mode: everything on screen is drawn again from the same data. */
export function wirePrivacy(b: Base, p: ToggleParts): SoundBoard {
  const { page, s, late } = b;
  const prefs = bindSoundControls((v) => late.sound?.setPrefs(v));
  const sound = new SoundBoard(prefs);
  late.sound = sound;
  bindPrivacyToggle((on) => {
    s.privacy = on;
    if (on) p.panels.talk?.close();
    p.showTasks();
    p.people.monitor.refresh();
    p.shown.showState(s.shownState);
    p.side.sidebar.setLog(p.shown.viewLog(s.shownLog));
    p.refreshApprovals();
    late.away?.refresh();
    p.stats.insights?.refresh();
    late.gamesPrivacy?.();
  }, page.phone.forcePrivacy);
  return sound;
}

/** Stuck alerts, coffee talk and "Hide project names". */
export function wireSwitches(b: Base, p: ToggleParts): void {
  const { page, s } = b;
  const { phone, view } = page;
  const { notifier } = p.panels;
  // Stuck alerts: a toast (and a notification with the bell on) when an agent looks stuck.
  // The phone view gets no stuck notifications (it stays as it was).
  notifier.setStuckAlerts(s.stuckAlerts && !phone.phone);
  bindSwitch('settings-stuck', s.stuckAlerts, (on) => {
    s.stuckAlerts = on;
    notifier.setStuckAlerts(on && !phone.phone);
    saveStuckAlerts(on);
  });
  // Coffee talk: agents on a break swap a line about their real work (not on phones).
  mountCoffeeTalk(p.people.director.talk, {
    log: () => s.liveLog,
    hidden: () => s.privacy || phone.forcePrivacy || view.kiosk || view.overlay,
    live: () => !phone.phone && !s.inReplay,
  });
  bindSwitch('settings-hide-names', s.hideNames, (on) => {
    s.hideNames = on;
    saveHideNames(on);
    p.people.monitor.refresh();
    p.shown.showState(s.shownState);
    p.side.sidebar.setLog(p.shown.viewLog(s.shownLog));
  });
}

/** Replay owns the scene while active; the live feed is restored on exit. */
export function wireReplay(b: Base, p: ToggleParts, applyExtras: () => void): ReplayMode {
  const { s, late } = b;
  const { sidebar } = p.side;
  const replay = new ReplayMode({
    showState: (state, at) => {
      if (!s.inReplay) {
        s.inReplay = true;
        applyExtras();
      }
      sidebar.setNow(() => at);
      p.shown.showState(state);
      p.refreshApprovals();
    },
    showLog: p.shown.showLog,
    restoreLive: () => {
      s.inReplay = false;
      applyExtras();
      sidebar.setNow(Date.now);
      p.shown.showLog(s.liveLog);
      p.shown.showState(s.liveState);
      p.refreshApprovals();
    },
  });
  late.approvalsHidden = () => s.privacy || replay.active;
  return replay;
}

export function wireRecorder(
  { st }: Base,
  { panels }: ToggleParts,
  replay: ReplayMode,
): CanvasRecorder {
  return new CanvasRecorder(
    st.app,
    document.getElementById('record-toggle') as HTMLButtonElement,
    document.getElementById('record-format') as HTMLButtonElement,
    () => replay,
    (text) => panels.toasts.note(text),
  );
}
