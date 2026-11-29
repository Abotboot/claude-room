/**
 * Fakes for GitHub in the office: a clock, a gh/git runner and an api.github.com that answer
 * from tables. Tests never run the real gh or git and never reach GitHub.
 */
import type { Clock } from '../../src/server/github/poller';
import { RunError, type CommandRunner, type Program } from '../../src/server/github/runner';
import type { FetchLike } from '../../src/server/github/client';

export interface FakeClock extends Clock {
  advance(ms: number): Promise<void>;
  pending(): number;
}

/** Timers that fire only when the test moves time forward. */
export function fakeClock(start = 1_000_000): FakeClock {
  let now = start;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const flush = () => new Promise<void>((r) => setImmediate(r));
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = ++seq;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout(h) {
      timers.delete(h as number);
    },
    pending: () => timers.size,
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await flush();
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = Math.max(now, due[1].at);
        due[1].fn();
      }
      now = end;
      await flush();
    },
  };
}

export type RunAnswer = string | 'missing' | 'fail';

/** Answers `gh` / `git` calls from a table keyed by "program arg arg…". */
export function fakeRunner(table: Record<string, RunAnswer>): CommandRunner & {
  calls: string[];
} {
  const calls: string[] = [];
  const run = (program: Program, args: readonly string[]) => {
    const key = [program, ...args].join(' ');
    calls.push(key);
    const answer = table[key];
    if (answer === undefined || answer === 'fail')
      return Promise.reject(new RunError(`${program} failed`, false));
    if (answer === 'missing') return Promise.reject(new RunError(`${program} failed`, true));
    return Promise.resolve(answer);
  };
  return Object.assign(run, { calls });
}

export interface FakeAnswer {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

/** api.github.com from a table keyed by path (with query); unknown paths answer 404. */
export function fakeGithub(table: Record<string, FakeAnswer>): FetchLike & {
  requests: { url: string; init: RequestInit }[];
} {
  const requests: { url: string; init: RequestInit }[] = [];
  const fetcher = (url: string, init: RequestInit) => {
    requests.push({ url, init });
    const u = new URL(url);
    const a = table[u.pathname + u.search] ?? { status: 404, body: { message: 'Not Found' } };
    return Promise.resolve(
      new Response(JSON.stringify(a.body ?? {}), {
        status: a.status ?? 200,
        headers: { 'content-type': 'application/json', ...a.headers },
      }),
    );
  };
  return Object.assign(fetcher, { requests });
}

export const SHA_A = 'a'.repeat(40);
export const SHA_B = 'b'.repeat(40);

export const pull = (over: {
  number: number;
  login: string;
  ref: string;
  sha?: string;
  repo?: string;
  /** Where the branch lives when it is not the repository itself (a fork). */
  headRepo?: string;
  title?: string;
  reviewers?: string[];
}) => ({
  number: over.number,
  title: over.title ?? `PR ${over.number}`,
  html_url: `https://github.com/${over.repo ?? 'octo/app'}/pull/${over.number}`,
  draft: false,
  user: { login: over.login },
  head: {
    ref: over.ref,
    sha: over.sha ?? SHA_A,
    repo: { full_name: over.headRepo ?? over.repo ?? 'octo/app' },
  },
  requested_reviewers: (over.reviewers ?? []).map((login) => ({ login })),
});
