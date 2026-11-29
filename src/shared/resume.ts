/** The command that gets you back into a Claude Code session. Pure. */

const SESSION_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** POSIX single-quoting: everything literal, a ' becomes '\'' . */
const shellQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** `cd '<folder>' && claude --resume <id>`, or null when it can't be built safely. */
export function resumeCommand(cwd: string, sessionId: string): string | null {
  if (!cwd || !SESSION_ID.test(sessionId)) return null;
  return `cd ${shellQuote(cwd)} && claude --resume ${sessionId}`;
}
