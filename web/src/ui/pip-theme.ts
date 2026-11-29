/**
 * Keeps the Mini (Picture-in-Picture) window on the same page theme as the office tab. Its
 * copied stylesheets switch on <html data-page-theme>, which a copy of the styles alone misses.
 */

export interface ThemedRoot {
  dataset: { pageTheme?: string };
}

interface Watch {
  observe(node: ThemedRoot, opts: { attributes: boolean; attributeFilter: string[] }): void;
  disconnect(): void;
}

/** Builds an attribute watcher; MutationObserver in the browser, a fake in tests. */
export type ThemeWatcher = (onChange: () => void) => Watch;

const browserWatcher: ThemeWatcher = (onChange) =>
  new MutationObserver(onChange) as unknown as Watch;

/** Copy the page theme from one <html> to another (or clear it when the source has none). */
export function copyPageTheme(from: ThemedRoot, to: ThemedRoot): void {
  const theme = from.dataset.pageTheme;
  if (theme === undefined) delete to.dataset.pageTheme;
  else to.dataset.pageTheme = theme;
}

/** Copy the theme now and on every later change. Returns a function that stops following. */
export function followPageTheme(
  from: ThemedRoot,
  to: ThemedRoot,
  watcher: ThemeWatcher = browserWatcher,
): () => void {
  copyPageTheme(from, to);
  const watch = watcher(() => copyPageTheme(from, to));
  watch.observe(from, { attributes: true, attributeFilter: ['data-page-theme'] });
  return () => watch.disconnect();
}
