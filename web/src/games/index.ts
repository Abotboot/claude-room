/**
 * The games add-on, loaded on demand (one dynamic import from web/src/ui/mountGames.ts) once
 * Settings > Games is on. Nothing in here is part of the main page bundle. Every game starts
 * here and stops with stop(): no game timer or piece outlives the switch.
 */
import { withBugHunt, type RoomConfig } from '../../../src/shared/config';
import './games.css';
import { ArcadeCabinet } from './ArcadeCabinet';
import { BugHunt } from './BugHunt';
import { mountBugSwitch } from './bug-switch';
import { DailyPuzzle } from './puzzle/DailyPuzzle';
import { Shop } from './Shop';
import type { GamesDeps, RunningGames } from './types';

/** Bug Hunt needs the office's own events: not in the demo or on a wall display. */
const huntable = (deps: GamesDeps): boolean => !deps.demo && !deps.readOnly;

export function startGames(deps: GamesDeps): RunningGames {
  const shop = new Shop(deps);
  const arcade = new ArcadeCabinet(deps);
  // A wall display only looks: no puzzle to answer there.
  const puzzle = deps.readOnly
    ? null
    : new DailyPuzzle({ ...deps, onCoins: (v) => shop.setView(v) });
  let hunt: BugHunt | null = null;
  const bugsOn = (c: RoomConfig) => c.bugHunt !== false;
  const toggle = huntable(deps)
    ? mountBugSwitch(() => {
        const next = withBugHunt(deps.config(), !bugsOn(deps.config()));
        deps.save(next).catch(() => deps.toast('Could not save the bug hunt switch. Try again.'));
      })
    : null;
  const apply = (c: RoomConfig) => {
    const on = huntable(deps) && bugsOn(c);
    toggle?.render(on);
    if (on && !hunt) hunt = new BugHunt({ ...deps, onCoins: (v) => shop.setView(v) });
    if (!on && hunt) {
      hunt.stop();
      hunt = null;
    }
  };
  apply(deps.config());
  return {
    stop: () => {
      hunt?.stop();
      hunt = null;
      toggle?.remove();
      shop.stop();
      arcade.stop();
      puzzle?.stop();
    },
    openShop: () => shop.open(),
    openArcade: () => void arcade.open(),
    openPuzzle: puzzle ? () => puzzle.open() : null,
    setConfig: apply,
    privacyChanged: () => hunt?.privacyChanged(),
  };
}
