import { homedir } from 'node:os';
import { join } from 'node:path';

export const roomDir = () => process.env.CLAUDE_ROOM_HOME ?? join(homedir(), '.claude-room');
export const emitterPath = () => join(roomDir(), 'emit.mjs');
export const configPath = () => join(roomDir(), 'config.json');
export const permissionHookPath = () => join(roomDir(), 'permission.mjs');
/** Opt-in hook that delivers messages sent from the page (Stop, async). */
export const messageHookPath = () => join(roomDir(), 'message.mjs');
export const messageLogPath = () => join(roomDir(), 'messages.log');
export const auditLogPath = () => join(roomDir(), 'approvals.log');
/** Estimated spend per project per day, for weekly insights. */
export const costBookPath = () => join(roomDir(), 'costs.json');
/** The office level's counts (hours, tasks, sessions, streak, pull requests merged). */
export const levelPath = () => join(roomDir(), 'levels.json');
/** Games add-on: the coin ledger (earned, spent, what was bought). */
export const coinPath = () => join(roomDir(), 'coins.json');
/** Opt-in GitHub in the office: on or off, set only by `install --github`. */
export const githubSettingPath = () => join(roomDir(), 'github.json');
/** Per-launch secret shared with the permission hook (approve from the screen). */
export const serverInfoPath = () => join(roomDir(), 'server.json');
export const claudeDir = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
/** Where Claude Code keeps session transcripts (JSONL). */
export const projectsDir = () => join(claudeDir(), 'projects');
export const globalSettingsPath = () => join(claudeDir(), 'settings.json');
export const projectSettingsPath = (cwd = process.cwd()) =>
  join(cwd, '.claude', 'settings.local.json');
/** The office starts by itself: on or off, set by `install` (autostart.json). */
export const autostartSettingPath = () => join(roomDir(), 'autostart.json');
/** A private copy of the office that survives npx cache cleanups (started by the hook). */
export const appDir = () => join(roomDir(), 'app');
/** Output of the office when it runs in the background. */
export const officeLogPath = () => join(roomDir(), 'office.log');
/** Held for a moment while one hook starts the office, so two sessions start only one. */
export const autostartLockPath = () => join(roomDir(), 'autostart.lock');
/** The day (YYYY-MM-DD) of the last "Claude Room is running" notification. */
export const notifiedPath = () => join(roomDir(), 'notified');
/** Written when the hook started the office and it never answered (see autostart.ts). */
export const autostartFailedPath = () => join(roomDir(), 'autostart.failed');
