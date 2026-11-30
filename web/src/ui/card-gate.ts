/**
 * Keeps first-visit cards from opening over each other: the welcome tour holds the gate while
 * it shows, and the "while you were away" card waits until it is clear. Pure (no DOM).
 */

export interface Gate {
  /** True while something holds the gate. */
  readonly busy: boolean;
  /** Holds the gate; call the returned function once to let go (extra calls do nothing). */
  hold(): () => void;
  /** Resolves once nothing holds the gate (at once when it is clear already). */
  whenClear(): Promise<void>;
}

export function createGate(): Gate {
  let holders = 0;
  let waiters: readonly (() => void)[] = [];
  const letGo = (): void => {
    holders -= 1;
    if (holders > 0) return;
    const ready = waiters;
    waiters = [];
    ready.forEach((resolve) => resolve());
  };
  return {
    get busy() {
      return holders > 0;
    },
    hold() {
      holders += 1;
      let held = true;
      return () => {
        if (!held) return;
        held = false;
        letGo();
      };
    },
    whenClear() {
      if (holders === 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiters = [...waiters, resolve];
      });
    },
  };
}

/** The page's one gate for first-visit cards. */
export const firstVisitCards = createGate();
