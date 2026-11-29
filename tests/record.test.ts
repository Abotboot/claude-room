import { describe, expect, it } from 'vitest';
import {
  RECORD_MS,
  RECORD_FPS,
  MIME_CANDIDATES,
  pickMimeType,
  recordButtonLabel,
  recordingFileName,
  recordLimitMs,
  nextFormat,
  parseFormat,
  REPLAY_RECORD_MS,
  GIF_RECORD_MS,
  secondsLeft,
} from '../web/src/stats/record';

describe('pickMimeType', () => {
  it('prefers VP9, then VP8, then plain WebM', () => {
    expect(pickMimeType(() => true)).toBe('video/webm;codecs=vp9');
    expect(pickMimeType((t) => t !== 'video/webm;codecs=vp9')).toBe('video/webm;codecs=vp8');
    expect(pickMimeType((t) => t === 'video/webm')).toBe('video/webm');
    expect(MIME_CANDIDATES.every((t) => t.startsWith('video/webm'))).toBe(true);
  });

  it('is null when the browser cannot record WebM', () => {
    expect(pickMimeType(() => false)).toBeNull();
  });

  it('treats a throwing support check as unsupported', () => {
    expect(
      pickMimeType(() => {
        throw new Error('nope');
      }),
    ).toBeNull();
  });
});

describe('recordingFileName', () => {
  it('names the clip after the local date and time', () => {
    const ms = new Date(2026, 10, 28, 9, 5, 7).getTime();
    expect(recordingFileName(ms)).toBe('claude-room-2026-11-28-090507.webm');
  });
});

describe('secondsLeft / recordButtonLabel', () => {
  it('counts down whole seconds, never below zero', () => {
    expect(RECORD_MS).toBe(10_000);
    expect(RECORD_FPS).toBeGreaterThan(0);
    expect(secondsLeft(0, 0)).toBe(10);
    expect(secondsLeft(0, 1)).toBe(10);
    expect(secondsLeft(0, 9_001)).toBe(1);
    expect(secondsLeft(0, 12_000)).toBe(0);
  });

  it('labels the button for each phase', () => {
    expect(recordButtonLabel({ phase: 'idle' })).toBe('Record 10s');
    expect(recordButtonLabel({ phase: 'recording', left: 7 })).toBe('Rec 7s');
    expect(recordButtonLabel({ phase: 'saving' })).toBe('Saving…');
    expect(recordButtonLabel({ phase: 'unsupported' })).toBe('No recorder');
  });
});

describe('formats and limits', () => {
  it('names GIF clips .gif', () => {
    const ms = new Date(2026, 10, 28, 9, 5, 7).getTime();
    expect(recordingFileName(ms, 'gif')).toBe('claude-room-2026-11-28-090507.gif');
  });

  it('cycles WebM and GIF and reads saved values safely', () => {
    expect(nextFormat('webm')).toBe('gif');
    expect(nextFormat('gif')).toBe('webm');
    expect(parseFormat('gif')).toBe('gif');
    expect(parseFormat('mp4')).toBe('webm');
    expect(parseFormat(null)).toBe('webm');
  });

  it('records 10s live, longer during replay, and keeps GIFs short', () => {
    expect(recordLimitMs('webm', false)).toBe(RECORD_MS);
    expect(recordLimitMs('webm', true)).toBe(REPLAY_RECORD_MS);
    expect(recordLimitMs('gif', true)).toBe(GIF_RECORD_MS);
    expect(recordLimitMs('gif', false)).toBe(RECORD_MS);
    expect(GIF_RECORD_MS).toBeLessThan(REPLAY_RECORD_MS);
  });

  it('counts down against the given limit', () => {
    expect(secondsLeft(0, 0, 60_000)).toBe(60);
  });

  it('labels the idle button for replay', () => {
    expect(recordButtonLabel({ phase: 'idle', replaying: true })).toBe('Record replay');
  });
});
