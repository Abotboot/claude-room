/**
 * Opt-in: the office starts by itself when a Claude Code session starts ("--autostart").
 * The choice is saved in the room's own folder (CLAUDE_ROOM_HOME/autostart.json), and only
 * `install` changes it. The hook starts a private copy of the office in CLAUDE_ROOM_HOME/app/,
 * because the npx cache that holds this code can be cleaned at any time.
 */
import { cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import pkg from '../../package.json';
import { ensurePrivateDir, replacePrivateFile } from '../server/audit';
import { appDir, autostartSettingPath, roomDir } from './paths';
import { bold, confirm, dim, green, orange } from './ui';

const SettingSchema = z.object({ version: z.literal(1), enabled: z.boolean() });
const QUESTION = 'Start the office by itself when Claude Code starts?';
/** What the app copy holds, next to its version.txt. */
const APP_FILES = ['office.mjs', 'web', 'emit.mjs', 'permission.mjs', 'message.mjs'] as const;

function readSetting(file: string): z.infer<typeof SettingSchema> | null {
  try {
    const parsed = SettingSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** True only when the user turned it on; a missing, broken or odd file means off. */
export const autostartOn = (file = autostartSettingPath()): boolean =>
  readSetting(file)?.enabled === true;

/** True once the user has answered (on or off), so `install` asks only once. */
export const autostartDecided = (file = autostartSettingPath()): boolean =>
  readSetting(file) !== null;

function save(on: boolean): void {
  replacePrivateFile(autostartSettingPath(), `${JSON.stringify({ version: 1, enabled: on })}\n`);
}

/** dist/ next to the CLI when published; ../../dist when running from source. */
function bundleDir(): string | undefined {
  const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
  return [here('./'), here('../../dist/')].find((d) => existsSync(join(d, 'office.mjs')));
}

const readVersion = (dir: string): string | null => {
  try {
    return readFileSync(join(dir, 'version.txt'), 'utf8');
  } catch {
    return null;
  }
};

/**
 * Keeps CLAUDE_ROOM_HOME/app/ in step with this version. Copies into app.tmp first, then
 * swaps it in, so the hook never sees half a copy. Does nothing when it is already current.
 */
export function ensureApp(version: string, from = bundleDir()): string {
  const dest = appDir();
  if (readVersion(dest) === version && existsSync(join(dest, 'office.mjs'))) return dest;
  const missing = from ? APP_FILES.find((name) => !existsSync(join(from, name))) : 'office.mjs';
  if (!from || missing)
    throw new Error(`The office bundle (${missing ?? 'office.mjs'}) is missing. Run "pnpm build".`);
  ensurePrivateDir(roomDir());
  const tmp = `${dest}.tmp`;
  const old = `${dest}.old`;
  rmSync(tmp, { recursive: true, force: true });
  ensurePrivateDir(tmp);
  for (const name of APP_FILES) cpSync(join(from, name), join(tmp, name), { recursive: true });
  writeFileSync(join(tmp, 'version.txt'), version);
  rmSync(old, { recursive: true, force: true });
  if (existsSync(dest)) renameSync(dest, old);
  renameSync(tmp, dest);
  rmSync(old, { recursive: true, force: true });
  return dest;
}

/** Deletes the app copy, and any leftover from a copy that was cut short. */
export function removeApp(): void {
  for (const dir of [appDir(), `${appDir()}.tmp`, `${appDir()}.old`])
    rmSync(dir, { recursive: true, force: true });
}

/** What turning it on means, said before asking. */
function explain(): void {
  console.log(`\n${bold('Start the office by itself')} when a Claude Code session starts.`);
  console.log(dim('  If the office is not running, the hook starts it in the background.'));
  console.log(dim('  No terminal window and no browser tab. Nothing to remember.'));
  console.log(dim(`  A private copy of the office is kept in ${appDir()}`));
  console.log(dim('  See or stop it with: npx claude-room status, npx claude-room stop\n'));
}

export interface AutostartOptions {
  yes: boolean;
  /** Where the built office is (dist/); found next to the CLI when left out. */
  from?: string;
  /** Start at login also needs the app copy, so turning autostart off keeps it then. */
  loginItemOn?: () => boolean;
}

async function turnOn(opts: AutostartOptions): Promise<boolean> {
  explain();
  if (!(await confirm(QUESTION, opts.yes))) {
    // A real "no" is an answer; without a terminal nobody was asked, so ask next time.
    if (process.stdin.isTTY) save(false);
    console.log(orange('Skipped. The office starts only when you run npx claude-room.'));
    return false;
  }
  ensureApp(pkg.version, opts.from);
  save(true);
  console.log(green('✓ The office starts by itself with your Claude Code sessions.'));
  console.log(dim('  Turn it off with: npx claude-room install --no-autostart'));
  return true;
}

export async function setAutostart(opts: AutostartOptions, on: boolean): Promise<boolean> {
  if (on) {
    if (!autostartOn()) return turnOn(opts);
    ensureApp(pkg.version, opts.from);
    console.log(green('✓ The office already starts by itself.'));
    return true;
  }
  const wasOn = autostartOn();
  save(false);
  if (!(opts.loginItemOn?.() ?? false)) removeApp();
  console.log(green(wasOn ? '✓ The office no longer starts by itself.' : '✓ Autostart is off.'));
  return true;
}

/**
 * The install step: --autostart / --no-autostart set it without asking; otherwise the
 * question is asked only while it has never been answered.
 */
export async function askAutostart(
  opts: AutostartOptions & { autostart: boolean | null },
): Promise<void> {
  // The flag is the answer: it turns autostart on without the Y/n question (and without a
  // terminal). explain() still says what was turned on.
  if (opts.autostart !== null)
    return void (await setAutostart({ ...opts, yes: opts.yes || opts.autostart }, opts.autostart));
  if (!autostartDecided()) await setAutostart(opts, true);
}

/** `uninstall`: the app copy, the setting and the login item all go. */
export function removeAutostart(removeLoginItem: () => void): void {
  removeLoginItem();
  removeApp();
  rmSync(autostartSettingPath(), { force: true });
}
