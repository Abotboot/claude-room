import type { RoomEvent } from './events';
import type { AgentMeta } from './transcript-meta';

/** What a hidden secret looks like on screen. */
export const MASK = '***';

/** Upper bound on text we scan, so a huge payload can't make the regexes slow. */
const MAX_SCAN = 20_000;

type Rule = readonly [RegExp, string];

const SECRET_NAME =
  '[A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|PWD|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|CREDENTIALS?)[A-Za-z0-9_]*';

/** Order matters: whole blocks and key=value pairs first, then bare token shapes. */
const RULES: readonly Rule[] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, MASK],
  // Passwords inside URLs: scheme://user:pass@host
  [/([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+(@)/gi, `$1${MASK}$2`],
  // Authorization headers. Bearer values must contain a digit so prose like "Bearer tokens" stays.
  [/\b(Bearer\s+)(?=[^\s"']*\d)[A-Za-z0-9._~+/=-]{6,}/gi, `$1${MASK}`],
  [/(Authorization:\s*Basic\s+)[A-Za-z0-9+/=]{4,}/gi, `$1${MASK}`],
  // .env style assignments of secret-looking names: API_KEY=..., client_secret: ...
  [
    new RegExp(`\\b(${SECRET_NAME})(\\s*[=:]\\s*)(?!\\*\\*\\*)("[^"]*"|'[^']*'|[^\\s"']+)`, 'gi'),
    `$1$2${MASK}`,
  ],
  // CLI flags: --password=x, --token x, --api-key x
  [
    /(--(?:password|passwd|token|secret|api-key|apikey|auth)(?:=|\s+))(?!\*\*\*)[^\s"']+/gi,
    `$1${MASK}`,
  ],
  // Well-known token shapes.
  [/\bsk-[A-Za-z0-9_-]{16,}/g, MASK],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, MASK],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, MASK],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, MASK],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, MASK],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, MASK],
  // Long hex strings (keys, hashes of secrets).
  [/\b[0-9a-fA-F]{32,}\b/g, MASK],
];

/** Long base64-ish runs that mix lower, upper and digits look like keys, not words or paths. */
const LONG_RUN = /[A-Za-z0-9+_=-]{32,}/g;
const looksRandom = (s: string): boolean => /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s);

/** Hide secret-looking values in free text. Pure and idempotent. */
export function redactSecrets(text: string): string {
  if (!text) return text;
  const clipped = text.length > MAX_SCAN ? text.slice(0, MAX_SCAN) : text;
  const ruled = RULES.reduce((s, [re, to]) => s.replace(re, to), clipped);
  return ruled.replace(LONG_RUN, (run) => (looksRandom(run) ? MASK : run));
}

const opt = (s: string | null): string | null => (s === null ? null : redactSecrets(s));

/** Return a copy of the event with every human-readable string redacted. */
export function redactEvent(e: RoomEvent): RoomEvent {
  return {
    ...e,
    cwd: redactSecrets(e.cwd),
    project: redactSecrets(e.project),
    agentType: opt(e.agentType),
    activity: e.activity ? { ...e.activity, label: redactSecrets(e.activity.label) } : null,
    message: opt(e.message),
    recipient: opt(e.recipient),
    effect: e.effect?.label ? { ...e.effect, label: redactSecrets(e.effect.label) } : e.effect,
  };
}

/** Return a copy of transcript meta with todo and thought text redacted (both come straight from transcripts). */
export function redactMeta(meta: AgentMeta): AgentMeta {
  return {
    ...meta,
    todos: meta.todos?.map((t) => ({ ...t, content: redactSecrets(t.content) })) ?? null,
    ...(typeof meta.thought === 'string' ? { thought: redactSecrets(meta.thought) } : {}),
  };
}
