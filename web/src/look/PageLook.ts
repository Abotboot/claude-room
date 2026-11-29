import { MOODS, MOOD_LABEL, parseMood, type Mood } from './moods';
import { PAGE_THEMES, PAGE_THEME_LABEL, pickPageTheme, type PageTheme } from './page-theme';

const PAGE_KEY = 'claude-room.page-theme';
const MOOD_KEY = 'claude-room.mood';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private window: the look still applies for this visit.
  }
};

const prefersMoreContrast = (): boolean => {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-contrast: more)').matches;
  } catch {
    return false;
  }
};

/** The page theme saved in this browser (or the system's contrast wish), put on <html>. */
export function applySavedPageTheme(): PageTheme {
  const theme = pickPageTheme(read(PAGE_KEY), prefersMoreContrast());
  document.documentElement.dataset.pageTheme = theme;
  return theme;
}

export const savedMood = (): Mood => parseMood(read(MOOD_KEY));

function fill<T extends string>(
  id: string,
  values: readonly T[],
  label: Readonly<Record<T, string>>,
  current: T,
  onChange: (v: T) => void,
): void {
  const select = document.getElementById(id);
  if (!(select instanceof HTMLSelectElement)) return;
  select.replaceChildren(
    ...values.map((v) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = label[v];
      return o;
    }),
  );
  select.value = current;
  select.addEventListener('change', () => {
    const v = values.find((x) => x === select.value);
    if (v) onChange(v);
  });
}

/**
 * The Look part of the settings panel: page theme and office colours, remembered in this
 * browser. `onMood` gets the mood now and on every change.
 */
export function bindLookSettings(onMood: (mood: Mood) => void): void {
  fill('look-page', PAGE_THEMES, PAGE_THEME_LABEL, applySavedPageTheme(), (theme) => {
    write(PAGE_KEY, theme);
    document.documentElement.dataset.pageTheme = theme;
  });
  fill('look-mood', MOODS, MOOD_LABEL, savedMood(), (mood) => {
    write(MOOD_KEY, mood);
    onMood(mood);
  });
  onMood(savedMood());
}
