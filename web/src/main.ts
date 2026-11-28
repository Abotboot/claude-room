import { Application, Container } from 'pixi.js';
import { SoundBoard } from './audio/SoundBoard';
import type { LogEntry } from '../../src/shared/log';
import { privateLog, privateState } from '../../src/shared/privacy';
import type { RoomState } from '../../src/shared/state';
import { startDemo } from './net/demo';
import { connectLive, type FeedHandlers } from './net/socket';
import { Director } from './scene/Director';
import { LAYOUT } from './scene/layout';
import { Office } from './scene/Office';
import { C } from './scene/palette';
import { loadSprites } from './scene/sprites';
import { applyViewMode } from './ui/kiosk';
import { bindPrivacyToggle } from './ui/privacy';
import { Sidebar } from './ui/sidebar';
import { bindSoundControls } from './ui/soundControls';
import { bindThemeButtons } from './ui/theme';
import { parseViewMode } from './ui/viewMode';

const LOG_KEEP = 200;

async function boot(): Promise<void> {
  const host = document.getElementById('canvas') as HTMLElement;
  const params = new URLSearchParams(location.search);
  const view = parseViewMode(location.search);
  applyViewMode(view);
  const app = new Application();
  const [sprites] = await Promise.all([
    loadSprites(),
    document.fonts.load("14px 'Pixelify Sans'").catch(() => []),
    app.init({
      background: C.bg,
      backgroundAlpha: view.overlay ? 0 : 1,
      resizeTo: host,
      antialias: false,
      roundPixels: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    }),
  ]);
  host.appendChild(app.canvas);

  const world = new Container();
  const office = new Office(sprites);
  const actors = new Container();
  actors.sortableChildren = true;
  const bubbles = new Container();
  world.addChild(office, actors, bubbles);
  app.stage.addChild(world);

  const fit = () => {
    const raw = Math.min(app.screen.width / LAYOUT.width, app.screen.height / LAYOUT.height);
    // Whole or half steps keep pixel art crisp.
    const scale = raw >= 1 ? Math.floor(raw * 2) / 2 : raw;
    world.scale.set(scale);
    world.position.set(
      Math.round((app.screen.width - LAYOUT.width * scale) / 2),
      Math.round((app.screen.height - LAYOUT.height * scale) / 2),
    );
  };
  app.renderer.on('resize', fit);
  fit();

  const director = new Director(actors, bubbles, office, sprites);
  office.setBackdrop(!view.overlay);
  const sidebar = new Sidebar();
  bindThemeButtons((theme) => office.setTheme(theme));

  // Privacy mode is a view over the same data: keep the raw feed, render a redacted copy.
  let privacy = false;
  let lastState: RoomState | null = null;
  let log: LogEntry[] = [];
  const showState = () => {
    if (!lastState) return;
    const s = privacy ? privateState(lastState) : lastState;
    director.sync(s);
    sidebar.setState(s);
  };
  const shownLog = (entries: readonly LogEntry[]) => (privacy ? privateLog(entries) : entries);
  let sound: SoundBoard | null = null;
  const prefs = bindSoundControls((p) => sound?.setPrefs(p));
  sound = new SoundBoard(prefs);
  bindPrivacyToggle((on) => {
    privacy = on;
    showState();
    sidebar.setLog(shownLog(log));
  });

  const handlers: FeedHandlers = {
    onState: (s) => {
      lastState = s;
      showState();
      sound?.onState(s);
    },
    onLog: (entries) => {
      log = [...log, ...entries].slice(-LOG_KEEP);
      sidebar.addLog(shownLog(entries));
    },
    onStatus: (s) => sidebar.setStatus(s),
  };

  if (params.has('test')) {
    // Read-only hook for the end-to-end tests; exposes positions and frame timing only.
    let frames = 0;
    app.ticker.add(() => void frames++);
    Object.assign(window, {
      __claudeRoom: { chars: () => director.snapshot(), frames: () => frames },
    });
  }
  if (params.has('demo')) startDemo(handlers);
  else connectLive(handlers);

  app.ticker.add((t) => {
    office.update(t.deltaMS);
    director.update(t.deltaMS);
    sound?.tick(() => director.snapshot());
  });
}

boot().catch((err: unknown) => {
  console.error('[claude-room] failed to start', err);
  document.body.textContent = 'Claude Room could not start. Your browser needs WebGL or WebGPU.';
});
