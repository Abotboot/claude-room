import type { Cue } from './cues';
import { barChord, LOFI_BAR_SEC } from './lofi';

/** Loudness of the pad relative to the effects; it should sit well under them. */
const PAD_LEVEL = 0.5;
const PAD_VOICE_GAIN = 0.018;

type Ctor = typeof AudioContext;

/** Small synthesized sounds via Web Audio. No audio files, so nothing to license or download. */
export class Synth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private padBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private padTimer: ReturnType<typeof setTimeout> | null = null;
  private padBar = 0;
  private volume = 0.5;

  /** Create (or wake) the audio context. Call from a user gesture where possible. */
  wake(): void {
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  }

  sleep(): void {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => undefined);
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  play(cue: Cue): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master) return;
    const t = ctx.currentTime + 0.005;
    if (cue === 'type') this.tick(ctx, t);
    else if (cue === 'step') this.tone(ctx, t, 'triangle', 95 + Math.random() * 20, 0.05, 0.035);
    else if (cue === 'ding') {
      this.tone(ctx, t, 'sine', 659.25, 0.35, 0.12);
      this.tone(ctx, t + 0.14, 'sine', 880, 0.5, 0.12);
    } else if (cue === 'bell') {
      this.tone(ctx, t, 'sine', 1046.5, 1.4, 0.1);
      this.tone(ctx, t, 'sine', 2093, 0.7, 0.03);
      this.tone(ctx, t + 0.02, 'sine', 1568, 1.0, 0.04);
    } else if (cue === 'deskbell') {
      // Two quick taps on a counter bell.
      for (const at of [t, t + 0.16]) {
        this.tone(ctx, at, 'sine', 1975.5, 0.6, 0.08);
        this.tone(ctx, at, 'sine', 3951, 0.25, 0.02);
      }
    } else if (cue === 'cheer') this.cheer(ctx, t);
    else this.buzz(ctx, t);
  }

  /** A short "yay": a rising little arpeggio over a soft burst of noise, like a few claps. */
  private cheer(ctx: AudioContext, t: number): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(ctx, t + 0.35 + i * 0.07, 'triangle', f, 0.4, 0.05),
    );
    if (!this.noise) return;
    for (let i = 0; i < 5; i++) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400 + i * 300;
      const g = ctx.createGain();
      const at = t + 0.3 + i * 0.09;
      g.gain.setValueAtTime(0.06, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
      src
        .connect(bp)
        .connect(g)
        .connect(this.master as GainNode);
      src.start(at, i * 0.1, 0.08);
    }
  }

  startPad(): void {
    if (this.padTimer !== null) return;
    const ctx = this.ensure();
    if (!ctx || !this.padBus) return;
    this.padBus.gain.setTargetAtTime(PAD_LEVEL, ctx.currentTime, 0.8);
    const loop = () => {
      if (this.ctx && this.ctx.state === 'running') this.padChord(this.ctx, this.padBar++);
      this.padTimer = setTimeout(loop, LOFI_BAR_SEC * 1000);
    };
    loop();
  }

  stopPad(): void {
    if (this.padTimer !== null) clearTimeout(this.padTimer);
    this.padTimer = null;
    if (this.ctx && this.padBus) this.padBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC: Ctor | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
    if (!AC) return null;
    try {
      const ctx = new AC();
      const master = ctx.createGain();
      master.gain.value = this.volume;
      master.connect(ctx.destination);
      const padBus = ctx.createGain();
      padBus.gain.value = 0;
      padBus.connect(master);
      this.ctx = ctx;
      this.master = master;
      this.padBus = padBus;
      this.noise = makeNoise(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private tone(
    ctx: AudioContext,
    t: number,
    type: OscillatorType,
    freq: number,
    dur: number,
    peak: number,
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master as GainNode);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** A soft key click: a few ms of band-passed noise. */
  private tick(ctx: AudioContext, t: number): void {
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200 + Math.random() * 1400;
    bp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    src
      .connect(bp)
      .connect(g)
      .connect(this.master as GainNode);
    src.start(t, Math.random() * 0.5, 0.04);
  }

  /** A low, short, muffled buzz for errors. */
  private buzz(ctx: AudioContext, t: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 92;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.02);
    g.gain.setValueAtTime(0.07, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    osc
      .connect(lp)
      .connect(g)
      .connect(this.master as GainNode);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  /** One bar of the pad: detuned triangles through a warm low-pass, slow attack and release. */
  private padChord(ctx: AudioContext, bar: number): void {
    const t = ctx.currentTime + 0.05;
    const end = t + LOFI_BAR_SEC + 1.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(this.padBus as GainNode);
    for (const freq of barChord(bar)) {
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(PAD_VOICE_GAIN, t + 1.4);
        g.gain.setValueAtTime(PAD_VOICE_GAIN, t + LOFI_BAR_SEC - 0.4);
        g.gain.linearRampToValueAtTime(0, end);
        osc.connect(g).connect(lp);
        osc.start(t);
        osc.stop(end + 0.05);
      }
    }
  }
}

function makeNoise(ctx: AudioContext): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}
