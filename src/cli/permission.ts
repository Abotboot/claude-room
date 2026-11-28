/**
 * Opt-in PermissionRequest hook ("claude-room install --approve-from-screen").
 * Sends the request to the local Claude Room and waits for an Allow/Deny click.
 * Rules: print a decision only for an explicit click. On timeout, server down or any error,
 * print NOTHING and exit 0 so Claude Code asks in the terminal as usual.
 */
import { request } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { approvalDetail } from '../shared/approval-detail';
import { auditLine } from '../shared/audit-line';
import { APPROVAL_WAIT_MS, hookDecisionOutput, type Decision } from '../shared/hook-output';
import { appendAudit } from '../server/audit';
import { permissionBody } from './shrink';

const PORT = Number(process.env.CLAUDE_ROOM_PORT) || 4777;
/** A little longer than the server's wait, so the server always answers first. */
const REQUEST_TIMEOUT_MS = APPROVAL_WAIT_MS + 2_000;
const STDIN_TIMEOUT_MS = 2_000;
const MAX_RESPONSE = 1_024;
const ROOM_DIR_NAME = '.claude-room';

interface Payload {
  readonly hook_event_name?: unknown;
  readonly session_id?: unknown;
  readonly agent_id?: unknown;
  readonly tool_name?: unknown;
  readonly tool_input?: unknown;
}

interface Answer {
  readonly decision: Decision | null;
  /** The server could not be reached at all, so nothing else will log this request. */
  readonly serverDown: boolean;
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    const done = () => resolve(data);
    const timer = setTimeout(done, STDIN_TIMEOUT_MS);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', () => {
      clearTimeout(timer);
      done();
    });
    process.stdin.on('error', done);
  });
}

function parseDecision(status: number, body: string): Decision | null {
  if (status !== 200) return null;
  try {
    const d = (JSON.parse(body) as { decision?: unknown }).decision;
    return d === 'allow' || d === 'deny' ? d : null;
  } catch {
    return null;
  }
}

function ask(body: string): Promise<Answer> {
  return new Promise((done) => {
    let reached = false;
    const resolve = (decision: Decision | null) => done({ decision, serverDown: false });
    const req = request(
      {
        host: '127.0.0.1',
        port: PORT,
        method: 'POST',
        path: '/permission',
        headers: {
          host: `127.0.0.1:${PORT}`,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => {
          text += c;
          if (text.length > MAX_RESPONSE) res.destroy();
        });
        res.on('end', () => resolve(parseDecision(res.statusCode ?? 0, text)));
        res.on('error', () => resolve(null));
        res.on('close', () => resolve(null));
      },
    );
    req.on('socket', (socket) => socket.on('connect', () => (reached = true)));
    req.on('timeout', () => req.destroy());
    req.on('error', () => (reached ? resolve(null) : done({ decision: null, serverDown: true })));
    req.end(body);
  });
}

/** Same place as the server's log: CLAUDE_ROOM_HOME, else ~/.claude-room. */
const auditFile = () =>
  join(process.env.CLAUDE_ROOM_HOME ?? join(homedir(), ROOM_DIR_NAME), 'approvals.log');

/** The server never saw this request, so the hook logs the fallback itself (masked, short). */
function logServerDown(p: Payload): void {
  try {
    const session = typeof p.session_id === 'string' ? p.session_id.slice(0, 200) : 'unknown';
    const agentId =
      typeof p.agent_id === 'string' ? `${session}:${p.agent_id.slice(0, 200)}` : session;
    const tool = typeof p.tool_name === 'string' ? p.tool_name.slice(0, 300) : 'unknown';
    const shown = approvalDetail(tool, p.tool_input);
    const line = auditLine({
      at: Date.now(),
      outcome: 'fallback',
      reason: 'server-down',
      agentId,
      tool,
      ...shown,
    });
    appendAudit(auditFile(), line);
  } catch {
    // Best effort only: the hook must never fail or print because of the log.
  }
}

/** Wait for the write to flush: stdout to a pipe can be async, and we exit right after. */
const print = (text: string) =>
  new Promise<void>((resolve) => process.stdout.write(text, () => resolve()));

async function main(): Promise<void> {
  try {
    const text = await readStdin();
    if (!text.trim()) return;
    const payload = JSON.parse(text) as Payload;
    if (payload.hook_event_name !== 'PermissionRequest') return;
    const body = permissionBody(payload);
    if (!body) return;
    const { decision, serverDown } = await ask(body);
    if (serverDown) logServerDown(payload);
    if (decision) await print(`${JSON.stringify(hookDecisionOutput(decision))}\n`);
  } catch {
    // Intentionally silent: any problem means Claude asks in the terminal instead.
  }
}

void main().finally(() => process.exit(0));
