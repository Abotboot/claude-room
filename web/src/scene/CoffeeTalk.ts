/**
 * Coffee talk on screen: two agents on a break swap a speech bubble each, built from what
 * they really did (see coffee-facts.ts and coffee-lines.ts). One exchange at a time.
 */
import type { LogEntry } from '../../../src/shared/log';
import { talkFacts } from './coffee-facts';
import { exchange } from './coffee-lines';
import { nextPair, pairKey, prune, seedOf, type Talker } from './coffee-talk';

/** How long each line stays up. */
export const LINE_MS = 4_000;
/** How often the room is checked for a new pair. */
const LOOK_MS = 1_000;

/** What the runner needs of a character. */
export interface TalkActor extends Omit<Talker, 'id'> {
  readonly bubble: { setSpeech(text: string | null): void };
}

/** Where the lines come from; set by the page (no source: nobody talks). */
export interface TalkSource {
  /** The raw log, newest last. */
  readonly log: () => readonly LogEntry[];
  /** Privacy (or a public screen): only chit-chat, nothing taken from the agents' work. */
  readonly hidden: () => boolean;
  /** Off in settings, on phones or while replaying. */
  readonly enabled: () => boolean;
}

interface Running {
  readonly ids: readonly [string, string];
  readonly lines: readonly [string, string];
  /** Made while privacy was on (chit-chat only). Real lines end the moment privacy turns on. */
  readonly hidden: boolean;
  elapsed: number;
}

export class CoffeeTalk {
  private source: TalkSource | null = null;
  private lastTalk = new Map<string, number>();
  private running: Running | null = null;
  private sinceLook = 0;

  setSource(source: TalkSource): void {
    this.source = source;
  }

  /** Moves the exchange on; call every frame with every character in the room. */
  update(dtMs: number, actors: ReadonlyMap<string, TalkActor>, now = Date.now()): void {
    if (this.running) return this.step(dtMs, actors);
    this.sinceLook += dtMs;
    if (this.sinceLook < LOOK_MS) return;
    this.sinceLook = 0;
    if (!this.source?.enabled()) return;
    this.start(actors, now);
  }

  /** Stop any exchange at once (switched off, privacy turned on, room changed). */
  stop(actors: ReadonlyMap<string, TalkActor>): void {
    for (const id of this.running?.ids ?? []) actors.get(id)?.bubble.setSpeech(null);
    this.running = null;
  }

  /** The line on show now, for tests. */
  get current(): { id: string; text: string } | null {
    const r = this.running;
    if (!r) return null;
    const i = r.elapsed < LINE_MS ? 0 : 1;
    return { id: r.ids[i], text: r.lines[i] };
  }

  private start(actors: ReadonlyMap<string, TalkActor>, now: number): void {
    const source = this.source;
    if (!source) return;
    // Characters keep `walking` and `dwellMs` as getters: copy them by name, never spread.
    const talkers: Talker[] = [...actors].map(([id, a]) => ({
      id,
      point: a.point,
      pose: a.pose,
      walking: a.walking,
      dwellMs: a.dwellMs,
      helper: a.helper,
    }));
    this.lastTalk = prune(this.lastTalk, now);
    const pair = nextPair(talkers, this.lastTalk, now);
    if (!pair) return;
    const hidden = source.hidden();
    const log = hidden ? [] : source.log();
    const facts = (id: string) => (hidden ? null : talkFacts(log, id, now));
    const seed = seedOf(`${pairKey(...pair)}:${Math.floor(now / 60_000)}`);
    const talk = exchange(facts(pair[0]), facts(pair[1]), seed);
    const ids = talk.opener === 0 ? pair : ([pair[1], pair[0]] as const);
    this.lastTalk = new Map(this.lastTalk).set(pairKey(...pair), now);
    this.running = { ids, lines: talk.lines, hidden, elapsed: 0 };
    actors.get(ids[0])?.bubble.setSpeech(talk.lines[0]);
  }

  private step(dtMs: number, actors: ReadonlyMap<string, TalkActor>): void {
    const r = this.running;
    if (!r) return;
    const [a, b] = r.ids.map((id) => actors.get(id));
    // Someone left the break (back to work, or out of the room): the talk ends there.
    const source = this.source;
    const gone = !a || !b || a.walking || b.walking || !source?.enabled();
    const nowHidden = !r.hidden && (source?.hidden() ?? true);
    const before = r.elapsed;
    r.elapsed += dtMs;
    if (gone || nowHidden || r.elapsed >= LINE_MS * 2) return this.stop(actors);
    if (before < LINE_MS && r.elapsed >= LINE_MS) {
      a.bubble.setSpeech(null);
      b.bubble.setSpeech(r.lines[1]);
    }
  }
}
