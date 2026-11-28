import { Application, Container } from 'pixi.js';
import { startDemo } from './net/demo';
import { connectLive, type FeedHandlers } from './net/socket';
import type { RoomState } from '../../src/shared/state';
import { Director } from './scene/Director';
import { LAYOUT } from './scene/layout';
import { Office } from './scene/Office';
import { C } from './scene/palette';
import { ALL_ROOMS, resolveRoom, roomSummaries, roomView, type RoomView } from './scene/rooms';
import { loadSprites } from './scene/sprites';
import { loadRoom, saveRoom } from './ui/room-choice';
import { RoomPicker } from './ui/rooms';
import { Sidebar } from './ui/sidebar';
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
  const rooms = createRooms(director, sidebar);
  const handlers: FeedHandlers = {
    onState: (s) => rooms.show(s),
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
  });
}

/** Keeps the selected room and feeds the scene and sidebar a room-filtered view. */
function createRooms(director: Director, sidebar: Sidebar) {
  const storage = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  const saved = storage();
  let selected = saved ? loadRoom(saved) : ALL_ROOMS;
  let last: RoomState | null = null;
  let view: RoomView | undefined;
  const show = (state: RoomState): void => {
    last = state;
    const room = resolveRoom(state, selected);
    // A room that emptied falls back to All for good, so it doesn't jump back later.
    if (Object.keys(state.agents).length > 0) selected = room;
    if (view && view.room !== room) director.reset();
    view = roomView(state, room, view);
    director.sync(view.state, view.guests);
    sidebar.setState(state, view);
    picker.render(roomSummaries(state), room);
  };
  const picker = new RoomPicker((room) => {
    selected = room;
    const store = storage();
    if (store) saveRoom(store, room);
    if (last) show(last);
  });
  return { show };
}

boot().catch((err: unknown) => {
  console.error('[claude-room] failed to start', err);
  document.body.textContent = 'Claude Room could not start. Your browser needs WebGL or WebGPU.';
});
