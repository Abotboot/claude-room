import { MonitorModal } from '../monitor/MonitorModal';
import { CameraRig } from '../scene/CameraRig';
import { Director } from '../scene/Director';
import { bindFxToggle } from '../ui/fxToggle';
import { bindKonami } from '../ui/konami';
import { saveFocus } from '../ui/local-prefs';
import { mountGithub, type MountedGithub } from '../ui/mountGithub';
import { mountNewspaper, type MountedNewspaper } from '../ui/mountNewspaper';
import { mountWorkflow, type MountedWorkflow } from '../ui/mountWorkflow';
import { Selection } from '../ui/selection';
import { bindSwitch } from '../ui/switches';
import type { Base } from './context';

export interface Props {
  readonly paper: MountedNewspaper | null;
  readonly github: MountedGithub | null;
  readonly workflow: MountedWorkflow | null;
}

/** Newspaper, GitHub rack and workflow board: none in the stream overlay. */
export function wireProps({ page, st, s, late }: Base): Props {
  const { view, phone } = page;
  // The weekly newspaper on the boss desk (not on phones, which have no history, or the overlay).
  const paper =
    view.overlay || phone.phone
      ? null
      : mountNewspaper(st.scene, st.actors, () => s.privacy || phone.forcePrivacy || view.kiosk);
  // GitHub in the office: the rack and mail tray (never in the stream overlay).
  const github = view.overlay ? null : mountGithub(st.scene, st.actors);
  // The workflow board: a flip chart while a helper run is on show (never in the overlay).
  const workflow = view.overlay
    ? null
    : mountWorkflow(st.scene, st.actors, (up) => {
        late.mounted?.setWorkflow(up);
        late.mounted?.items.refresh();
      });
  return { paper, github, workflow };
}

export interface People {
  readonly camera: CameraRig;
  readonly monitor: MonitorModal;
  readonly selection: Selection;
  readonly select: (id: string) => void;
  readonly pick: (id: string) => void;
  readonly director: Director;
}

/** Camera, characters and the monitor zoom a click on a character opens. */
export function wirePeople({ page, st, s, late }: Base): People {
  // Camera: fits the whole office, or glides into one desk (click a desk to zoom in).
  const camera = new CameraRig(st.app, st.world);
  // A click on a character selects it and opens the monitor zoom with its real code, read from
  // the state on screen (privacy-filtered, or the replayed moment); privacy is checked again.
  const monitor = new MonitorModal(
    () => s.privacy,
    (agent) => late.talkFor(agent.id),
  );
  const selection = new Selection();
  const select = (id: string) => selection.toggle(id);
  const pick = (id: string) => {
    selection.set(id);
    const agent = s.latest?.agents[id];
    if (agent) monitor.open(agent);
  };
  const director = new Director(st.actors, st.bubbles, st.office, st.sprites, pick);
  st.world.addChildAt(director.fx.layer, st.world.getChildIndex(st.bubbles));
  // The OBS overlay is transparent: a dark flicker box would show on stream.
  if (!page.view.overlay) {
    st.world.addChildAt(director.fx.flicker, st.world.getChildIndex(st.bubbles));
  }
  return { camera, monitor, selection, select, pick, director };
}

/**
 * Focus mode: no effects, rare moments, idle breaks or rain (the Effects choice is kept).
 * Idle breaks, desk clutter and rare moments follow the real clock: they pause in replay.
 */
export function wireExtras({ page, st, s, late }: Base, director: Director): () => void {
  const applyExtras = () => {
    director.fx.setEnabled(s.fxOn && !s.focus);
    director.setWander(!s.focus && !s.inReplay);
    director.fx.setLive(!s.inReplay);
    st.rain.setEnabled(!s.focus && s.windowClassic);
    st.visitors.setEnabled(!s.focus);
    st.visitors.setOutdoor(s.windowClassic);
    late.worldFx?.setEnabled(!s.focus);
  };
  bindFxToggle((on) => {
    s.fxOn = on;
    applyExtras();
  });
  bindSwitch('settings-focus', s.focus, (on) => {
    s.focus = on;
    saveFocus(on);
    applyExtras();
  });
  bindKonami(() => director.party());
  st.office.setBackdrop(!page.view.overlay);
  return applyExtras;
}
