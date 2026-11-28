/** Pure helpers for the Record button: a WebM (MediaRecorder) or GIF clip of the office. */

export const RECORD_MS = 10_000;
export const RECORD_FPS = 30;
/** In replay you pick the start and speed, so a clip may run longer (stop it any time). */
export const REPLAY_RECORD_MS = 60_000;
/** GIFs grow fast, so even in replay they stay short. */
export const GIF_RECORD_MS = 20_000;

export type RecordFormat = 'webm' | 'gif';

export const nextFormat = (f: RecordFormat): RecordFormat => (f === 'webm' ? 'gif' : 'webm');

/** A saved format from storage: anything unknown means WebM. */
export const parseFormat = (v: string | null): RecordFormat => (v === 'gif' ? 'gif' : 'webm');

export function recordLimitMs(format: RecordFormat, replaying: boolean): number {
  if (!replaying) return RECORD_MS;
  return format === 'gif' ? GIF_RECORD_MS : REPLAY_RECORD_MS;
}

/** Best first. All WebM: no extra dependency, plays in browsers and most players. */
export const MIME_CANDIDATES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
] as const;

export function pickMimeType(isSupported: (type: string) => boolean): string | null {
  return (
    MIME_CANDIDATES.find((t) => {
      try {
        return isSupported(t);
      } catch {
        return false;
      }
    }) ?? null
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

export function recordingFileName(ms: number, format: RecordFormat = 'webm'): string {
  const d = new Date(ms);
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `claude-room-${day}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${format}`;
}

/** Whole seconds left in a recording that started at `start`. */
export const secondsLeft = (start: number, now: number, limitMs = RECORD_MS): number =>
  Math.max(0, Math.ceil((start + limitMs - now) / 1000));

export type RecordPhase =
  | { readonly phase: 'idle'; readonly replaying?: boolean }
  | { readonly phase: 'recording'; readonly left: number }
  | { readonly phase: 'saving' }
  | { readonly phase: 'unsupported' };

export function recordButtonLabel(p: RecordPhase): string {
  switch (p.phase) {
    case 'idle':
      return p.replaying ? 'Record replay' : `Record ${RECORD_MS / 1000}s`;
    case 'recording':
      return `Rec ${p.left}s`;
    case 'saving':
      return 'Saving…';
    case 'unsupported':
      return 'No recorder';
  }
}
