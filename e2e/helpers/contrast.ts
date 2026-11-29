import type { Page } from '@playwright/test';

export interface LowContrast {
  readonly text: string;
  readonly where: string;
  readonly ratio: number;
  readonly need: number;
}

/**
 * Every visible text on the page (not the office canvas) whose colour against the background
 * under it is below WCAG AA: 4.5:1, or 3:1 for large text. A small hand-made check in place of
 * a full accessibility engine. Text over a picture (background image) is skipped.
 */
export async function lowContrast(page: Page): Promise<LowContrast[]> {
  // New rows fade in from a highlight: measure the colours they settle on.
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => null)),
      ),
      new Promise((r) => setTimeout(r, 5_000)),
    ]),
  );
  return page.evaluate(() => {
    type Rgba = { r: number; g: number; b: number; a: number };
    const parse = (c: string): Rgba | null => {
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m?.[1]) return null;
      const p = m[1]
        .split(/[ ,/]+/)
        .filter(Boolean)
        .map(Number);
      return { r: p[0] ?? 0, g: p[1] ?? 0, b: p[2] ?? 0, a: p[3] ?? 1 };
    };
    const channel = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const lum = (c: Rgba) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
    const over = (top: Rgba, under: Rgba): Rgba => ({
      r: top.r * top.a + under.r * (1 - top.a),
      g: top.g * top.a + under.g * (1 - top.a),
      b: top.b * top.a + under.b * (1 - top.a),
      a: 1,
    });
    const background = (el: Element): Rgba | null => {
      const layers: Rgba[] = [];
      for (let n: Element | null = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.backgroundImage !== 'none') return null;
        const c = parse(cs.backgroundColor);
        if (c && c.a > 0) layers.push(c);
        if (c && c.a >= 1) break;
      }
      return layers
        .reverse()
        .reduce((under, layer) => over(layer, under), { r: 255, g: 255, b: 255, a: 1 });
    };
    const opacity = (el: Element) => {
      let o = 1;
      for (let n: Element | null = el; n; n = n.parentElement)
        o *= Number(getComputedStyle(n).opacity);
      return o;
    };
    const out: { text: string; where: string; ratio: number; need: number }[] = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      if (el.closest('#canvas')) continue;
      const own = Array.from(el.childNodes).some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      );
      const box = el.getBoundingClientRect();
      if (!own || box.width === 0 || box.height === 0) continue;
      const cs = getComputedStyle(el);
      const fg = parse(cs.color);
      const bg = background(el);
      if (cs.visibility === 'hidden' || !fg || !bg) continue;
      const shown = over({ ...fg, a: fg.a * opacity(el) }, bg);
      const [hi, lo] = [lum(shown), lum(bg)].sort((x, y) => y - x) as [number, number];
      const ratio = (hi + 0.05) / (lo + 0.05);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (Number(cs.fontWeight) >= 700 && size >= 18.66);
      const need = large ? 3 : 4.5;
      if (ratio < need)
        out.push({
          text: (el.textContent ?? '').trim().slice(0, 40),
          where: `${el.tagName.toLowerCase()}.${el.className}`,
          ratio,
          need,
        });
    }
    return out;
  });
}
