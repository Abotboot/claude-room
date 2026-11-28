import { describe, expect, it } from 'vitest';
import { GIF_FPS, GIF_MAX_WIDTH, GifBuilder, gifFrameDue, gifSize } from '../web/src/stats/gif';

const solid = (w: number, h: number, rgb: [number, number, number]): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return data;
};

describe('gifSize', () => {
  it('scales wide canvases down to the max width, keeping the aspect ratio', () => {
    expect(gifSize(1080, 810, GIF_MAX_WIDTH)).toEqual({ width: 480, height: 360 });
  });

  it('never scales up and never returns zero', () => {
    expect(gifSize(200, 100, 480)).toEqual({ width: 200, height: 100 });
    expect(gifSize(0, 0, 480)).toEqual({ width: 1, height: 1 });
  });
});

describe('gifFrameDue', () => {
  it('takes a frame once per 1/fps seconds', () => {
    const step = 1000 / GIF_FPS;
    expect(gifFrameDue(null, 0)).toBe(true);
    expect(gifFrameDue(0, step - 1)).toBe(false);
    expect(gifFrameDue(0, step)).toBe(true);
  });
});

describe('GifBuilder', () => {
  it('writes a valid looping GIF with one image per frame', () => {
    const gif = new GifBuilder(4, 2);
    gif.add(solid(4, 2, [255, 0, 0]));
    gif.add(solid(4, 2, [0, 0, 255]));
    expect(gif.frames).toBe(2);
    const bytes = gif.finish();
    expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('GIF89a');
    expect(bytes.at(-1)).toBe(0x3b); // trailer
    expect(new TextDecoder('latin1').decode(bytes)).toContain('NETSCAPE2.0'); // loops
    expect(bytes.filter((b) => b === 0x2c).length).toBeGreaterThanOrEqual(2); // image blocks
  });

  it('ignores frames of the wrong size', () => {
    const gif = new GifBuilder(4, 2);
    gif.add(solid(2, 2, [0, 0, 0]));
    expect(gif.frames).toBe(0);
  });
});
