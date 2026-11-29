import type { Graphics } from 'pixi.js';
import type { Mood } from '../../../src/shared/personality';

/** Pixel art for each mood (2 px per art pixel, like the sprites). Focused and calm draw nothing. */
const ART: Partial<Record<Mood, { readonly rows: readonly string[]; readonly color: number }>> = {
  happy: { rows: ['.x.x.', 'xxxxx', 'xxxxx', '.xxx.', '..x..'], color: 0xe5534b },
  grumpy: { rows: ['.xxx..', 'xxxxxx', 'xxxxxx', '.x.x.x'], color: 0x55606e },
  sleepy: { rows: ['xxxx', '..x.', '.x..', 'xxxx'], color: 0xbfd6ea },
};

const PX = 2;

export function drawMood(g: Graphics, mood: Mood): void {
  g.clear();
  const art = ART[mood];
  if (!art) return;
  art.rows.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c === 'x') g.rect(x * PX, y * PX, PX, PX);
    });
  });
  g.fill(art.color);
}
