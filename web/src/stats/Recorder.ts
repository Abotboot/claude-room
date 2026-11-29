import type { Application } from 'pixi.js';
import type { Capturable, Capture } from './capture';
import { chunkFailureText, loadChunk } from '../net/lazy';
import { download } from './download';
import {
  nextFormat,
  parseFormat,
  pickMimeType,
  recordButtonLabel,
  recordingFileName,
  recordLimitMs,
  secondsLeft,
  type RecordFormat,
  type RecordPhase,
} from './record';

const TICK_MS = 250;
const FORMAT_KEY = 'claude-room.record-format';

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

/**
 * The Record button: captures the office as WebM or GIF (the small format button next to
 * it switches). Live it records 10 seconds. In replay it records what you play, from where
 * you put the timeline, until you click again, the replay stops, or the limit is reached.
 */
export class CanvasRecorder {
  private capture: Capture | null = null;
  private timer = 0;
  private saving = false;
  private starting = false;
  private format: RecordFormat = loadFormat();
  private readonly mime: string | null;
  private idleLabel = '';
  private startedAt = 0;

  constructor(
    private readonly app: Application,
    private readonly button: HTMLButtonElement,
    private readonly formatButton: HTMLButtonElement,
    private readonly replay: () => ReplayState,
    /** Shows a short message to the person (a toast). */
    private readonly notify: (text: string) => void = () => {},
  ) {
    this.mime = supportedMime(app.canvas as Capturable);
    if (!this.mime) this.format = 'gif'; // GIF needs only a 2D canvas
    this.showFormat();
    this.refresh();
    button.addEventListener('click', () => {
      if (this.capture) void this.stop();
      else if (!this.saving) void this.start();
    });
    formatButton.addEventListener('click', () => {
      if (this.capture || this.saving || !this.mime) return;
      this.format = nextFormat(this.format);
      saveFormat(this.format);
      this.showFormat();
    });
  }

  /** Capturing frames right now: the office keeps every frame while recording. */
  get recording(): boolean {
    return this.capture !== null;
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

  /** The encoders load on the first recording: most visits never record. */
  private async start(): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    const replaying = this.replay().active;
    const limit = recordLimitMs(this.format, replaying);
    try {
      const { startGif, startWebm } = await loadChunk(() => import('./capture'));
      this.capture =
        this.format === 'gif' || !this.mime
          ? startGif(this.app)
          : startWebm(this.app.canvas as Capturable, this.mime);
    } catch (err) {
      const text = chunkFailureText(err, 'record', 'Recording could not start');
      this.button.title = text;
      this.notify(text);
      return;
    } finally {
      this.starting = false;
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
