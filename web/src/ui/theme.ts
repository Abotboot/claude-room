import type { Theme } from '../scene/Office';

export type ThemeChoice = Theme | 'auto';
const KEY = 'claude-room.theme';

export const autoTheme = (date = new Date()): Theme => {
  const h = date.getHours();
  return h >= 20 || h < 6 ? 'night' : 'evening';
};

export function loadChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'evening' || v === 'night' || v === 'auto' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

/** Wire the Auto / Evening / Night buttons; calls apply() now and whenever the result changes. */
export function bindThemeButtons(apply: (theme: Theme) => void): void {
  let choice = loadChoice();
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-theme]')];
  const render = () => {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === choice)));
    apply(choice === 'auto' ? autoTheme() : choice);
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
}
