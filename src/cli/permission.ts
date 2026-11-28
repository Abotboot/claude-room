/**
 * Opt-in PermissionRequest hook ("claude-room install --approve-from-screen").
 * Sends the request to the local Claude Room and waits for an Allow/Deny click.
 * Rules: print a decision only for an explicit click. On timeout, server down or any error,
 * print NOTHING and exit 0 so Claude Code asks in the terminal as usual.
 */
import { request } from 'node:http';
import { APPROVAL_WAIT_MS, hookDecisionOutput, type Decision } from '../shared/hook-output';
import { permissionBody } from './shrink';

const PORT = Number(process.env.CLAUDE_ROOM_PORT) || 4777;
/** A little longer than the server's wait, so the server always answers first. */
const REQUEST_TIMEOUT_MS = APPROVAL_WAIT_MS + 2_000;
const STDIN_TIMEOUT_MS = 2_000;
const MAX_RESPONSE = 1_024;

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

function ask(body: string): Promise<Decision | null> {
  return new Promise((resolve) => {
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
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
    req.end(body);
  });
}

/** Wait for the write to flush: stdout to a pipe can be async, and we exit right after. */
const print = (text: string) =>
  new Promise<void>((resolve) => process.stdout.write(text, () => resolve()));

async function main(): Promise<void> {
  try {
    const text = await readStdin();
    if (!text.trim()) return;
    const payload = JSON.parse(text) as { hook_event_name?: unknown };
    if (payload.hook_event_name !== 'PermissionRequest') return;
    const body = permissionBody(payload);
    if (!body) return;
    const decision = await ask(body);
    if (decision) await print(`${JSON.stringify(hookDecisionOutput(decision))}\n`);
  } catch {
    // Intentionally silent: any problem means Claude asks in the terminal instead.
  }
}

void main().finally(() => process.exit(0));
