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
