import type { RoomState } from '../../../src/shared/state';
import {
  emptyLimiter,
  frameCues,
  stateCues,
  tryCue,
  type CharView,
  type Cue,
  type Limiter,
} from './cues';
import type { SoundPrefs } from './prefs';
import { Synth } from './synth';

/** Turns room changes and on-screen motion into sounds, honouring the viewer's prefs. */
export class SoundBoard {
  private readonly synth = new Synth();
  private limiter: Limiter = emptyLimiter;
  private prev: RoomState | null = null;
  private prefs: SoundPrefs;

  constructor(prefs: SoundPrefs) {
    this.prefs = prefs;
    this.synth.setVolume(prefs.volume);
    document.addEventListener('visibilitychange', () => this.applyPower());
    // Browsers only start audio after a gesture; resume on the first one if sound was left on.
    const unlock = () => {
      if (this.prefs.enabled) this.applyPower();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  /** Apply new prefs. Call from the click handler so the browser lets audio start. */
  setPrefs(prefs: SoundPrefs): void {
    this.prefs = prefs;
    this.synth.setVolume(prefs.volume);
    this.applyPower();
  }

  onState(state: RoomState): void {
    const cues = stateCues(this.prev, state);
    this.prev = state;
    if (!this.audible) return;
    const now = performance.now();
    for (const cue of cues) {
      const r = tryCue(this.limiter, cue, now);
      this.limiter = r.limiter;
      if (r.ok) this.synth.play(cue);
    }
  }

  /** One sound for a surprise, when sound is on (rate-limited like the others). */
  cue(cue: Cue): void {
    if (!this.audible) return;
    const r = tryCue(this.limiter, cue, performance.now());
    this.limiter = r.limiter;
    if (r.ok) this.synth.play(cue);
  }

  /** A game sound, when sound is on (the games pace their own). */
  blip(cue: Cue): void {
    if (this.audible) this.synth.play(cue);
  }

  tick(chars: () => readonly CharView[]): void {
    if (!this.audible) return;
    const r = frameCues(chars(), this.limiter, performance.now());
    this.limiter = r.limiter;
    for (const cue of r.cues) this.synth.play(cue);
  }

  private get audible(): boolean {
    return this.prefs.enabled && !document.hidden;
  }

  private applyPower(): void {
    if (!this.audible) {
      this.synth.stopPad();
      this.synth.sleep();
      return;
    }
    this.synth.wake();
    if (this.prefs.lofi) this.synth.startPad();
    else this.synth.stopPad();
  }
}
