/** Pure helpers for the "Record 10s" canvas clip (MediaRecorder → WebM). */

export const RECORD_MS = 10_000;
export const RECORD_FPS = 30;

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

export function recordingFileName(ms: number): string {
  const d = new Date(ms);
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `claude-room-${day}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.webm`;
}

/** Whole seconds left in a recording that started at `start`. */
export const secondsLeft = (start: number, now: number): number =>
  Math.max(0, Math.ceil((start + RECORD_MS - now) / 1000));

export type RecordPhase =
  | { readonly phase: 'idle' }
  | { readonly phase: 'recording'; readonly left: number }
  | { readonly phase: 'saving' }
  | { readonly phase: 'unsupported' };

export function recordButtonLabel(p: RecordPhase): string {
  switch (p.phase) {
    case 'idle':
      return `Record ${RECORD_MS / 1000}s`;
    case 'recording':
      return `Rec ${p.left}s`;
    case 'saving':
      return 'Saving…';
    case 'unsupported':
      return 'No recorder';
  }
}
