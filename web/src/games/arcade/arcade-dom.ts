/**
 * The arcade's screens, built with textContent only: the game list, the high score card, and
 * the panels over a game (paused, game over).
 */
import { GAME_IDS, GAME_NAMES, type GameId } from './types';
import { best, scoreText, type Board } from './scores';

export const GAME_BLURBS: Readonly<Record<GameId, string>> = {
  merge: 'Coloured code lines fall. Line up three of one colour to resolve them.',
  dash: 'Run through the server room. Jump the bugs, duck the cables, grab the checks.',
  squash: 'Bugs head for the desks. Squash them first. Quick squashes make combos.',
};

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(text: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

const day = (at: number): string => {
  try {
    return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
};

export interface MenuHooks {
  readonly play: (id: GameId) => void;
  readonly calm: boolean;
  readonly toggleCalm: () => void;
}

/** The three games, each with its best score and a Play button. */
export function gameList(board: Board, hooks: MenuHooks): HTMLElement {
  const wrap = el('div', 'arcade-menu');
  const list = el('ul', 'arcade-games');
  for (const id of GAME_IDS) {
    const li = el('li', `arcade-game arcade-game-${id}`);
    const top = best(board, id);
    li.append(
      el('h3', '', GAME_NAMES[id]),
      el('p', '', GAME_BLURBS[id]),
      el('p', 'arcade-best', top > 0 ? `Best: ${scoreText(top)}` : 'No score yet'),
      button(`Play ${GAME_NAMES[id]}`, 'arcade-play-button', () => hooks.play(id)),
    );
    list.append(li);
  }
  const calm = button('Calm speed', 'arcade-switch', hooks.toggleCalm);
  calm.id = 'arcade-calm';
  calm.setAttribute('aria-pressed', String(hooks.calm));
  const calmRow = el('p', 'arcade-calm-row');
  calmRow.append(calm, el('span', '', hooks.calm ? 'On: everything moves slower.' : 'Off.'));
  wrap.append(list, calmRow, scoreCard(board));
  return wrap;
}

/** The leaderboard card: the top 10 of each game, kept in this browser. */
export function scoreCard(board: Board): HTMLElement {
  const card = el('section', 'arcade-scores');
  card.setAttribute('aria-labelledby', 'arcade-scores-title');
  const title = el('h3', '', 'High scores');
  title.id = 'arcade-scores-title';
  const cols = el('div', 'arcade-score-cols');
  for (const id of GAME_IDS) {
    const col = el('div', 'arcade-score-col');
    col.append(el('h4', '', GAME_NAMES[id]));
    const entries = board[id];
    if (entries.length === 0) col.append(el('p', 'arcade-none', 'No scores yet.'));
    else {
      const ol = el('ol', '');
      for (const e of entries) {
        const li = el('li', '');
        li.append(el('span', 'arcade-score-num', scoreText(e.score)), el('span', '', day(e.at)));
        ol.append(li);
      }
      col.append(ol);
    }
    cols.append(col);
  }
  card.append(title, cols, el('p', 'arcade-note', 'Scores stay in this browser.'));
  return card;
}

export interface PanelAction {
  readonly label: string;
  readonly run: () => void;
}

/** A panel over the game: a title, a line or two, and its buttons (the first gets focus). */
export function panel(
  title: string,
  lines: readonly string[],
  actions: readonly PanelAction[],
): HTMLElement {
  const p = el('div', 'arcade-panel');
  p.setAttribute('role', 'group');
  p.setAttribute('aria-label', title);
  p.append(el('h3', '', title));
  for (const line of lines) p.append(el('p', '', line));
  const row = el('div', 'arcade-panel-actions');
  for (const a of actions) row.append(button(a.label, 'arcade-panel-button', a.run));
  p.append(row);
  return p;
}

/** Keyboard focus stays inside the arcade while it is open. */
export function trapTab(root: HTMLElement, e: KeyboardEvent): void {
  const items = [...root.querySelectorAll<HTMLElement>('button, [href], [tabindex="0"]')].filter(
    (b) => b.tabIndex >= 0 && !b.closest('[hidden]') && !(b as HTMLButtonElement).disabled,
  );
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) return;
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !root.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !root.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}
