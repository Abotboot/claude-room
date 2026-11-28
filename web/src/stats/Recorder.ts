import {
  pickMimeType,
  RECORD_FPS,
  RECORD_MS,
  recordButtonLabel,
  recordingFileName,
  secondsLeft,
  type RecordPhase,
} from './record';

const TICK_MS = 250;
/** Object URLs are freed a little after the download starts. */
const REVOKE_MS = 10_000;

type Capturable = HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };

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

/**
 * "Record 10s": captures the office canvas with MediaRecorder and downloads a WebM clip.
 * Clicking again while recording stops early and saves what was captured.
 */
export class CanvasRecorder {
  private recorder: MediaRecorder | null = null;
  private timer = 0;
  private readonly mime: string | null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly button: HTMLButtonElement,
  ) {
    this.mime = supportedMime(canvas as Capturable);
    if (!this.mime) {
      this.show({ phase: 'unsupported' });
      button.disabled = true;
      button.title = 'This browser cannot record the canvas';
      return;
    }
    this.show({ phase: 'idle' });
    button.addEventListener('click', () => (this.recorder ? this.stop() : this.start()));
  }

  private show(p: RecordPhase): void {
    this.button.textContent = recordButtonLabel(p);
    this.button.setAttribute('aria-pressed', String(p.phase === 'recording'));
  }

  private start(): void {
    if (!this.mime) return;
    let recorder: MediaRecorder;
    try {
      const stream = (this.canvas as Capturable).captureStream?.(RECORD_FPS);
      if (!stream) throw new Error('no stream');
      recorder = new MediaRecorder(stream, { mimeType: this.mime });
    } catch {
      this.button.title = 'Recording could not start';
      this.show({ phase: 'idle' });
      return;
    }
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    recorder.addEventListener('dataavailable', (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    });
    recorder.addEventListener('stop', () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      if (chunks.length > 0)
        download(new Blob(chunks, { type: 'video/webm' }), recordingFileName(startedAt));
      this.show({ phase: 'idle' });
    });
    this.recorder = recorder;
    recorder.start(1000);
    this.button.title = 'Click to stop early';
    const step = () => {
      const left = secondsLeft(startedAt, Date.now());
      if (left <= 0) this.stop();
      else this.show({ phase: 'recording', left });
    };
    step();
    this.timer = window.setInterval(step, TICK_MS);
  }

  private stop(): void {
    window.clearInterval(this.timer);
    const recorder = this.recorder;
    this.recorder = null;
    this.button.title = `Record the office for ${RECORD_MS / 1000} seconds (WebM)`;
    if (!recorder || recorder.state === 'inactive') return;
    this.show({ phase: 'saving' });
    recorder.stop();
  }
}
