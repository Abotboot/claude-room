import { Application, Container } from 'pixi.js';
import { applySavedPageTheme } from '../look/PageLook';
import { MoodFilter } from '../look/mood-filter';
import { Office } from '../scene/Office';
import { Rain } from '../scene/Rain';
import { RoomDecor } from '../scene/RoomDecor';
import { Visitors } from '../scene/Visitors';
import { Whiteboard } from '../scene/Whiteboard';
import { LAYOUT, walkableGrid } from '../scene/layout';
import { C } from '../scene/palette';
import { loadSprites, type SpriteSet } from '../scene/sprites';
import { collectStaleTextKeys } from '../scene/text-gc';
import { applyViewMode } from '../ui/kiosk';
import { phoneView } from '../ui/phone';
import { loadChoice, resolveTheme } from '../ui/theme';
import { parseViewMode } from '../ui/viewMode';
import type { Page, Stage } from './context';

/** Reads the URL, applies the saved page theme and the view mode (kiosk, overlay, phone). */
export function readPage(): Page {
  const host = document.getElementById('canvas') as HTMLElement;
  applySavedPageTheme();
  const params = new URLSearchParams(location.search);
  const view = parseViewMode(location.search);
  applyViewMode(view);
  const phone = phoneView(location.hostname, location.search);
  document.body.classList.toggle('phone', phone.phone);
  const stage = host.closest<HTMLElement>('.stage') ?? document.body;
  return { params, view, phone, demo: params.has('demo'), host, stage };
}

async function startApp(page: Page): Promise<{ app: Application; sprites: SpriteSet }> {
  const app = new Application();
  const [sprites] = await Promise.all([
    // Only the time of day the page opens on is loaded now; the others when first shown.
    loadSprites(resolveTheme(loadChoice(), false)),
    document.fonts.load("14px 'Pixelify Sans'").catch(() => []),
    app.init({
      background: C.bg,
      backgroundAlpha: page.view.overlay ? 0 : 1,
      resizeTo: page.host,
      antialias: false,
      roundPixels: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    }),
  ]);
  page.host.appendChild(app.canvas);
  collectStaleTextKeys(app.renderer);
  return { app, sprites };
}

/** The Pixi app and the office's layers, in their drawing order. */
export async function createStage(page: Page): Promise<Stage> {
  const { app, sprites } = await startApp(page);
  const { params, view } = page;
  const world = new Container();
  const office = new Office(sprites);
  const whiteboard = new Whiteboard();
  const actors = new Container();
  actors.sortableChildren = true;
  const bubbles = new Container();
  // The stream overlay shows only characters and bubbles, so the whiteboard stays out of it.
  const decor = new RoomDecor();
  const rain = new Rain(params.has('rain'));
  const visitors = new Visitors(
    actors,
    sprites.visitors,
    walkableGrid(LAYOUT),
    params.has('visitors'),
  );
  // The scene (room and people) takes the colour mood as one filter; bubbles stay true colour.
  const scene = new Container();
  scene.addChild(
    office,
    ...(view.overlay ? [] : [visitors.outside, rain, decor, whiteboard]),
    actors,
  );
  world.addChild(scene, bubbles);
  app.stage.addChild(world);
  const mood = new MoodFilter(scene);
  return {
    app,
    sprites,
    world,
    office,
    whiteboard,
    actors,
    bubbles,
    decor,
    rain,
    visitors,
    scene,
    mood,
  };
}
