import type { Theme } from '../scene/Office';

export type ThemeChoice = Theme | 'auto';
const KEY = 'claude-room.theme';

export const autoTheme = (date = new Date()): Theme => {
  const h = date.getHours();
  return h >= 20 || h < 6 ? 'night' : 'evening';
};

/** Auto picks by the clock, except an empty office always looks like night. */
export const resolveTheme = (choice: ThemeChoice, empty: boolean, date = new Date()): Theme =>
  choice !== 'auto' ? choice : empty ? 'night' : autoTheme(date);

export function loadChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'evening' || v === 'night' || v === 'auto' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

/**
 * Wire the Auto / Evening / Night buttons; calls apply() now and whenever the result changes.
 * Returns setEmpty: tell it when the office empties or fills (Auto shows an empty office at night).
 */
export function bindThemeButtons(apply: (theme: Theme) => void): (empty: boolean) => void {
  let choice = loadChoice();
  let empty = false;
  let applied: Theme | null = null;
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-theme]')];
  const render = () => {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === choice)));
    const theme = resolveTheme(choice, empty);
    if (theme === applied) return;
    applied = theme;
    apply(theme);
  };
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      choice = (b.dataset.theme as ThemeChoice) ?? 'auto';
      try {
        localStorage.setItem(KEY, choice);
      } catch {
        // Remembering the choice is optional.
      }
      render();
    }),
  );
  render();
  setInterval(() => choice === 'auto' && render(), 60_000);
  return (on) => {
    if (on === empty) return;
    empty = on;
    render();
  };
}
