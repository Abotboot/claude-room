import { UPDATE_PRIORITY, type Application, type TickerCallback } from 'pixi.js';
import { GIF_MAX_WIDTH, GifBuilder, gifFrameDue, gifSize } from './gif';
import { RECORD_FPS } from './record';

/**
 * The two capture paths of the Record button, loaded only when a recording starts (the GIF
 * encoder is the bulk of it).
 */

export type Capturable = HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };

/** One running capture: stop() ends it and resolves with the file, or null if empty. */
export interface Capture {
  stop(): Promise<Blob | null>;
}

/** WebM through MediaRecorder on the canvas stream. */
export function startWebm(canvas: Capturable, mime: string): Capture {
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
export function startGif(app: Application): Capture {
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
