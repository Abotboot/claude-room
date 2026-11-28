/** The approvals audit log: private to the user, one JSON line per decision, size-capped. */
import { appendFileSync, chmodSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

/** Past this size the log moves to approvals.log.1 (one old file is kept). */
export const MAX_AUDIT_BYTES = 5_000_000;

/**
 * Best effort at server start: create the room dir (0700) and tighten an existing log to 0600.
 * Never throws; if the log still cannot be written, decisions fail closed later.
 */
export function prepareAuditFile(file: string): void {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    if (existsSync(file)) chmodSync(file, 0o600);
  } catch {
    // Reported where it matters: appendAudit throws and the decision is refused.
  }
}

/** Appends one line, rotating first if the log is too big. Throws if it cannot write. */
export function appendAudit(file: string, line: string, maxBytes = MAX_AUDIT_BYTES): void {
  if (existsSync(file) && statSync(file).size > maxBytes) renameSync(file, `${file}.1`);
  appendFileSync(file, line, { mode: 0o600 });
}
