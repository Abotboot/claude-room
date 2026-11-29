import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Container, Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { DESTROY_DEEP } from '../web/src/scene/dispose';

const SRC = join(__dirname, '..', 'web', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.ts') ? [join(dir, d.name)] : [],
  );

describe('throwing scene objects away', () => {
  it('frees the drawings of every Graphics inside', () => {
    const parent = new Container();
    const g = new Graphics().rect(0, 0, 10, 10).fill(0xff0000);
    parent.addChild(g);
    const context = g.context;
    parent.destroy(DESTROY_DEEP);
    expect(context.destroyed).toBe(true);
  });

  it('never destroys children without their drawings (that leaked over a long day)', () => {
    const shallow = files(SRC).filter((f) =>
      /destroy\(\{\s*children:\s*true\s*\}\)/.test(readFileSync(f, 'utf8')),
    );
    expect(shallow).toEqual([]);
  });
});
