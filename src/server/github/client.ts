/**
 * A tiny GitHub REST client: GET only, only https://api.github.com, the token in a header
 * (never in a URL), size-capped answers and every body checked with a zod schema.
 */
import type { ZodType } from 'zod';
import { GithubAuthFailed, GithubFailed, GithubRateLimited } from './errors';

export const API_ORIGIN = 'https://api.github.com';
const TIMEOUT_MS = 10_000;
/** A page of 50 pull requests is well under this. */
export const MAX_BODY_BYTES = 3_000_000;
/** When GitHub does not say how long to wait. */
const DEFAULT_WAIT_MS = 15 * 60_000;

/** Paths we build ourselves: letters, digits and a few separators, nothing that leaves the API. */
const SAFE_PATH = /^\/[A-Za-z0-9._~/-]+(\?[A-Za-z0-9._~=&:@%+-]*)?$/;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface GithubClient {
  /** GET a path on api.github.com and validate the body; null for 403/404 when allowed. */
  get<T>(path: string, schema: ZodType<T>, opts?: { optional?: boolean }): Promise<T | null>;
}

/** When to try again after a rate limit, from GitHub's headers. */
export function rateLimitReset(headers: Headers, now: number): number | null {
  const remaining = headers.get('x-ratelimit-remaining');
  const retryAfter = Number(headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return now + retryAfter * 1000;
  if (remaining !== '0') return null;
  const reset = Number(headers.get('x-ratelimit-reset'));
  return Number.isFinite(reset) && reset > 0 ? reset * 1000 : now + DEFAULT_WAIT_MS;
}

export function apiUrl(path: string): string {
  if (!SAFE_PATH.test(path) || path.includes('..') || path.includes('//'))
    throw new GithubFailed('refused an unsafe GitHub path');
  const url = new URL(path, API_ORIGIN);
  if (url.origin !== API_ORIGIN) throw new GithubFailed('refused a non-GitHub URL');
  return url.href;
}

async function readCapped(res: Response): Promise<string> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES)
    throw new GithubFailed('GitHub answer too large');
  const text = await res.text();
  if (text.length > MAX_BODY_BYTES) throw new GithubFailed('GitHub answer too large');
  return text;
}

export function createGithubClient(
  token: string,
  fetcher: FetchLike,
  now: () => number = Date.now,
): GithubClient {
  return {
    async get(path, schema, opts = {}) {
      const res = await fetcher(apiUrl(path), {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'x-github-api-version': '2022-11-28',
          'user-agent': 'claude-room',
        },
      }).catch(() => {
        throw new GithubFailed('Could not reach GitHub');
      });
      if (res.status === 401) throw new GithubAuthFailed('GitHub refused the gh login');
      if (res.status === 403 || res.status === 429) {
        const reset = rateLimitReset(res.headers, now());
        if (reset !== null) throw new GithubRateLimited(reset);
      }
      if ((res.status === 403 || res.status === 404) && opts.optional) return null;
      if (!res.ok) throw new GithubFailed(`GitHub answered ${res.status}`);
      let body: unknown;
      try {
        body = JSON.parse(await readCapped(res));
      } catch (err) {
        if (err instanceof GithubFailed) throw err;
        throw new GithubFailed('GitHub sent something that is not JSON');
      }
      const parsed = schema.safeParse(body);
      if (!parsed.success) throw new GithubFailed('GitHub sent an answer we do not understand');
      return parsed.data;
    },
  };
}
