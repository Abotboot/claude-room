/**
 * Once a day, a macOS notification says the office is running, so an office started in the
 * background by the hook or at login is never a surprise. No browser tab opens on its own.
 * The last day is kept in CLAUDE_ROOM_HOME/notified (YYYY-MM-DD).
 */
import { readFileSync } from 'node:fs';
import { replacePrivateFile } from '../server/audit';

export interface NotifyOptions {
  readonly file: string;
  /** The local day, YYYY-MM-DD (see todayStamp). */
  readonly today: string;
  readonly port: number;
  readonly platform: NodeJS.Platform;
  readonly run: (cmd: string, args: string[]) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The local day as YYYY-MM-DD. */
export const todayStamp = (d = new Date()): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const lastDay = (file: string): string | null => {
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    return null;
  }
};

/** True when it showed the notification and saved the day; never throws. */
export function notifyOncePerDay(opts: NotifyOptions): boolean {
  if (opts.platform !== 'darwin' || lastDay(opts.file) === opts.today) return false;
  // The port is a number, so the AppleScript string never holds anything else.
  const text = `Claude Room is running at http://localhost:${Math.trunc(opts.port)}`;
  try {
    opts.run('osascript', ['-e', `display notification "${text}" with title "Claude Room"`]);
    replacePrivateFile(opts.file, opts.today);
    return true;
  } catch {
    return false;
  }
}
