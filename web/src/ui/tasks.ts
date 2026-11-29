import type { Agent } from '../../../src/shared/state';
import { columnMoves, toColumns, type Column, type Todo } from '../../../src/shared/todos';
import { COLUMNS } from '../scene/board';
import { copyButton } from './copy';

const TITLE: Record<Column, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };
const $ = (id: string) => document.getElementById(id) as HTMLElement;

/** Text-only element builder: todo text is agent output and never becomes HTML. */
const el = (tag: string, cls: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Sidebar "Tasks" panel: the selected (or latest) agent's todos as sticky notes. */
export class TasksPanel {
  private ownerId: string | null = null;
  private todos: readonly Todo[] = [];

  /** `resume`: the command to get back into this agent's session, or null (privacy, phone). */
  render(agent: Agent | null, selected: boolean, resume: string | null = null): void {
    const box = $('tasks');
    box.hidden = agent === null;
    if (!agent) {
      this.ownerId = null;
      this.todos = [];
      return;
    }
    const sameOwner = agent.id === this.ownerId;
    if (sameOwner && agent.todos === this.todos && box.dataset.selected === String(selected))
      return;
    const moved = new Set(sameOwner ? columnMoves(this.todos, agent.todos) : []);
    this.ownerId = agent.id;
    this.todos = agent.todos;
    box.dataset.selected = String(selected);
    const slot = $('tasks-resume');
    if (resume) slot.replaceChildren(copyButton('Copy resume command', resume, 'tasks-resume-btn'));
    else slot.replaceChildren();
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
