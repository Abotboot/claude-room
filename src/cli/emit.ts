/**
 * Hook emitter. Claude Code runs this on every hook event and pipes the event JSON to stdin.
 * Rules: never print to stdout, never fail, never wait long. Claude must not notice it.
 */
import { request } from 'node:http';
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

function send(body: string): Promise<void> {
  return new Promise((resolve) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: PORT,
        method: 'POST',
        path: '/event',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
        timeout: SEND_TIMEOUT_MS,
      },
      (res) => {
        res.resume();
        res.on('end', resolve);
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve());
    req.end(body);
  });
}

async function main(): Promise<void> {
  try {
    const text = await readStdin();
    if (!text.trim()) return;
    await send(JSON.stringify(shrinkPayload(JSON.parse(text))));
  } catch {
    // Intentionally silent: a visualizer must never disturb Claude Code.
  }
}

void main().finally(() => process.exit(0));
