import { emptyConfig, withGames, type RoomConfig } from '../../../src/shared/config';
import type { PageDeps, RunningGames } from '../games/types';
import { chunkFailureText, loadChunk } from '../net/lazy';

export interface GamesMountDeps {
  /** Phones and the stream overlay never get games. */
  readonly allowed: boolean;
  readonly save: (config: RoomConfig) => Promise<RoomConfig>;
  /** What the games need from the page, asked once they are loaded. */
  readonly page: () => PageDeps;
}

export interface MountedGames {
  setConfig(config: RoomConfig): void;
  /** Opens the shop, or null while games are off or still loading. */
  shop(): (() => void) | null;
  /** Opens the arcade, or null while games are off or still loading. */
  arcade(): (() => void) | null;
  /** Opens today's puzzle, or null while games are off or still loading. */
  puzzle(): (() => void) | null;
  /** Privacy mode was turned on or off: open game cards follow it. */
  privacyChanged(): void;
}

const $ = (id: string) => document.getElementById(id);

const STATUS = {
  off: 'Off.',
  loading: 'Downloading games…',
  on: 'On. The shop counter stands by the left wall.',
} as const;

/**
 * The games add-on switch. Off by default: no game code is downloaded or runs until the
 * office's config says so. Then one dynamic import (web/src/games/index.ts) brings it all in;
 * turning it off stops every game timer and takes everything out of the office.
 */
export function mountGames(d: GamesMountDeps): MountedGames {
  const button = $('settings-games');
  const status = $('settings-games-status');
  for (const id of ['settings-sec-games', 'settings-games-box', 'settings-nav-games', 'menu-games'])
    if (!d.allowed) $(id)?.setAttribute('hidden', '');
  let config = emptyConfig();
  let running: RunningGames | null = null;
  let wanted = false;
  let seq = 0;
  /** Turned on here (not just found on): the download is said in a note too. */
  let asked = false;

  const say = (text: string) => {
    if (status) status.textContent = text;
  };
  const render = () => {
    button?.setAttribute('aria-pressed', String(wanted));
    if (button) button.textContent = wanted ? 'On' : 'Off';
  };
  const start = async (mine: number) => {
    say(STATUS.loading);
    if (asked) d.page().toast(STATUS.loading);
    try {
      const games = await loadChunk(() => import('../games/index'));
      if (mine !== seq) return;
      running = games.startGames({ ...d.page(), config: () => config, save: d.save });
      say(STATUS.on);
    } catch (err) {
      if (mine !== seq) return;
      const text = chunkFailureText(err, 'get the games', 'Could not download the games.');
      say(text);
      if (asked) d.page().toast(text);
    }
  };
  const apply = (on: boolean) => {
    if (on === wanted) return;
    wanted = on;
    const mine = ++seq;
    render();
    if (on) return void start(mine);
    running?.stop();
    running = null;
    say(STATUS.off);
  };

  button?.addEventListener('click', () => {
    asked = !wanted;
    const next = withGames(config, !wanted);
    d.save(next).catch(() => d.page().toast('Could not save the games switch. Try again.'));
  });
  return {
    setConfig(next) {
      config = next;
      running?.setConfig(next);
      apply(d.allowed && next.games === true);
    },
    shop: () => running?.openShop ?? null,
    arcade: () => running?.openArcade ?? null,
    puzzle: () => running?.openPuzzle ?? null,
    privacyChanged: () => running?.privacyChanged(),
  };
}
