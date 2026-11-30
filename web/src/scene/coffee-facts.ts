/**
 * Coffee talk, part 1: what one agent really did lately, read from its own log rows.
 * Only counts, minutes and a short topic word (a file name or "the tests") come out. Pure.
 */
import { commandKind, type CommandKind } from '../../../src/shared/celebrations';
import { truncate } from '../../../src/shared/labels';
import type { LogEntry } from '../../../src/shared/log';

/** Only rows from this far back count as "recent". */
export const RECENT_MS = 3 * 60 * 60 * 1000;
/** A test run at least this long is worth mentioning. */
export const LONG_TEST_MS = 2 * 60 * 1000;
/** A topic never gets longer than this on screen. */
export const TOPIC_MAX = 22;

export interface TalkFacts {
  /** Tasks finished (stop events). */
  readonly finished: number;
  /** Different files edited or written. */
  readonly files: number;
  readonly commits: number;
  readonly pushes: number;
  readonly buildsOk: number;
  readonly testsPassed: number;
  /** Tests passed after a test step had failed. */
  readonly fixedTests: boolean;
  /** Most failures of one step, and a short word for that step. */
  readonly retries: { readonly count: number; readonly topic: string } | null;
  /** The latest failure has not been followed by a success yet. */
  readonly stillFailing: string | null;
  /** Longest test run in whole minutes (0 when none was long). */
  readonly longTestMin: number;
}

const COMMAND_TOPIC: Record<CommandKind, string> = {
  tests: 'the tests',
  build: 'the build',
  install: 'that install',
  push: 'that push',
  pull: 'that pull',
  merge: 'that merge',
  commit: 'that commit',
};

/** Words in a step's description that name a well-known chore. */
const WORD_TOPIC: readonly (readonly [RegExp, string])[] = [
  [/\btest/i, 'the tests'],
  [/\bmigrat/i, 'that migration'],
  [/\bbuild|compile/i, 'the build'],
  [/\blint/i, 'the linter'],
  [/\btype.?check|\btsc\b/i, 'the type check'],
  [/\binstall/i, 'that install'],
  [/\bdeploy/i, 'that deploy'],
];

const FILE_LABEL = /^(?:Editing|Writing|Reading) (.+)$/;

/**
 * A short, safe word for what a log row was about: a file name, a chore ("the tests") or
 * "that step". Raw command text never comes out, only the kind of command.
 */
export function topicOf(label: string): string {
  const file = FILE_LABEL.exec(label)?.[1];
  if (file && file !== 'a file') return truncate(file, TOPIC_MAX);
  const command = label.startsWith('$ ') ? commandKind(label.slice(2)) : null;
  if (command) return COMMAND_TOPIC[command];
  if (label.startsWith('$ ')) return 'that command';
  return WORD_TOPIC.find(([re]) => re.test(label))?.[1] ?? 'that step';
}

const stepLabel = (e: LogEntry): string => e.text.replace(/^Failed: /, '');
const isTestStep = (e: LogEntry): boolean => topicOf(stepLabel(e)) === 'the tests';
const SUCCESS = new Set(['Tests passed', 'Build passed', 'Committed', 'Pushed']);
const isSuccess = (e: LogEntry): boolean => e.kind === 'stop' || SUCCESS.has(e.text);

function retriesOf(fails: readonly LogEntry[]): TalkFacts['retries'] {
  const counts = fails.reduce(
    (m, e) => new Map(m).set(topicOf(stepLabel(e)), (m.get(topicOf(stepLabel(e))) ?? 0) + 1),
    new Map<string, number>(),
  );
  const best = [...counts].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 2 ? { count: best[1], topic: best[0] } : null;
}

/** Longest gap between a test step starting and the agent's next row. */
function longestTest(rows: readonly LogEntry[]): number {
  let best = 0;
  rows.forEach((e, i) => {
    const next = rows[i + 1];
    if (e.kind === 'tool_start' && isTestStep(e) && next) best = Math.max(best, next.at - e.at);
  });
  return best >= LONG_TEST_MS ? Math.floor(best / 60_000) : 0;
}

function fileCount(rows: readonly LogEntry[]): number {
  const files = rows
    .filter((e) => e.kind === 'tool_start' && e.activityKind === 'typing')
    .map((e) => FILE_LABEL.exec(e.text)?.[1])
    .filter((f): f is string => !!f && f !== 'a file');
  return new Set(files).size;
}

function fixedTestsOf(rows: readonly LogEntry[]): boolean {
  const firstFail = rows.findIndex((e) => e.kind === 'tool_fail' && isTestStep(e));
  return firstFail >= 0 && rows.slice(firstFail).some((e) => e.text === 'Tests passed');
}

function stillFailingOf(rows: readonly LogEntry[]): string | null {
  const last = [...rows].reverse().find((e) => e.kind === 'tool_fail' || isSuccess(e));
  return last?.kind === 'tool_fail' ? topicOf(stepLabel(last)) : null;
}

/** What `agentId` did in the last few hours, from the (raw, never privacy-filtered) log. */
export function talkFacts(log: readonly LogEntry[], agentId: string, now: number): TalkFacts {
  const rows = log
    .filter((e) => e.agentId === agentId && now - e.at <= RECENT_MS && e.at <= now)
    .sort((a, b) => a.at - b.at);
  const count = (text: string) => rows.filter((e) => e.text === text).length;
  return {
    finished: rows.filter((e) => e.kind === 'stop').length,
    files: fileCount(rows),
    commits: count('Committed'),
    pushes: count('Pushed'),
    buildsOk: count('Build passed'),
    testsPassed: count('Tests passed'),
    fixedTests: fixedTestsOf(rows),
    retries: retriesOf(rows.filter((e) => e.kind === 'tool_fail')),
    stillFailing: stillFailingOf(rows),
    longTestMin: longestTest(rows),
  };
}
