import { Application, Container } from 'pixi.js';
import { startDemo } from './net/demo';
import { connectLive, type FeedHandlers } from './net/socket';
import { Director } from './scene/Director';
import { LAYOUT } from './scene/layout';
import { Office } from './scene/Office';
import { C } from './scene/palette';
import { Sidebar } from './ui/sidebar';

async function boot(): Promise<void> {
  const host = document.getElementById('canvas') as HTMLElement;
  const app = new Application();
  await app.init({
    background: C.bg,
    resizeTo: host,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  host.appendChild(app.canvas);

  const world = new Container();
  const office = new Office();
  const actors = new Container();
  actors.sortableChildren = true;
  office.furniture.sortableChildren = true;
  world.addChild(office, actors);
  app.stage.addChild(world);

  const worldW = LAYOUT.cols * LAYOUT.tile;
  const worldH = LAYOUT.rows * LAYOUT.tile;
  const fit = () => {
    const scale = Math.min(app.screen.width / worldW, app.screen.height / worldH) * 0.98;
    world.scale.set(scale);
    world.position.set(
      (app.screen.width - worldW * scale) / 2,
      (app.screen.height - worldH * scale) / 2,
    );
  };
  app.renderer.on('resize', fit);
  fit();

  const director = new Director(actors, office);
  const sidebar = new Sidebar();
  const handlers: FeedHandlers = {
    onState: (s) => {
      director.sync(s);
      sidebar.setState(s);
    },
    onLog: (entries) => sidebar.addLog(entries),
    onStatus: (s) => sidebar.setStatus(s),
  };

  const demo = new URLSearchParams(location.search).has('demo');
  if (demo) startDemo(handlers);
  else connectLive(handlers);

  app.ticker.add((t) => {
    office.update(t.deltaMS);
    director.update(t.deltaMS);
  });
}

boot().catch((err) => {
  console.error('[claude-room] failed to start', err);
  document.body.textContent = 'Claude Room could not start: your browser needs WebGL or WebGPU.';
});
