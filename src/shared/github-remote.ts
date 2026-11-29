/** Which github.com repository a git remote URL points to. Pure; anything else is ignored. */
import { OWNER, REPO_NAME } from './github';

export interface RepoRef {
  readonly owner: string;
  readonly repo: string;
}

const SCP = /^(?:[A-Za-z0-9._-]+@)?github\.com:([^/]+)\/([^/]+?)(?:\.git)?\/?$/i;
const SCHEMES = new Set(['https:', 'ssh:', 'git:', 'git+ssh:', 'ssh+git:']);
const MAX_REMOTE = 2048;

const checked = (owner: string, repo: string): RepoRef | null =>
  OWNER.test(owner) && REPO_NAME.test(repo) ? { owner, repo } : null;

function fromUrl(raw: string): RepoRef | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!SCHEMES.has(url.protocol) || url.hostname.toLowerCase() !== 'github.com') return null;
  if (url.search || url.hash) return null;
  const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
  if (parts.length !== 2) return null;
  const [owner = '', name = ''] = parts;
  return checked(owner, name.replace(/\.git$/i, ''));
}

/**
 * owner/repo for github.com remotes (https, ssh and the scp-like git@github.com:o/r form);
 * null for any other host, GitHub Enterprise, local paths or anything odd.
 */
export function parseGithubRemote(remote: string): RepoRef | null {
  const raw = remote.trim();
  if (!raw || raw.length > MAX_REMOTE || /\s/.test(raw)) return null;
  const scp = SCP.exec(raw);
  if (scp) return checked(scp[1] ?? '', scp[2] ?? '');
  return fromUrl(raw);
}

export const slug = (r: RepoRef): string => `${r.owner}/${r.repo}`;
