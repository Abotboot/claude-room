/**
 * Repo hygiene scan: finds personal data (home directories, email addresses) and secrets
 * (tokens, private keys) in text. Pure, so it can be unit tested; tests/hygiene.test.ts runs
 * it over every tracked file on each `pnpm test`.
 */

export type FindingKind = 'home-path' | 'email' | 'token' | 'private-key';

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly kind: FindingKind;
  /** First few characters only, so a report never repeats the full value. */
  readonly excerpt: string;
}

interface Rule {
  readonly kind: FindingKind;
  readonly pattern: RegExp;
  readonly allowed?: (match: string) => boolean;
}

/** Longest stretch of a line that is scanned. */
export const MAX_LINE_SCAN = 4_000;
const EXCERPT_CHARS = 6;

const BINARY_EXT = /\.(?:png|jpe?g|gif|webp|ico|icns|woff2?|ttf|otf|mp3|wav|ogg|zip|gz)$/i;
const SKIPPED_FILES = new Set(['pnpm-lock.yaml']);

/** Folders whose files may hold deliberately fake secrets (redaction test fixtures). */
const FAKE_SECRET_DIRS = ['tests/', 'e2e/'];

/** Generic names used in docs and fixtures instead of a real user. */
const PLACEHOLDER_USERS = new Set([
  'dev',
  'you',
  'user',
  'me',
  'runner',
  'example',
  'name',
  'username',
  'shared',
  'public',
  'default',
]);

/** The user name is the last segment of a home-path match ("/Users/<name>"). */
const isPlaceholderHome = (match: string): boolean =>
  PLACEHOLDER_USERS.has((match.split(/[\\/]/).pop() ?? '').toLowerCase());

const ALLOWED_EMAIL_DOMAIN =
  /(?:^|\.)(?:example\.(?:com|org|net)|local|localhost|test|invalid|users\.noreply\.github\.com)$/i;
const ALLOWED_EMAILS = new Set(['noreply@anthropic.com', 'git@github.com']);

const isAllowedEmail = (match: string): boolean => {
  const domain = match.slice(match.indexOf('@') + 1);
  return ALLOWED_EMAILS.has(match.toLowerCase()) || ALLOWED_EMAIL_DOMAIN.test(domain);
};

const RULES: readonly Rule[] = [
  {
    kind: 'home-path',
    pattern: /(?:\/Users|\/home|[A-Za-z]:[\\/]Users)[\\/][A-Za-z0-9._-]+/g,
    allowed: isPlaceholderHome,
  },
  {
    kind: 'email',
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g,
    allowed: isAllowedEmail,
  },
  {
    kind: 'token',
    pattern:
      /\b(?:sk-ant-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|lin_api_[A-Za-z0-9]{20,}|npm_[A-Za-z0-9]{30,})/g,
  },
  { kind: 'private-key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
];

const SECRET_KINDS: ReadonlySet<FindingKind> = new Set(['token', 'private-key']);

/** Whether a tracked file is text worth scanning. */
export const isScannable = (file: string): boolean =>
  !BINARY_EXT.test(file) && !SKIPPED_FILES.has(file.split('/').pop() ?? file);

const mayHoldFakeSecrets = (file: string): boolean =>
  FAKE_SECRET_DIRS.some((dir) => file.startsWith(dir));

function scanLine(file: string, line: string, lineNo: number, rules: readonly Rule[]): Finding[] {
  const text = line.slice(0, MAX_LINE_SCAN);
  return rules.flatMap((rule) =>
    [...text.matchAll(rule.pattern)]
      .map((m) => m[0])
      .filter((match) => !(rule.allowed?.(match) ?? false))
      .map((match) => ({
        file,
        line: lineNo,
        kind: rule.kind,
        excerpt: `${match.slice(0, EXCERPT_CHARS)}…`,
      })),
  );
}

/** Every personal-data or secret finding in one file's text. */
export function scanText(file: string, text: string): Finding[] {
  const rules = mayHoldFakeSecrets(file) ? RULES.filter((r) => !SECRET_KINDS.has(r.kind)) : RULES;
  return text.split('\n').flatMap((line, i) => scanLine(file, line, i + 1, rules));
}
