/**
 * Coffee talk switch (Settings, Office): agents on a break swap a line about their real work.
 * Remembered in this browser. The page says where the lines come from and when to hold back.
 */
import type { LogEntry } from '../../../src/shared/log';
import type { CoffeeTalk } from '../scene/CoffeeTalk';
import { loadCoffeeTalk, saveCoffeeTalk } from './local-prefs';
import { bindSwitch } from './switches';

export interface CoffeeTalkDeps {
  /** The raw live log (never the privacy copy: the lines are built from facts, not text). */
  readonly log: () => readonly LogEntry[];
  /** Privacy or a public screen: chit-chat only. */
  readonly hidden: () => boolean;
  /** False while replaying the past, or on a phone. */
  readonly live: () => boolean;
}

export function mountCoffeeTalk(talk: CoffeeTalk, deps: CoffeeTalkDeps): void {
  let on = loadCoffeeTalk();
  bindSwitch('settings-coffee-talk', on, (next) => {
    on = next;
    saveCoffeeTalk(next);
  });
  talk.setSource({
    log: deps.log,
    hidden: deps.hidden,
    enabled: () => on && deps.live(),
  });
}
