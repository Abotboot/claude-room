import { describe, expect, it } from 'vitest';
import { createRoom } from '../src/shared/reducer';
import type { Agent, RoomState } from '../src/shared/state';
import { toColumns, type Todo } from '../src/shared/todos';
import { BOARD, NOTES_PER_COLUMN, boardNotes, stepToward } from '../web/src/scene/board';
import { Selection, taskAgent, wallAgent } from '../web/src/ui/selection';

const todo = (id: string, status: Todo['status']): Todo => ({ id, text: id, status });
const inside = (n: { x: number; y: number; w: number; h: number }) =>
  n.x >= BOARD.x &&
  n.y >= BOARD.y &&
  n.x + n.w <= BOARD.x + BOARD.w &&
  n.y + n.h <= BOARD.y + BOARD.h;

describe('boardNotes', () => {
  it('places each card in its column, inside the whiteboard', () => {
    const { notes } = boardNotes(
      toColumns([todo('a', 'pending'), todo('b', 'in_progress'), todo('c', 'completed')]),
    );
    expect(notes.map((n) => [n.id, n.column])).toEqual([
      ['a', 'todo'],
      ['b', 'doing'],
      ['c', 'done'],
    ]);
    for (const n of notes) expect(inside(n), n.id).toBe(true);
    const [a, b, c] = notes;
    expect(a!.x).toBeLessThan(b!.x);
    expect(b!.x).toBeLessThan(c!.x);
  });

  it('stacks cards without overlap', () => {
    const { notes } = boardNotes(toColumns(['1', '2', '3', '4'].map((id) => todo(id, 'pending'))));
    const keys = new Set(notes.map((n) => `${n.x},${n.y}`));
    expect(keys.size).toBe(4);
    for (const n of notes) expect(inside(n)).toBe(true);
  });

  it('counts the cards that do not fit', () => {
    const many = Array.from({ length: NOTES_PER_COLUMN + 4 }, (_, i) => todo(`t${i}`, 'completed'));
    const { notes, hidden } = boardNotes(toColumns(many));
    expect(notes).toHaveLength(NOTES_PER_COLUMN);
    expect(hidden).toEqual({ todo: 0, doing: 0, done: 4 });
  });
});

describe('stepToward', () => {
  it('moves at most the step and lands exactly', () => {
    expect(stepToward({ x: 0, y: 0 }, { x: 10, y: 0 }, 4)).toEqual({ x: 4, y: 0 });
    expect(stepToward({ x: 8, y: 0 }, { x: 10, y: 0 }, 4)).toEqual({ x: 10, y: 0 });
    const p = { x: 3, y: 3 };
    expect(stepToward(p, { x: 3, y: 3 }, 4)).toBe(p);
  });
});

describe('taskAgent', () => {
  const agent = (
    id: string,
    updatedAt: number,
    todos: Todo[],
    status: Agent['status'] = 'working',
  ) => ({ id, updatedAt, todos, status }) as unknown as Agent;
  const room = (...agents: Agent[]): RoomState => ({
    ...createRoom(),
    agents: Object.fromEntries(agents.map((a) => [a.id, a])),
  });
  const s = room(agent('a', 10, [todo('x', 'pending')]), agent('b', 20, []));

  it('uses the selected agent even with no todos', () => {
    expect(taskAgent(s, 'b')?.id).toBe('b');
  });
  it('falls back to the most recent agent with todos', () => {
    expect(taskAgent(s, null)?.id).toBe('a');
    expect(taskAgent(s, 'gone')?.id).toBe('a');
    expect(taskAgent(room(agent('z', 1, [], 'leaving')), 'z')).toBeNull();
  });
});

describe('wallAgent', () => {
  const agent = (id: string, updatedAt: number, todos: Todo[]) =>
    ({ id, updatedAt, todos, status: 'working' }) as unknown as Agent;
  const s: RoomState = {
    ...createRoom(),
    agents: {
      a: agent('a', 10, [todo('x', 'pending')]),
      b: agent('b', 30, []),
      c: agent('c', 20, [todo('y', 'pending')]),
    },
  };
  it('shows the selected agent on the wall only when it has todos', () => {
    expect(wallAgent(s, 'a')?.id).toBe('a');
    expect(wallAgent(s, 'b')?.id).toBe('c');
    expect(wallAgent(s, null)?.id).toBe('c');
  });
});

describe('Selection', () => {
  it('toggles and notifies only on change', () => {
    const sel = new Selection();
    const seen: Array<string | null> = [];
    sel.subscribe((id) => seen.push(id));
    sel.toggle('a');
    sel.set('a');
    sel.toggle('b');
    sel.toggle('b');
    expect(seen).toEqual(['a', 'b', null]);
    expect(sel.id).toBeNull();
  });
});
