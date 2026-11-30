// Pixi's no-eval build: the page's content security policy forbids eval and new Function.
import 'pixi.js/unsafe-eval';
import { wireAway, wirePalette } from './boot/away';
import { wireConfig } from './boot/config';
import { emptyLate, initialState, type Base } from './boot/context';
import { wireDesk } from './boot/desk';
import { feedHandlers, wireSurprises } from './boot/feed';
import { wireItems } from './boot/items';
import { wireLevel, wireLook, wireRooms } from './boot/look';
import { wirePanels, wireTasks } from './boot/panels';
import { wireExtras, wirePeople, wireProps } from './boot/people';
import { startFeed, startTicker, wirePacer, wireTestHook } from './boot/run';
import { wireShown, wireStats } from './boot/show';
import { wireApprovals, wireSide, wireWorlds } from './boot/side';
import { createStage, readPage } from './boot/stage';
import { wirePrivacy, wireRecorder, wireReplay, wireSwitches } from './boot/toggles';

/**
 * Builds the office page. Each wiring step lives in ./boot; they run in this order because
 * later parts read earlier ones (and a few earlier ones call back into later ones via `late`).
 */
async function boot(): Promise<void> {
  const page = readPage();
  const st = await createStage(page);
  const b: Base = { page, st, s: initialState(page, st.sprites.firstTheme), late: emptyLate() };
  const props = wireProps(b);
  const people = wirePeople(b);
  const applyExtras = wireExtras(b, people.director);
  const side = wireSide(b, people.select);
  const { director } = people;
  const worlds = wireWorlds(
    b,
    { director, sidebar: side.sidebar, github: props.github },
    applyExtras,
  );
  const refreshApprovals = wireApprovals(b, { director, ...side });
  const panels = wirePanels(b, people, side);
  const showTasks = wireTasks(b, people, side, panels);
  const look = wireLook(b, people, props, panels, worlds);
  wireLevel(b, people, panels, worlds);
  const rooms = wireRooms(b, people, side, look.officeLook, showTasks);
  const stats = wireStats(b, panels);
  const shown = wireShown(b, { people, side, look, rooms });
  wireDesk(b, people, props, panels, shown);
  const toggles = { people, side, panels, stats, shown, showTasks, refreshApprovals };
  const sound = wirePrivacy(b, toggles);
  wireSwitches(b, toggles);
  const replay = wireReplay(b, toggles, applyExtras);
  const recorder = wireRecorder(b, toggles, replay);
  const config = wireConfig(b, { people, side, panels, shown, rooms, worlds });
  const parts = { people, props, side, panels, look, stats, shown, worlds, replay };
  wireItems(b, parts);
  wireAway(b, parts);
  wirePalette(b, parts, config);
  const surprises = wireSurprises(b, parts, sound);
  const handlers = surprises.wrap(feedHandlers(b, parts, config, refreshApprovals));
  const run = { people, props, worlds, replay, recorder, config, surprises };
  const pacer = wirePacer(b, run);
  wireTestHook(b, run, pacer);
  startFeed(b, replay, handlers);
  startTicker(b, run, pacer);
}

boot().catch((err: unknown) => {
  console.error('[claude-room] failed to start', err);
  document.body.textContent = 'Claude Room could not start. Your browser needs WebGL or WebGPU.';
});
