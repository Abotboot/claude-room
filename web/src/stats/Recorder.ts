import { UPDATE_PRIORITY, type Application, type TickerCallback } from 'pixi.js';
import { GIF_MAX_WIDTH, GifBuilder, gifFrameDue, gifSize } from './gif';
import {
  nextFormat,
  parseFormat,
  pickMimeType,
  RECORD_FPS,
  recordButtonLabel,
  recordingFileName,
  recordLimitMs,
  secondsLeft,
  type RecordFormat,
  type RecordPhase,
} from './record';

const TICK_MS = 250;
/** Object URLs are freed a little after the download starts. */
const REVOKE_MS = 10_000;
const FORMAT_KEY = 'claude-room.record-format';

type Capturable = HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };

/** What the recorder needs to know about replay mode. */
export interface ReplayState {
  readonly active: boolean;
  readonly playing: boolean;
}

function supportedMime(canvas: Capturable): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function')
    return null;
  return pickMimeType((t) => MediaRecorder.isTypeSupported(t));
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_MS);
}

function loadFormat(): RecordFormat {
  try {
    return parseFormat(localStorage.getItem(FORMAT_KEY));
  } catch {
    return 'webm';
  }
}

function saveFormat(f: RecordFormat): void {
  try {
    localStorage.setItem(FORMAT_KEY, f);
  } catch {
    // private window: the choice just isn't remembered
  }
}

/** One running capture: stop() ends it and resolves with the file, or null if empty. */
interface Capture {
  stop(): Promise<Blob | null>;
}

/** WebM through MediaRecorder on the canvas stream. */
function startWebm(canvas: Capturable, mime: string): Capture {
  const stream = canvas.captureStream?.(RECORD_FPS);
  if (!stream) throw new Error('no stream');
  const recorder = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  });
  const done = new Promise<Blob | null>((resolve) => {
    recorder.addEventListener('stop', () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(chunks.length > 0 ? new Blob(chunks, { type: 'video/webm' }) : null);
    });
  });
  recorder.start(1000);
  return {
    stop: () => {
      if (recorder.state !== 'inactive') recorder.stop();
      return done;
    },
  };
}

/**
 * GIF: right after each render (same tick, so the WebGL buffer is still intact) the canvas
 * is drawn small and added to the GIF, at GIF_FPS.
 */
function startGif(app: Application): Capture {
  const { width, height } = gifSize(app.canvas.width, app.canvas.height, GIF_MAX_WIDTH);
  const small = document.createElement('canvas');
  small.width = width;
  small.height = height;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  ctx.imageSmoothingEnabled = false;
  const gif = new GifBuilder(width, height);
  let lastAt: number | null = null;
  const grab: TickerCallback<unknown> = () => {
    const now = performance.now();
    if (!gifFrameDue(lastAt, now)) return;
    lastAt = now;
    ctx.drawImage(app.canvas, 0, 0, width, height);
    gif.add(ctx.getImageData(0, 0, width, height).data);
  };
  app.ticker.add(grab, undefined, UPDATE_PRIORITY.UTILITY);
  return {
    stop: async () => {
      app.ticker.remove(grab);
      if (gif.frames === 0) return null;
      // Let "Saving…" paint before the final encode step.
      await new Promise((r) => setTimeout(r, 0));
      return new Blob([gif.finish() as BlobPart], { type: 'image/gif' });
    },
  };
}

/**
 * The Record button: captures the office as WebM or GIF (the small format button next to
 * it switches). Live it records 10 seconds. In replay it records what you play, from where
 * you put the timeline, until you click again, the replay stops, or the limit is reached.
 */
export class CanvasRecorder {
  private capture: Capture | null = null;
  private timer = 0;
  private saving = false;
  private format: RecordFormat = loadFormat();
  private readonly mime: string | null;
  private idleLabel = '';
  private startedAt = 0;

  constructor(
    private readonly app: Application,
    private readonly button: HTMLButtonElement,
    private readonly formatButton: HTMLButtonElement,
    private readonly replay: () => ReplayState,
  ) {
    this.mime = supportedMime(app.canvas as Capturable);
    if (!this.mime) this.format = 'gif'; // GIF needs only a 2D canvas
    this.showFormat();
    this.refresh();
    button.addEventListener('click', () => {
      if (this.capture) void this.stop();
      else if (!this.saving) this.start();
    });
    formatButton.addEventListener('click', () => {
      if (this.capture || this.saving || !this.mime) return;
      this.format = nextFormat(this.format);
      saveFormat(this.format);
      this.showFormat();
    });
  }

  /** Call every frame: keeps the idle label in step with replay mode. Cheap when unchanged. */
  refresh(): void {
    if (this.capture || this.saving) return;
    const label = recordButtonLabel({ phase: 'idle', replaying: this.replay().active });
    if (label === this.idleLabel) return;
    this.idleLabel = label;
    this.show({ phase: 'idle', replaying: this.replay().active });
    this.button.title = this.replay().active
      ? 'Record the replay as it plays (click again to stop)'
      : 'Record the office for 10 seconds';
  }

  private showFormat(): void {
    this.formatButton.textContent = this.format === 'gif' ? 'GIF' : 'WebM';
    this.formatButton.title = this.mime
      ? `Recording format: ${this.format === 'gif' ? 'GIF' : 'WebM video'} (click to switch)`
      : 'This browser can only record GIFs';
    this.formatButton.disabled = !this.mime;
  }

  private show(p: RecordPhase): void {
    this.button.textContent = recordButtonLabel(p);
    this.button.setAttribute('aria-pressed', String(p.phase === 'recording'));
  }

  private start(): void {
    const replaying = this.replay().active;
    const limit = recordLimitMs(this.format, replaying);
    try {
      this.capture =
        this.format === 'gif' || !this.mime
          ? startGif(this.app)
          : startWebm(this.app.canvas as Capturable, this.mime);
    } catch {
      this.button.title = 'Recording could not start';
      return;
    }
    this.formatButton.disabled = true;
    this.button.title = 'Click to stop';
    const startedAt = Date.now();
    this.startedAt = startedAt;
    let sawPlaying = this.replay().playing;
    const step = () => {
      const left = secondsLeft(startedAt, Date.now(), limit);
      const r = this.replay();
      sawPlaying ||= r.playing;
      const replayDone = replaying && (!r.active || (sawPlaying && !r.playing));
      if (left <= 0 || replayDone) void this.stop();
      else this.show({ phase: 'recording', left });
    };
    step();
    this.timer = window.setInterval(step, TICK_MS);
  }

  private async stop(): Promise<void> {
    window.clearInterval(this.timer);
    const capture = this.capture;
    this.capture = null;
    if (!capture) return;
    this.saving = true;
    this.show({ phase: 'saving' });
    const format = this.format === 'gif' || !this.mime ? 'gif' : 'webm';
    try {
      const blob = await capture.stop();
      if (blob) download(blob, recordingFileName(this.startedAt, format));
    } catch {
      this.button.title = 'Saving the recording failed';
    } finally {
      this.saving = false;
      this.idleLabel = '';
      this.showFormat();
      this.refresh();
    }
  }
}
