import { Application, Container } from 'pixi.js';
import { startDemo } from './net/demo';
import { connectLive, type FeedHandlers } from './net/socket';
import type { RoomState } from '../../src/shared/state';
import { Director } from './scene/Director';
import { LAYOUT } from './scene/layout';
import { Office } from './scene/Office';
import { Whiteboard } from './scene/Whiteboard';
import { C } from './scene/palette';
import { loadSprites } from './scene/sprites';
import { Selection, taskAgent, wallAgent } from './ui/selection';
import { Sidebar } from './ui/sidebar';
import { TasksPanel } from './ui/tasks';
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
  const whiteboard = new Whiteboard();
  const actors = new Container();
  actors.sortableChildren = true;
  const bubbles = new Container();
  world.addChild(office, whiteboard, actors, bubbles);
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

  const selection = new Selection();
  const pick = (id: string) => selection.toggle(id);
  const director = new Director(actors, bubbles, office, sprites, pick);
  const sidebar = new Sidebar(pick);
  const tasks = new TasksPanel();
  let latest: RoomState | null = null;
  const showTasks = () => {
    if (!latest) return;
    if (selection.id && !(selection.id in latest.agents)) selection.set(null);
    const owner = taskAgent(latest, selection.id);
    const wall = wallAgent(latest, selection.id);
    whiteboard.show(wall?.id ?? null, wall?.todos ?? []);
    tasks.render(owner, owner !== null && owner.id === selection.id);
  };
  selection.subscribe((id) => {
    director.select(id);
    sidebar.setSelected(id);
    showTasks();
  });
  bindThemeButtons((theme) => office.setTheme(theme));
  const handlers: FeedHandlers = {
    onState: (s) => {
      latest = s;
      director.sync(s);
      sidebar.setState(s);
      showTasks();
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
    whiteboard.update(t.deltaMS);
    director.update(t.deltaMS);
  });
}

boot().catch((err: unknown) => {
  console.error('[claude-room] failed to start', err);
  document.body.textContent = 'Claude Room could not start. Your browser needs WebGL or WebGPU.';
});
