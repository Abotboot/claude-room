/**
 * The words on the "While you were away" card, one clickable line each. Pure. In privacy
 * mode the card shows counts only: no agent names, failure text or pull request titles.
 */
import { AWAY_TOP, type AwayAgent, type AwaySummary } from './away';
import type { GithubChange } from './away-github';
import { CHECK_TEXT } from './github';

export type AwayTarget =
  | { readonly kind: 'agent'; readonly agent: AwayAgent }
  | { readonly kind: 'github' }
  | { readonly kind: 'stats' };

export type AwayTone = 'done' | 'wait' | 'fail' | 'tasks' | 'github' | 'cost' | 'note';

export interface AwayLine {
  /** Stable and unique within one card. */
  readonly key: string;
  readonly text: string;
  readonly tone: AwayTone;
  readonly target: AwayTarget | null;
}

export interface AwayWords {
  readonly privacy: boolean;
  /** Clock time, e.g. "14:05". */
  readonly time: (ms: number) => string;
  readonly usd: (n: number) => string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const agentTarget = (agent: AwayAgent): AwayTarget => ({ kind: 'agent', agent });

/** "Since 14:05", the card's subtitle. */
export const awaySince = (s: AwaySummary, w: AwayWords): string => `Since ${w.time(s.from)}`;

function finishedLines(s: AwaySummary, w: AwayWords): AwayLine[] {
  const n = s.finished.length;
  if (n === 0) return [];
  if (w.privacy)
    return [{ key: 'done', text: `${plural(n, 'agent')} finished`, tone: 'done', target: null }];
  const shown = s.finished.slice(0, AWAY_TOP).map((f): AwayLine => ({
    key: `done:${f.agent.id}`,
    text: `${f.agent.name} finished at ${w.time(f.at)}`,
    tone: 'done',
    target: agentTarget(f.agent),
  }));
  const more = n - shown.length;
  if (more <= 0) return shown;
  const rest: AwayLine = {
    key: 'done:more',
    text: `And ${more} more finished`,
    tone: 'done',
    target: null,
  };
  return [...shown, rest];
}

function waitingLines(s: AwaySummary, w: AwayWords): AwayLine[] {
  const n = s.waiting.length;
  if (n === 0) return [];
  if (w.privacy) {
    const text = n === 1 ? '1 agent is waiting for you' : `${n} agents are waiting for you`;
    return [{ key: 'wait', text, tone: 'wait', target: null }];
  }
  return s.waiting.slice(0, AWAY_TOP).map((x) => ({
    key: `wait:${x.agent.id}`,
    text: `${x.agent.name} is waiting for you since ${w.time(x.since)}`,
    tone: 'wait',
    target: agentTarget(x.agent),
  }));
}

function failLines(s: AwaySummary, w: AwayWords): AwayLine[] {
  if (s.failCount === 0) return [];
  const top = s.failures[0];
  const head: AwayLine = {
    key: 'fail',
    text: `${plural(s.failCount, 'step')} failed`,
    tone: 'fail',
    target: w.privacy || !top ? null : agentTarget(top.agent),
  };
  if (w.privacy) return [head];
  const each = s.failures.map((f, i): AwayLine => ({
    key: `fail:${i}`,
    text: f.count > 1 ? `${f.text} (${f.count} times)` : f.text,
    tone: 'fail',
    target: agentTarget(f.agent),
  }));
  return [head, ...each];
}

function tasksLine(s: AwaySummary, w: AwayWords): AwayLine[] {
  if (s.tasksDone === 0) return [];
  const by = !w.privacy && s.tasksBy ? s.tasksBy : null;
  const text = `${plural(s.tasksDone, 'task')} done${by ? `, most by ${by.name}` : ''}`;
  return [{ key: 'tasks', text, tone: 'tasks', target: by ? agentTarget(by) : null }];
}

function githubText(c: GithubChange): string {
  switch (c.kind) {
    case 'opened':
      return `New pull request ${c.key}: ${c.title}`;
    case 'closed':
      return `${c.key} was merged or closed: ${c.title}`;
    case 'checks':
      return `${c.key} ${CHECK_TEXT[c.checks]}: ${c.title}`;
  }
}

function githubLines(s: AwaySummary, w: AwayWords): AwayLine[] {
  const n = s.github.length;
  if (n === 0) return [];
  const github: AwayTarget = { kind: 'github' };
  if (w.privacy)
    return [
      { key: 'github', text: `${plural(n, 'GitHub change')}`, tone: 'github', target: github },
    ];
  return s.github.slice(0, AWAY_TOP + 1).map((c) => ({
    key: `github:${c.kind}:${c.key}`,
    text: githubText(c),
    tone: 'github',
    target: github,
  }));
}

const PARTIAL: AwayLine = {
  key: 'partial',
  text: 'Counts may be incomplete: there was too much to read.',
  tone: 'note',
  target: null,
};

/**
 * Every line on the card, most urgent first: waiting, failures, finished, tasks, GitHub, cost,
 * then a note when the history was cut short.
 */
export function awayLines(s: AwaySummary, w: AwayWords): readonly AwayLine[] {
  const cost: AwayLine[] =
    s.costUsd === null
      ? []
      : [
          {
            key: 'cost',
            text: `About ${w.usd(s.costUsd)} spent`,
            tone: 'cost',
            target: { kind: 'stats' },
          },
        ];
  return [
    ...waitingLines(s, w),
    ...failLines(s, w),
    ...finishedLines(s, w),
    ...tasksLine(s, w),
    ...githubLines(s, w),
    ...cost,
    ...(s.partial ? [PARTIAL] : []),
  ];
}
