import { afterEach, describe, expect, it, vi } from 'vitest';
import { ItemCard } from '../web/src/ui/ItemCard';

interface Listener {
  readonly type: string;
  readonly signal: AbortSignal | undefined;
}

function fakeElement() {
  const e = {
    className: '',
    hidden: false,
    removed: false,
    setAttribute: () => undefined,
    replaceChildren: () => undefined,
    remove: () => {
      e.removed = true;
    },
  };
  return e;
}

afterEach(() => vi.unstubAllGlobals());

describe('ItemCard.destroy (games stop leaves nothing behind)', () => {
  it('takes away its page-wide Esc listener and its box', () => {
    const listeners: Listener[] = [];
    const box = fakeElement();
    vi.stubGlobal('document', {
      createElement: () => box,
      activeElement: null,
      addEventListener: (type: string, _fn: unknown, opts?: { signal?: AbortSignal }) =>
        listeners.push({ type, signal: opts?.signal }),
    });
    const host = { append: () => undefined } as unknown as HTMLElement;
    const card = new ItemCard(host, {
      onAction: () => undefined,
      onChoice: () => undefined,
      onClose: () => undefined,
      picture: () => null,
    });
    expect(listeners).toHaveLength(1);
    expect(listeners[0]?.type).toBe('keydown');
    expect(listeners[0]?.signal?.aborted).toBe(false);
    card.destroy();
    expect(listeners[0]?.signal?.aborted).toBe(true);
    expect(box.removed).toBe(true);
  });
});
