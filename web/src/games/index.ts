/**
 * The games add-on, loaded on demand (one dynamic import from web/src/ui/mountGames.ts) once
 * Settings > Games is on. Nothing in here is part of the main page bundle. Every game starts
 * here and stops with stop(): no game timer or piece outlives the switch.
 */
import './games.css';
import { Shop } from './Shop';
import type { GamesDeps, RunningGames } from './types';

export function startGames(deps: GamesDeps): RunningGames {
  const shop = new Shop(deps);
  return {
    stop: () => shop.stop(),
    openShop: () => shop.open(),
  };
}
