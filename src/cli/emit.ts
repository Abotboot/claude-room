/**
 * Hook emitter. Claude Code runs this on every hook event and pipes the event JSON to stdin.
 * Rules: never print to stdout, never fail, never wait long. Claude must not notice it.
 */
import { request } from 'node:http';
import { homedir } from 'node:os';
import { autostartAndRetry } from './autostart';
import { shrinkPayload } from './shrink';

const PORT = Number(process.env.CLAUDE_ROOM_PORT) || 4777;
const SEND_TIMEOUT_MS = 1_000;
const STDIN_TIMEOUT_MS = 2_000;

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

/** Resolves true once the office answered, false on any error or timeout. */
function send(body: string, timeout = SEND_TIMEOUT_MS): Promise<boolean> {
  return new Promise((resolve) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: PORT,
        method: 'POST',
        path: '/event',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
        timeout: Math.min(timeout, SEND_TIMEOUT_MS),
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(true));
        res.on('error', () => resolve(true));
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
    req.end(body);
  });
}

const isSessionStart = (event: unknown): boolean =>
  typeof event === 'object' &&
  event !== null &&
  (event as { hook_event_name?: unknown }).hook_event_name === 'SessionStart';

async function main(): Promise<void> {
  try {
    const text = await readStdin();
    if (!text.trim()) return;
    const event: unknown = JSON.parse(text);
    const body = JSON.stringify(shrinkPayload(event));
    if (await send(body)) return;
    // The office is not running: on a session start it may start itself (opt-in).
    if (!isSessionStart(event)) return;
    await autostartAndRetry({
      env: process.env,
      home: homedir(),
      port: PORT,
      send: (ms) => send(body, ms),
    });
  } catch {
    // Intentionally silent: a visualizer must never disturb Claude Code.
  }
}

void main().finally(() => process.exit(0));
