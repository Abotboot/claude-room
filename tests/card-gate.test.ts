import { describe, expect, it } from 'vitest';
import { createGate } from '../web/src/ui/card-gate';

const settled = async (p: Promise<void>): Promise<boolean> => {
  let done = false;
  void p.then(() => (done = true));
  await new Promise((r) => setTimeout(r, 0));
  return done;
};

describe('the card gate (welcome tour first, then the away card)', () => {
  it('is clear when nothing holds it', async () => {
    const gate = createGate();
    expect(gate.busy).toBe(false);
    expect(await settled(gate.whenClear())).toBe(true);
  });

  it('waits until the welcome lets go', async () => {
    const gate = createGate();
    const release = gate.hold();
    expect(gate.busy).toBe(true);
    const clear = gate.whenClear();
    expect(await settled(clear)).toBe(false);
    release();
    expect(gate.busy).toBe(false);
    expect(await settled(clear)).toBe(true);
  });

  it('waits for every holder, and a second release changes nothing', async () => {
    const gate = createGate();
    const a = gate.hold();
    const b = gate.hold();
    const clear = gate.whenClear();
    a();
    a();
    expect(gate.busy).toBe(true);
    expect(await settled(clear)).toBe(false);
    b();
    expect(await settled(clear)).toBe(true);
  });
});
