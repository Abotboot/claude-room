/**
 * Live panels are rebuilt whenever their data changes. Without care, the control that had
 * keyboard focus is removed and focus falls back to the page: someone using the keyboard loses
 * their place a few times a minute. Controls carry a stable `data-focus` name (see
 * focus-keys.ts), and after a rebuild focus goes back to the control with the same name.
 */

/** The `data-focus` name of the focused control inside `box`, or null. */
export function focusedName(box: HTMLElement): string | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !box.contains(active)) return null;
  return active.dataset.focus ?? null;
}

/** Runs `rebuild` and puts focus back on the control of the same name, if it had focus. */
export function rebuildKeepingFocus(box: HTMLElement, rebuild: () => void): void {
  const name = focusedName(box);
  rebuild();
  if (name === null) return;
  const same = Array.from(box.querySelectorAll<HTMLElement>('[data-focus]')).find(
    (e) => e.dataset.focus === name,
  );
  same?.focus({ preventScroll: true });
}
