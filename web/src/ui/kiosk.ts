import type { ViewMode } from './viewMode';

/** Kiosk hides the mouse pointer after this long without movement. */
export const CURSOR_HIDE_MS = 3_000;

/** Apply ?kiosk / ?overlay to the page chrome (classes on <html> and <body>). */
export function applyViewMode(mode: ViewMode): void {
  const body = document.body;
  body.classList.toggle('kiosk', mode.kiosk);
  body.classList.toggle('overlay', mode.overlay);
  document.documentElement.classList.toggle('overlay', mode.overlay);
  if (mode.kiosk) hideIdleCursor(body);
}

function hideIdleCursor(body: HTMLElement): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    body.classList.remove('cursor-hidden');
    clearTimeout(timer);
    timer = setTimeout(() => body.classList.add('cursor-hidden'), CURSOR_HIDE_MS);
  };
  window.addEventListener('pointermove', wake, { passive: true });
  window.addEventListener('pointerdown', wake, { passive: true });
  wake();
}
