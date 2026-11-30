import type { FeedHandlers } from '../net/socket';
import { connectLive } from '../net/socket';
import type { ReplayMode } from '../replay/ReplayMode';
import { FramePacer } from '../scene/FramePacer';
import type { CanvasRecorder } from '../stats/Recorder';
import { exposeTestHook } from '../test-hook';
import type { MountedSurprises } from '../ui/mountSurprises';
import { showWelcome, welcomeSeen } from '../ui/Welcome';
import { shouldWelcome } from '../ui/welcome-steps';
import type { MountedWorlds } from '../worlds/mountWorlds';
import type { Base } from './context';
import type { Config } from './config';
import type { People, Props } from './people';

export interface RunParts {
  readonly people: People;
  readonly props: Props;
  readonly worlds: MountedWorlds;
  readonly replay: ReplayMode;
  readonly recorder: CanvasRecorder;
  readonly config: Config;
  readonly surprises: MountedSurprises;
}

/** Every frame while something moves, a few a second while the room is calm. */
export function wirePacer({ page, st }: Base, p: RunParts): FramePacer {
  const { camera, director } = p.people;
  const pacer = new FramePacer(
    st.app.ticker,
    page.host,
    () =>
      camera.moving ||
      director.moving ||
      st.visitors.moving ||
      st.rain.visible ||
      st.whiteboard.moving ||
      p.replay.playing ||
      p.recorder.recording,
  );
  st.app.renderer.on('resize', () => pacer.poke());
  return pacer;
}

export function wireTestHook({ page, st, s, late }: Base, p: RunParts, pacer: FramePacer): void {
  if (!page.params.has('test')) return;
  const { paper, github, workflow } = p.props;
  exposeTestHook({
    app: st.app,
    director: p.people.director,
    camera: p.people.camera,
    pacer,
    visitors: st.visitors,
    whiteboard: st.whiteboard,
    rain: st.rain,
    mood: st.mood,
    selection: p.people.selection,
    github,
    layers: () => s.sceneLayers,
    items: () => late.mounted,
    workflow,
    budget: p.config.budget,
    surprises: () => ({ ...p.surprises.snapshot(), paper: paper?.morningDay() ?? null }),
  });
}

/** Connects the feed (or the demo script), opens replay or the welcome when asked. */
export function startFeed({ page }: Base, replay: ReplayMode, handlers: FeedHandlers): void {
  // The demo script (and its copy of the reducer) loads only for ?demo.
  if (page.demo)
    void import('../net/demo')
      .then((m) => m.startDemo(handlers))
      .catch(() => handlers.onStatus('offline'));
  else connectLive(handlers);
  // Phones have no event history (the server keeps it to this computer). Nor does the demo:
  // its office is made up, and off this machine it isn't private (see phoneView).
  if (page.params.has('replay') && !page.phone.phone && !page.demo) void replay.enter();
  // First visit: a short welcome (never in the overlay, kiosk, phone view or demo).
  const { view, phone, demo } = page;
  const firstVisit = { overlay: view.overlay, kiosk: view.kiosk, phone: phone.phone, demo };
  if (shouldWelcome({ ...firstVisit, seen: welcomeSeen() })) showWelcome(page.stage);
}

export function startTicker({ page, st, late }: Base, p: RunParts, pacer: FramePacer): void {
  const { camera, director } = p.people;
  st.app.ticker.add((t) => {
    camera.update(t.deltaMS);
    st.office.update(t.deltaMS);
    p.worlds.fx.update(t.deltaMS);
    st.rain.update(t.deltaMS);
    if (!page.view.overlay) st.visitors.update(t.deltaMS);
    st.whiteboard.update(t.deltaMS);
    p.props.github?.props.update(t.deltaMS);
    director.update(t.deltaMS);
    late.sound?.tick(() => director.snapshot());
    p.replay.frame(t.deltaMS);
    p.recorder.refresh();
    pacer.frame(t.deltaMS);
  });
}
