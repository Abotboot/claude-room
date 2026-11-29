import type { Agent } from '../../../src/shared/state';
import { columnMoves, toColumns, type Column, type Todo } from '../../../src/shared/todos';
import { COLUMNS } from '../scene/board';
import { copyButton } from './copy';
import { rebuildKeepingFocus } from './keep-focus';

const TITLE: Record<Column, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };
const $ = (id: string) => document.getElementById(id) as HTMLElement;

/** Text-only element builder: todo text is agent output and never becomes HTML. */
const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

function actionButton(text: string, focus: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'tasks-resume-btn', text) as HTMLButtonElement;
  b.type = 'button';
  b.dataset.focus = focus;
  b.addEventListener('click', onClick);
  return b;
}

/** Sidebar "Tasks" panel: the selected (or latest) agent's todos as sticky notes. */
export class TasksPanel {
  private ownerId: string | null = null;
  private todos: readonly Todo[] = [];

  /** `resume`: the command to get back into this agent's session, or null (privacy, phone). */
  /** `onTalk`: opens this agent's conversation, or null where that is not allowed (privacy). */
  /** `onDesk`: zooms into this agent's desk (the keyboard way to the desk card and monitor). */
  render(
    agent: Agent | null,
    selected: boolean,
    resume: string | null = null,
    onTalk: (() => void) | null = null,
    onDesk: (() => void) | null = null,
  ): void {
    const box = $('tasks');
    box.hidden = agent === null;
    if (!agent) {
      this.ownerId = null;
      this.todos = [];
      return;
    }
    const sameOwner = agent.id === this.ownerId;
    const actions = `${resume ?? ''}|${onTalk !== null}|${onDesk !== null}`;
    if (
      sameOwner &&
      agent.todos === this.todos &&
      box.dataset.selected === String(selected) &&
      box.dataset.actions === actions
    )
      return;
    box.dataset.actions = actions;
    const moved = new Set(sameOwner ? columnMoves(this.todos, agent.todos) : []);
    this.ownerId = agent.id;
    this.todos = agent.todos;
    box.dataset.selected = String(selected);
    const slot = $('tasks-resume');
    const buttons: HTMLElement[] = [];
    if (onDesk) {
      const desk = actionButton('Desk', 'desk', onDesk);
      desk.title = 'Zoom into this agent’s desk: its screen, notes and latest steps';
      buttons.push(desk);
    }
    if (onTalk) {
      const talk = actionButton('Conversation', 'talk', onTalk);
      talk.title = 'What you asked and what it answered and ran, live';
      buttons.push(talk);
    }
    if (resume) {
      const copy = copyButton('Copy resume command', resume, 'tasks-resume-btn');
      copy.dataset.focus = 'copy';
      buttons.push(copy);
    }
    // Picking another agent rebuilds the buttons: a focused one keeps focus.
    rebuildKeepingFocus(slot, () => slot.replaceChildren(...buttons));
    $('tasks-who').textContent = agent.name;
    $('tasks-hint').textContent = selected
      ? 'Selected. Choose it again to clear.'
      : 'Latest list. Choose a character to see theirs.';
    $('tasks-empty').hidden = agent.todos.length > 0;
    const board = $('tasks-board');
    board.hidden = agent.todos.length === 0;
    const cols = toColumns(agent.todos);
    board.replaceChildren(...COLUMNS.map((c) => this.column(c, cols[c], moved)));
  }

  private column(col: Column, todos: readonly Todo[], moved: ReadonlySet<string>): HTMLElement {
    const wrap = el('div', `kcol kcol-${col}`);
    wrap.append(el('h3', '', `${TITLE[col]} · ${todos.length}`));
    const list = el('ul', '');
    list.append(
      ...todos.map((t) => el('li', `note note-${col}${moved.has(t.id) ? ' moved' : ''}`, t.text)),
    );
    wrap.append(list);
    return wrap;
  }
}
