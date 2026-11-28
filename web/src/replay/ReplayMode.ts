import type { RoomEvent } from '../../../src/shared/events';
import type { LogEntry } from '../../../src/shared/log';
import {
  advanceReplay,
  logUntil,
  markersOf,
  replayStartAt,
  startReplay,
  type ReplayCursor,
} from '../../../src/shared/replay';
import type { RoomState } from '../../../src/shared/state';
import {
  advanceClock,
  createClock,
  formatClock,
  fraction,
  seekClock,
  setSpeed,
  togglePlay,
  type ReplayClock,
} from './clock';
import { HISTORY_MS, loadHistory } from './history';

const LOG_LIMIT = 200;
const SCRUB_MAX = 1000;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export interface ReplayView {
  showState(state: RoomState, now: number): void;
  showLog(entries: LogEntry[]): void;
  /** Called when replay ends so the live view can be restored. */
  restoreLive(): void;
}

/**
 * Replay mode: loads stored events and runs the same reducer over them as the clock moves.
 * Calm by default: it starts paused at the beginning of the window at 1x.
 */
export class ReplayMode {
  private events: readonly RoomEvent[] = [];
  private clock: ReplayClock | null = null;
  private cursor: ReplayCursor = startReplay();
  private shownAt = Number.NaN;
  private lastLogIndex = -1;
  active = false;

  /** Whether the replay clock is running (for the recorder). */
  get playing(): boolean {
    return this.active && (this.clock?.playing ?? false);
  }

  constructor(private readonly view: ReplayView) {
    $('replay-toggle').addEventListener('click', () => void this.toggle());
    $('replay-play').addEventListener('click', () => this.change(togglePlay));
    document
      .querySelectorAll<HTMLButtonElement>('[data-speed]')
      .forEach((b) =>
        b.addEventListener('click', () => this.change((c) => setSpeed(c, Number(b.dataset.speed)))),
      );
    $<HTMLInputElement>('replay-scrub').addEventListener('input', (e) => {
      const f = Number((e.target as HTMLInputElement).value) / SCRUB_MAX;
      this.change((c) => seekClock(c, c.from + f * (c.to - c.from)));
    });
  }

  async toggle(): Promise<void> {
    if (this.active) this.exit();
    else await this.enter();
  }

  async enter(): Promise<void> {
    this.active = true;
    $('replay-toggle').setAttribute('aria-pressed', 'true');
    $('replay').hidden = false;
    $('replay').closest('.stage')?.classList.add('replaying');
    this.note('Loading history…');
    const to = Date.now();
    const from = to - HISTORY_MS;
    let problem = '';
    try {
      this.events = await loadHistory(from, to);
    } catch (err) {
      this.events = [];
      problem = (err as Error).message;
    }
    if (!this.active) return;
    const first = replayStartAt(this.events, from);
    this.cursor = startReplay();
    this.lastLogIndex = -1;
    this.shownAt = Number.NaN;
    this.clock = createClock(first, to);
    this.drawMarkers(this.clock);
    const empty = this.events.length === 0 ? 'Nothing recorded in the last 24 hours' : '';
    this.note(problem || empty);
    this.update(this.clock);
  }

  exit(): void {
    this.active = false;
    this.clock = null;
    this.events = [];
    $('replay-toggle').setAttribute('aria-pressed', 'false');
    $('replay').hidden = true;
    $('replay').closest('.stage')?.classList.remove('replaying');
    this.view.restoreLive();
  }

  /** Called every frame with the real elapsed time. */
  frame(dtMs: number): void {
    if (this.active && this.clock?.playing) this.update(advanceClock(this.clock, dtMs));
  }

  /** Applies a clock change; ignored while history is still loading. */
  private change(f: (c: ReplayClock) => ReplayClock): void {
    if (this.clock) this.update(f(this.clock));
  }

  private update(c: ReplayClock): void {
    this.clock = c;
    const play = $('replay-play');
    play.textContent = c.playing ? 'Pause' : 'Play';
    play.setAttribute('aria-label', c.playing ? 'Pause' : 'Play');
    document
      .querySelectorAll<HTMLButtonElement>('[data-speed]')
      .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === c.speed)));
    const scrub = $<HTMLInputElement>('replay-scrub');
    scrub.value = String(Math.round(fraction(c, c.at) * SCRUB_MAX));
    scrub.setAttribute('aria-valuetext', formatClock(c.at));
    $('replay-time').textContent = formatClock(c.at);
    this.render(c.at);
  }

  private render(t: number): void {
    // Whole-second steps are enough for the scene and avoid redoing work every frame.
    const at = Math.floor(t / 1000) * 1000;
    if (at === this.shownAt) return;
    this.shownAt = at;
    this.cursor = advanceReplay(this.cursor, this.events, at);
    this.view.showState(this.cursor.state, at);
    if (this.cursor.index !== this.lastLogIndex) {
      this.lastLogIndex = this.cursor.index;
      this.view.showLog(logUntil(this.events, at, LOG_LIMIT));
    }
  }

  private drawMarkers(c: ReplayClock): void {
    $('replay-markers').replaceChildren(
      ...markersOf(this.events).map((m) => {
        const i = document.createElement('i');
        i.className = m.kind;
        i.style.left = `${(fraction(c, m.at) * 100).toFixed(2)}%`;
        return i;
      }),
    );
  }

  private note(text: string): void {
    $('replay-note').textContent = text;
  }
}
