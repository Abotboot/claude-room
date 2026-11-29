import { describe, expect, it } from 'vitest';
import { copyPageTheme, followPageTheme, type ThemeWatcher } from '../web/src/ui/pip-theme';

const root = (pageTheme?: string): { dataset: { pageTheme?: string } } => ({
  dataset: pageTheme === undefined ? {} : { pageTheme },
});

describe('copyPageTheme', () => {
  it('gives the mini window the page theme', () => {
    const to = root();
    copyPageTheme(root('contrast'), to);
    expect(to.dataset.pageTheme).toBe('contrast');
  });
  it('clears it when the page has none', () => {
    const to = root('dark');
    copyPageTheme(root(), to);
    expect(to.dataset.pageTheme).toBeUndefined();
  });
});

describe('followPageTheme', () => {
  it('copies now, copies again on every change, and stops when asked', () => {
    const from = root('cream');
    const to = root();
    let fire: () => void = () => undefined;
    let watching: { attributeFilter?: string[] } | undefined;
    let stopped = false;
    const watcher: ThemeWatcher = (cb) => ({
      observe: (_node, opts) => {
        fire = cb;
        watching = opts;
      },
      disconnect: () => {
        stopped = true;
      },
    });
    const stop = followPageTheme(from, to, watcher);
    expect(to.dataset.pageTheme).toBe('cream');
    expect(watching?.attributeFilter).toEqual(['data-page-theme']);
    from.dataset.pageTheme = 'contrast';
    fire();
    expect(to.dataset.pageTheme).toBe('contrast');
    stop();
    expect(stopped).toBe(true);
  });
});
