import { Application, Container } from 'pixi.js';
import { SoundBoard } from './audio/SoundBoard';
import { startDemo } from './net/demo';
import { connectLive, type FeedHandlers } from './net/socket';
import { Director } from './scene/Director';
import { LAYOUT } from './scene/layout';
import { Office } from './scene/Office';
import { C } from './scene/palette';
import { loadSprites } from './scene/sprites';
import { Sidebar } from './ui/sidebar';
import { bindSoundControls } from './ui/soundControls';
import { bindThemeButtons } from './ui/theme';

async function boot(): Promise<void> {
  const host = document.getElementById('canvas') as HTMLElement;
  const app = new Application();
  const [sprites] = await Promise.all([
    loadSprites(),
    document.fonts.load("14px 'Pixelify Sans'").catch(() => []),
    app.init({
      background: C.bg,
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
  const sidebar = new Sidebar();
  bindThemeButtons((theme) => office.setTheme(theme));
  let sound: SoundBoard | null = null;
  const prefs = bindSoundControls((p) => sound?.setPrefs(p));
  sound = new SoundBoard(prefs);
  const handlers: FeedHandlers = {
    onState: (s) => {
      director.sync(s);
      sidebar.setState(s);
      sound?.onState(s);
    },
    onLog: (entries) => sidebar.addLog(entries),
    onStatus: (s) => sidebar.setStatus(s),
  };

  const params = new URLSearchParams(location.search);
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
