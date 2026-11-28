import { isPrivacyKey } from './viewMode';

const KEY = 'claude-room.privacy';

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

function save(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // Remembering the choice is optional.
  }
}

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement &&
  (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');

/**
 * Wire the Privacy button and the P key; calls apply() now and on every change.
 * forced (phone view) keeps privacy on with the button locked.
 */
export function bindPrivacyToggle(apply: (on: boolean) => void, forced = false): void {
  let on = forced || load();
  const button = document.getElementById('privacy-toggle');
  if (forced && button instanceof HTMLButtonElement) {
    button.disabled = true;
    button.title = 'Always on for phones on the Wi-Fi';
  }
  const render = () => {
    button?.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('privacy', on);
    apply(on);
  };
  const flip = () => {
    if (forced) return;
    on = !on;
    save(on);
    render();
  };
  button?.addEventListener('click', flip);
  window.addEventListener('keydown', (e) => {
    if (isPrivacyKey({ ...pickKey(e), typing: isTyping(e.target) })) flip();
  });
  render();
}

const pickKey = (e: KeyboardEvent) => ({
  key: e.key,
  ctrlKey: e.ctrlKey,
  metaKey: e.metaKey,
  altKey: e.altKey,
  repeat: e.repeat,
});
