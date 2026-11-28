/**
 * Opt-in PermissionRequest hook ("claude-room install --approve-from-screen").
 * Sends the request to the local Claude Room and waits for an Allow/Deny click.
 * Rules: print a decision only for an explicit click that the real server signed. On timeout,
 * server down, a missing secret, a bad signature or any error, print NOTHING and exit 0 so
 * Claude Code asks in the terminal as usual.
 */
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { approvalDetail, sanitizeTool } from '../shared/approval-detail';
import { auditLine } from '../shared/audit-line';
import { APPROVAL_WAIT_MS, hookDecisionOutput, type Decision } from '../shared/hook-output';
import { appendAudit } from '../server/audit';
import {
  CHALLENGE_HEADER,
  hookProof,
  newChallenge,
  parseServerInfo,
  PROOF_HEADER,
  proofMatches,
  serverProof,
  type ServerInfo,
} from '../server/hook-auth';
import { inputDigest } from '../server/tool-key';
import { permissionBody } from './shrink';

const DEFAULT_PORT = 4777;
/** A little longer than the server's wait, so the server always answers first. */
const REQUEST_TIMEOUT_MS = APPROVAL_WAIT_MS + 2_000;
const STDIN_TIMEOUT_MS = 2_000;
const MAX_RESPONSE = 1_024;
/** Questions to the user, not permissions: always answered in the terminal. */
const NOT_ROUTED = new Set(['AskUserQuestion', 'ExitPlanMode']);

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

/**
 * The room dir: CLAUDE_ROOM_HOME, else the folder this script was installed into
 * (install copies it to the room dir, so a custom home works without the variable).
 */
const roomDir = (): string =>
  process.env.CLAUDE_ROOM_HOME ?? dirname(fileURLToPath(import.meta.url));

function readServerInfo(): ServerInfo | null {
  try {
    return parseServerInfo(readFileSync(join(roomDir(), 'server.json'), 'utf8'));
  } catch {
    return null;
  }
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

/** A decision only if the body is signed with the secret for this challenge and its id. */
export function verifiedDecision(
  status: number,
  body: string,
  secret: string,
  challenge: string,
): Decision | null {
  if (status !== 200) return null;
  try {
    const v = JSON.parse(body) as { decision?: unknown; id?: unknown; proof?: unknown };
    const d = v.decision;
    if ((d !== 'allow' && d !== 'deny') || typeof v.id !== 'string') return null;
    return proofMatches(v.proof, serverProof(secret, challenge, d, v.id)) ? d : null;
  } catch {
    return null;
  }
}

function ask(body: string, info: ServerInfo): Promise<Answer> {
  const port = Number(process.env.CLAUDE_ROOM_PORT) || info.port || DEFAULT_PORT;
  const challenge = newChallenge();
  return new Promise((done) => {
    let reached = false;
    const resolve = (decision: Decision | null) => done({ decision, serverDown: false });
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/permission',
        headers: {
          host: `127.0.0.1:${port}`,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          [CHALLENGE_HEADER]: challenge,
          [PROOF_HEADER]: hookProof(info.secret, challenge),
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
        res.on('end', () =>
          resolve(verifiedDecision(res.statusCode ?? 0, text, info.secret, challenge)),
        );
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

/** The server never saw this request, so the hook logs the fallback itself (masked, short). */
function logServerDown(p: Payload): void {
  try {
    const session = typeof p.session_id === 'string' ? p.session_id.slice(0, 200) : 'unknown';
    const agentId =
      typeof p.agent_id === 'string' ? `${session}:${p.agent_id.slice(0, 200)}` : session;
    const rawTool = typeof p.tool_name === 'string' ? p.tool_name : 'unknown';
    const line = auditLine({
      at: Date.now(),
      outcome: 'fallback',
      reason: 'server-down',
      agentId,
      tool: sanitizeTool(rawTool),
      ...approvalDetail(rawTool, p.tool_input),
      ...inputDigest(p.tool_input),
    });
    // appendAudit creates the room dir 0700 and never follows a symlink.
    appendAudit(join(roomDir(), 'approvals.log'), line);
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
    if (typeof payload.tool_name === 'string' && NOT_ROUTED.has(payload.tool_name)) return;
    const info = readServerInfo();
    // No secret means no running office (or an unreadable one): ask in the terminal.
    if (!info) return logServerDown(payload);
    const body = permissionBody(payload);
    if (!body) return;
    const { decision, serverDown } = await ask(body, info);
    if (serverDown) logServerDown(payload);
    if (decision) await print(`${JSON.stringify(hookDecisionOutput(decision))}\n`);
  } catch {
    // Intentionally silent: any problem means Claude asks in the terminal instead.
  }
}

void main().finally(() => process.exit(0));
