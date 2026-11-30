import { konamiStep } from '../scene/rare';

/** The secret: ↑ ↑ ↓ ↓ ← → ← → B A calls `done` (an office party). Not while typing. */
export function bindKonami(done: () => void): void {
  let pos = 0;
  document.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const r = konamiStep(pos, e.key);
    pos = r.pos;
    if (r.done) done();
  });
}
