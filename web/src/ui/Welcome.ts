import { WELCOME_STEPS, WELCOMED_KEY, stepAfter, type WelcomeStep } from './welcome-steps';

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
 * close it for good (remembered in this browser). It never blocks the office: clicks around
 * it still reach the room.
 */
export function showWelcome(
  host: HTMLElement,
  steps: readonly WelcomeStep[] = WELCOME_STEPS,
): void {
  let index = 0;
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
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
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
    document.removeEventListener('keydown', onKey);
    card.remove();
  }
  document.addEventListener('keydown', onKey);
  host.append(card);
  render();
  next.focus();
}
