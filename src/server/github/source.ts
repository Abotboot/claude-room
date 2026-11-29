/**
 * The real GitHub data source: your existing GitHub CLI login (`gh auth token`), held in
 * memory only, never written, logged, sent to the page or put in a URL.
 */
import { UserSchema } from './api-schemas';
import { createGithubClient, type FetchLike, type GithubClient } from './client';
import { collectGithub, type GithubData } from './collect';
import { GithubAuthFailed, GithubUnavailable, NOT_LOGGED_IN, NO_GH } from './errors';
import { resolveFolders } from './repos';
import { RunError, type CommandRunner } from './runner';

/** What the poller asks for: the data for these agent folders. Tests pass a fake one. */
export interface GithubSource {
  load(cwds: readonly string[]): Promise<GithubData>;
}

/** gh tokens: gho_…, ghp_…, github_pat_… (letters, digits and underscores). */
const TOKEN = /^[A-Za-z0-9_]{20,255}$/;

async function ghToken(run: CommandRunner): Promise<string> {
  let out: string;
  try {
    out = await run('gh', ['auth', 'token', '--hostname', 'github.com']);
  } catch (err) {
    throw new GithubUnavailable(err instanceof RunError && err.missing ? NO_GH : NOT_LOGGED_IN);
  }
  const token = out.trim();
  if (!TOKEN.test(token)) throw new GithubUnavailable(NOT_LOGGED_IN);
  return token;
}

export interface GhSourceOptions {
  readonly run: CommandRunner;
  readonly fetch: FetchLike;
  readonly now?: () => number;
  /** Folder check (tests use folders that do not exist). */
  readonly usable?: (cwd: string) => boolean;
}

export function createGhSource(opts: GhSourceOptions): GithubSource {
  let session: { client: GithubClient; login: string } | null = null;

  const connect = async () => {
    if (session) return session;
    const client = createGithubClient(await ghToken(opts.run), opts.fetch, opts.now);
    const user = await client.get('/user', UserSchema);
    if (!user) throw new GithubUnavailable(NOT_LOGGED_IN);
    session = { client, login: user.login };
    return session;
  };

  return {
    async load(cwds) {
      try {
        const { client, login } = await connect();
        const folders = await resolveFolders(opts.run, cwds, opts.usable);
        return await collectGithub(client, login, folders);
      } catch (err) {
        // A refused token (logged out, rotated) is read again from gh next time.
        if (err instanceof GithubAuthFailed) session = null;
        throw err;
      }
    },
  };
}
