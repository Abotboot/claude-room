import { firstVisitCards } from './card-gate';
import {
  WELCOME_STEPS,
  WELCOMED_KEY,
  escapeClosesWelcome,
  stepAfter,
  type WelcomeStep,
} from './welcome-steps';

const read = (): string | null => {
  try {
    return localStorage.getItem(WELCOMED_KEY);
  } catch {
    return null;
  }
};
const remember = (): void => {
  try {
    localStorage.setItem(WELCOMED_KEY, '1');
  } catch {
    // A private window shows the welcome again next time; nothing else depends on it.
  }
};

export const welcomeSeen = read;

/** True when a dialog other than the welcome is showing (settings, an item card, the monitor…). */
const otherDialogOpen = (card: HTMLElement): boolean =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).some(
    (d) => d !== card && !card.contains(d) && d.getClientRects().length > 0,
  );

/** The page itself had the focus: nothing in particular was aimed at. */
const onPage = (target: EventTarget | null): boolean =>
  target === document.body || target === document.documentElement || target === null;

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

const button = (text: string, className: string, onClick: () => void): HTMLButtonElement => {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
};

/**
 * The first-visit welcome: a small card over the office with a few steps. Skip, Done or Esc
 * close it for good (remembered in this browser). Esc only counts when it is aimed at the
 * welcome: an Esc that closes settings or another card leaves the welcome alone. It never blocks the office: clicks around
 * it still reach the room.
 */
export function showWelcome(
  host: HTMLElement,
  steps: readonly WelcomeStep[] = WELCOME_STEPS,
): void {
  let index = 0;
  // The away card waits until the welcome is closed or finished.
  const release = firstVisitCards.hold();
  const card = el('section', 'welcome');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'welcome-title');
  const count = el('p', 'welcome-count');
  const title = el('h2', 'welcome-title');
  title.id = 'welcome-title';
  const text = el('p', 'welcome-text');
  const back = button('Back', 'welcome-back', () => go(-1));
  const next = button('Next', 'welcome-next primary', () => go(1));
  const skip = button('Skip', 'welcome-skip', () => close());
  const actions = el('div', 'welcome-actions');
  actions.append(skip, el('span', 'welcome-gap'), back, next);
  card.append(count, title, text, actions);

  const glow = (on: boolean) => {
    const id = steps[index]?.highlight;
    if (id) document.getElementById(id)?.classList.toggle('welcome-glow', on);
  };
  const render = () => {
    const step = steps[index];
    if (!step) return;
    count.textContent = `${index + 1} of ${steps.length}`;
    title.textContent = step.title;
    text.textContent = step.text;
    back.hidden = index === 0;
    next.textContent = index === steps.length - 1 ? 'Done' : 'Next';
    glow(true);
  };
  // Capture phase, so it sees the other dialogs before their own Esc handlers close them.
  const onKey = (e: KeyboardEvent) => {
    const target = e.target instanceof Node ? e.target : null;
    const aim = {
      key: e.key,
      inCard: target !== null && card.contains(target),
      onPage: onPage(e.target),
      otherDialogOpen: otherDialogOpen(card),
    };
    if (escapeClosesWelcome(aim)) close();
  };
  function go(move: 1 | -1): void {
    glow(false);
    const to = stepAfter(index, move, steps.length);
    if (to === null) return close();
    index = to;
    render();
    next.focus();
  }
  function close(): void {
    glow(false);
    remember();
    release();
    window.removeEventListener('keydown', onKey, true);
    host.classList.remove('welcome-open');
    card.remove();
  }
  window.addEventListener('keydown', onKey, true);
  // While it shows, it stands in for the empty-office note (see first-run.css).
  host.classList.add('welcome-open');
  host.append(card);
  render();
  next.focus();
}
