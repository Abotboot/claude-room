/**
 * Opt-in PermissionRequest hook ("claude-room install --approve-from-screen").
 * Sends the request to the local Claude Room and waits for an Allow/Deny click.
 * Rules: print a decision only for an explicit click that the real server signed. On timeout,
 * server down, a missing or stale secret, a bad signature or any error, print NOTHING and
 * exit 0 so Claude Code asks in the terminal as usual.
 *
 * Trust root: only the server.json next to this installed script (the room dir install copied
 * it into). Environment variables are ignored for that, because a project's own
 * .claude/settings.json can set `env` for hooks: CLAUDE_ROOM_HOME or CLAUDE_ROOM_PORT from an
 * untrusted repo must never point the hook at a secret or a listener the repo controls.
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
  bodyDigest,
  CHALLENGE_HEADER,
  helloProof,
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

/** How long the server gets to prove itself before the hook gives up. */
const HELLO_TIMEOUT_MS = 2_000;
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

/** The room dir is where this script was installed; never taken from the environment. */
const roomDir = (): string => dirname(fileURLToPath(import.meta.url));

function readServerInfo(): ServerInfo | null {
  try {
    return parseServerInfo(readFileSync(join(roomDir(), 'server.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** False only when the pid surely does not exist (ESRCH): server.json is stale. */
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

type Hello = 'ok' | 'down' | 'impostor';

/**
 * Step 1: the server proves it knows the secret before we send a single byte of the command.
 * Whatever squats on the port (after a crash, say) learns nothing.
 */
function hello(info: ServerInfo): Promise<Hello> {
  const challenge = newChallenge();
  return new Promise((done) => {
    let reached = false;
    const req = request(
      {
        host: '127.0.0.1',
        port: info.port,
        method: 'GET',
        path: `/api/hook-hello?c=${challenge}`,
        headers: { host: `127.0.0.1:${info.port}` },
        timeout: HELLO_TIMEOUT_MS,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => {
          text += c;
          if (text.length > MAX_RESPONSE) res.destroy();
        });
        res.on('end', () => {
          try {
            const { proof } = JSON.parse(text) as { proof?: unknown };
            const ok =
              res.statusCode === 200 && proofMatches(proof, helloProof(info.secret, challenge));
            done(ok ? 'ok' : 'impostor');
          } catch {
            done('impostor');
          }
        });
        res.on('error', () => done('impostor'));
        res.on('close', () => done('impostor'));
      },
    );
    req.on('socket', (socket) => socket.on('connect', () => (reached = true)));
    req.on('timeout', () => req.destroy());
    req.on('error', () => done(reached ? 'impostor' : 'down'));
    req.end();
  });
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

/**
 * A decision only if the answer is signed with the secret for this challenge, its id and the
 * exact body we sent.
 */
function verifiedDecision(
  status: number,
  answer: string,
  secret: string,
  challenge: string,
  bodySha: string,
): Decision | null {
  if (status !== 200) return null;
  try {
    const v = JSON.parse(answer) as { decision?: unknown; id?: unknown; proof?: unknown };
    const d = v.decision;
    if ((d !== 'allow' && d !== 'deny') || typeof v.id !== 'string') return null;
    return proofMatches(v.proof, serverProof(secret, challenge, d, v.id, bodySha)) ? d : null;
  } catch {
    return null;
  }
}

/** Step 2: the request itself, with a proof bound to the exact body. */
function ask(body: string, info: ServerInfo): Promise<Answer> {
  const port = info.port;
  const challenge = newChallenge();
  const bodySha = bodyDigest(body);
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
          [PROOF_HEADER]: hookProof(info.secret, challenge, bodySha),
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
          resolve(verifiedDecision(res.statusCode ?? 0, text, info.secret, challenge, bodySha)),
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
function logFallback(p: Payload, reason: string): void {
  try {
    const session = typeof p.session_id === 'string' ? p.session_id.slice(0, 200) : 'unknown';
    const agentId =
      typeof p.agent_id === 'string' ? `${session}:${p.agent_id.slice(0, 200)}` : session;
    const rawTool = typeof p.tool_name === 'string' ? p.tool_name : 'unknown';
    const line = auditLine({
      at: Date.now(),
      outcome: 'fallback',
      reason,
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
    // No secret, or one left behind by a server that is gone: ask in the terminal.
    if (!info || !isAlive(info.pid)) return logFallback(payload, 'server-down');
    const body = permissionBody(payload);
    if (!body) return;
    const greeting = await hello(info);
    if (greeting !== 'ok') {
      return logFallback(payload, greeting === 'down' ? 'server-down' : 'server-unverified');
    }
    const { decision, serverDown } = await ask(body, info);
    if (serverDown) logFallback(payload, 'server-down');
    if (decision) await print(`${JSON.stringify(hookDecisionOutput(decision))}\n`);
  } catch {
    // Intentionally silent: any problem means Claude asks in the terminal instead.
  }
}

void main().finally(() => process.exit(0));
