import { describe, expect, it } from 'vitest';
import { controlFor, pressesButton, timeLeft } from '../web/src/games/arcade/game';
import {
  bannerText,
  isNewWait,
  newWaits,
  newestWaiting,
  waitingAgent,
  waitingAgents,
} from '../web/src/games/arcade/needs-you';
import { boardNumber, textCells, textWidth } from '../web/src/games/arcade/pixel-font';
import {
  addScore,
  best,
  bests,
  emptyBoard,
  loadBoard,
  parseBoard,
  resultLine,
  saveBoard,
  SCORES_KEY,
  scoreText,
  TOP,
  type ScoreStore,
} from '../web/src/games/arcade/scores';
import type { Agent, RoomState } from '../src/shared/state';

const memory = (): ScoreStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
};

describe('arcade high scores', () => {
  it('keeps the top ten, best first, and says where a new score landed', () => {
    let board = emptyBoard();
    for (let i = 1; i <= 12; i++) board = addScore(board, 'merge', { score: i * 10, at: i }).board;
    expect(board.merge).toHaveLength(TOP);
    expect(best(board, 'merge')).toBe(120);
    expect(board.merge.at(-1)?.score).toBe(30);
    expect(addScore(board, 'merge', { score: 5, at: 99 }).rank).toBeNull();
    expect(addScore(board, 'merge', { score: 115, at: 99 }).rank).toBe(2);
    expect(addScore(board, 'dash', { score: 0, at: 1 }).rank).toBeNull();
    expect(bests(board)).toEqual([120, 0, 0]);
  });

  it('reads back what it saved and ignores anything broken', () => {
    const store = memory();
    const board = addScore(emptyBoard(), 'dash', { score: 77, at: 5 }).board;
    expect(saveBoard(board, store)).toBe(true);
    expect(loadBoard(store)).toEqual(board);
    store.data.set(SCORES_KEY, '{nope');
    expect(loadBoard(store)).toEqual(emptyBoard());
    expect(parseBoard('null')).toEqual(emptyBoard());
    expect(parseBoard(null)).toEqual(emptyBoard());
    const odd = parseBoard(
      JSON.stringify({ merge: [{ score: 1.7, at: 1 }, { score: -1, at: 1 }, 'x'], dash: 3 }),
    );
    expect(odd.merge).toEqual([{ score: 1, at: 1 }]);
    expect(odd.dash).toEqual([]);
  });

  it('never throws when storage is missing or refuses', () => {
    const broken: ScoreStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(loadBoard(broken)).toEqual(emptyBoard());
    expect(saveBoard(emptyBoard(), broken)).toBe(false);
    expect(saveBoard(emptyBoard(), null)).toBe(false);
    expect(loadBoard(null)).toEqual(emptyBoard());
  });

  it('says how a finished game went, and never calls zero points a miss of the top ten', () => {
    expect(resultLine(0, null)).toBe('No points this time. Have another go!');
    expect(resultLine(40, 1)).toBe('A new best score!');
    expect(resultLine(40, 3)).toBe('Number 3 on your high scores.');
    expect(resultLine(40, null)).toBe('Not in your top 10 this time.');
  });

  it('writes scores plainly', () => {
    expect(scoreText(1240)).toBe('1,240');
    expect(scoreText(12)).toBe('12');
    expect(boardNumber(123_456)).toBe('99999');
    expect(boardNumber(-3)).toBe('0');
  });
});

describe('the office score board font', () => {
  it('draws digits as cells and measures lines', () => {
    expect(textCells('1')).toHaveLength(8);
    expect(textCells('?')).toEqual([]);
    expect(textWidth('12')).toBe(7);
    expect(textWidth('')).toBe(0);
    expect(Math.max(...textCells('11').map(([x]) => x))).toBe(6);
  });
});

const agent = (id: string, waitingSince: number | null): Agent =>
  ({ id, name: `Agent ${id}`, waitingSince }) as unknown as Agent;

describe('pausing when an agent needs you', () => {
  it('finds the first waiting agent in the queue, and each new wait once', () => {
    const state: RoomState = {
      agents: { a: agent('a', null), b: agent('b', 50) },
      bossQueue: ['gone', 'a', 'b'],
      deskCount: 6,
    };
    const w = waitingAgent(state);
    expect(w).toEqual({ id: 'b', name: 'Agent b', key: 'b:50', since: 50 });
    expect(waitingAgent(null)).toBeNull();
    expect(waitingAgent({ ...state, bossQueue: [] })).toBeNull();
    expect(isNewWait(w, new Set())).toBe(true);
    expect(isNewWait(w, new Set(['b:50']))).toBe(false);
    expect(isNewWait(null, new Set())).toBe(false);
    if (w) expect(bannerText(w)).toBe('Agent b needs you.');
  });

  it('sees a second question while one agent is already waiting', () => {
    const one: RoomState = {
      agents: { docs: agent('docs', 100), api: agent('api', null) },
      bossQueue: ['docs', 'api'],
      deskCount: 6,
    };
    const seen = new Set(waitingAgents(one).map((w) => w.key));
    expect(newWaits(waitingAgents(one), seen)).toEqual([]);
    const two: RoomState = { ...one, agents: { ...one.agents, api: agent('api', 200) } };
    const all = waitingAgents(two);
    expect(all.map((w) => w.id)).toEqual(['docs', 'api']);
    expect(newWaits(all, seen).map((w) => w.key)).toEqual(['api:200']);
    const newest = newestWaiting(all);
    expect(newest?.id).toBe('api');
    if (newest) {
      expect(bannerText(newest, all.length - 1)).toBe('Agent api needs you. +1 more');
      expect(bannerText(newest, 0)).toBe('Agent api needs you.');
    }
    expect(newestWaiting([])).toBeNull();
  });
});

describe('arcade controls', () => {
  it('maps arrows, WASD, Space and Enter, and ignores other keys', () => {
    expect(['ArrowLeft', 'a', 'A'].map(controlFor)).toEqual(['left', 'left', 'left']);
    expect(['ArrowRight', 'd', 'D'].map(controlFor)).toEqual(['right', 'right', 'right']);
    expect(['ArrowUp', 'w', 'W'].map(controlFor)).toEqual(['up', 'up', 'up']);
    expect(['ArrowDown', 's', 'S'].map(controlFor)).toEqual(['down', 'down', 'down']);
    expect([' ', 'Enter'].map(controlFor)).toEqual(['action', 'action']);
    expect(controlFor('q')).toBeNull();
  });

  it('leaves Enter and Space to a focused button (Pause, Quit), not the game', () => {
    expect(pressesButton('Enter', true)).toBe(true);
    expect(pressesButton(' ', true)).toBe(true);
    expect(pressesButton('Enter', false)).toBe(false);
    expect(pressesButton('ArrowUp', true)).toBe(false);
    expect(pressesButton('Escape', true)).toBe(false);
  });

  it('says the time left in minutes and seconds', () => {
    expect(timeLeft(0, 180_000)).toBe('3:00 left');
    expect(timeLeft(55_500, 180_000)).toBe('2:05 left');
    expect(timeLeft(999_999, 180_000)).toBe('0:00 left');
  });
});
