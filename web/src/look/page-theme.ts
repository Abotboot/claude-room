/**
 * Page themes: Cream (the original look), Dark and High contrast. Pure: no DOM. The colours
 * themselves are CSS tokens in web/src/themes.css, switched by <html data-page-theme>.
 */

export const PAGE_THEMES = ['cream', 'dark', 'contrast'] as const;
export type PageTheme = (typeof PAGE_THEMES)[number];

export const PAGE_THEME_LABEL: Readonly<Record<PageTheme, string>> = {
  cream: 'Cream',
  dark: 'Dark',
  contrast: 'High contrast',
};

export const isPageTheme = (v: unknown): v is PageTheme =>
  typeof v === 'string' && (PAGE_THEMES as readonly string[]).includes(v);

/**
 * The theme to show: the one saved in this browser, else High contrast when the system asks
 * for more contrast, else Cream. A saved Cream wins over the system setting (the person chose it).
 */
export function pickPageTheme(saved: string | null, prefersMoreContrast: boolean): PageTheme {
  if (isPageTheme(saved)) return saved;
  return prefersMoreContrast ? 'contrast' : 'cream';
}
