import type { RoomState } from '../../../src/shared/state';

/** Every sound the office can make. */
export type Cue = 'type' | 'step' | 'ding' | 'bell' | 'buzz' | 'deskbell' | 'cheer';

/** Minimum time between two cues of the same kind, so busy offices stay calm. */
export const CUE_GAP_MS: Readonly<Record<Cue, number>> = {
  type: 110,
  step: 260,
  ding: 600,
  bell: 900,
  buzz: 1_200,
  deskbell: 2_000,
  cheer: 4_000,
};

/** Extra random wait between typing ticks, so they sound like keys rather than a metronome. */
const TYPE_JITTER_MS = 160;

/** When each cue kind may next play. Never mutated; every update returns a new object. */
export type Limiter = Readonly<Partial<Record<Cue, number>>>;
export const emptyLimiter: Limiter = Object.freeze({});

export function tryCue(
  limiter: Limiter,
  cue: Cue,
  now: number,
  extraGapMs = 0,
): { ok: boolean; limiter: Limiter } {
  const nextAt = limiter[cue];
  if (nextAt !== undefined && now < nextAt) return { ok: false, limiter };
  return { ok: true, limiter: { ...limiter, [cue]: now + CUE_GAP_MS[cue] + extraGapMs } };
}

/** Cues for things that just happened: someone joined the boss queue, finished or failed. */
export function stateCues(prev: RoomState | null, next: RoomState): Cue[] {
  if (!prev) return [];
  const cues = new Set<Cue>();
  if (next.bossQueue.some((id) => !prev.bossQueue.includes(id))) cues.add('ding');
  for (const a of Object.values(next.agents)) {
    const before = prev.agents[a.id];
    if (!before || before.status === a.status) continue;
    if (a.status === 'done') cues.add('bell');
    if (a.status === 'error') cues.add('buzz');
  }
  return [...cues];
}

/** What the sound layer needs to know about one character on screen. */
export interface CharView {
  readonly walking: boolean;
  readonly pose: string;
  readonly seated: boolean;
}

/** Per-frame ambience: footstep taps while anyone walks, key ticks while anyone types. */
export function frameCues(
  chars: readonly CharView[],
  limiter: Limiter,
  now: number,
  rng: () => number = Math.random,
): { cues: Cue[]; limiter: Limiter } {
  const cues: Cue[] = [];
  let lim = limiter;
  if (chars.some((c) => c.walking)) {
    const r = tryCue(lim, 'step', now);
    if (r.ok) cues.push('step');
    lim = r.limiter;
  }
  if (chars.some((c) => !c.walking && c.seated && c.pose === 'sit-type')) {
    const r = tryCue(lim, 'type', now, Math.round(rng() * TYPE_JITTER_MS));
    if (r.ok) cues.push('type');
    lim = r.limiter;
  }
  return { cues, limiter: lim };
}
