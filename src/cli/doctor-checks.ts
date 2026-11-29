/**
 * What `claude-room doctor` reports, as plain data: every problem comes with the exact command or
 * step that fixes it, and every opt-in says how to turn it on or off. Pure, so it is easy to test;
 * doctor.ts gathers the facts and prints the lines.
 */
import { compareVersions } from '../shared/versions';

export type CheckStatus = 'ok' | 'fail' | 'info';

export interface Check {
  readonly status: CheckStatus;
  readonly text: string;
  /** What to do. Always set for 'fail' and 'info'; optional for 'ok'. */
  readonly fix: string;
}

export interface SettingsFacts {
  readonly file: string;
  /** null when the file is readable (or missing); the parse error otherwise. */
  readonly error: string | null;
}

export interface DoctorFacts {
  readonly node: string;
  readonly settings: readonly SettingsFacts[];
  readonly emitter: { readonly path: string; readonly exists: boolean };
  readonly hooks: { readonly global: boolean; readonly project: boolean; readonly plugin: boolean };
  readonly approve: {
    readonly on: boolean;
    /** Our entry is there but was changed by hand (matcher, timeout, extra hooks). */
    readonly changed: boolean;
    readonly scriptExists: boolean;
    readonly auditLog: string;
  };
  readonly messages: {
    readonly on: boolean;
    /** A message hook entry with our script that is not exactly ours (async, asyncRewake). */
    readonly changed: boolean;
    readonly scriptExists: boolean;
    readonly log: string;
  };
  readonly github: {
    readonly on: boolean;
    /** github.json exists but cannot be read as a setting (counts as off). */
    readonly broken: boolean;
    /** The gh command is on PATH (looked up, never run). */
    readonly ghFound: boolean;
  };
  readonly port: {
    readonly checked: number;
    /** Where the hooks send events (CLAUDE_ROOM_PORT, or the default). */
    readonly hooks: number;
    readonly fallback: number;
  };
  /** What answers on the checked port. */
  readonly server: 'office' | 'other' | 'nothing';
  /** server.json, when an opt-in hook needs it and the office runs. */
  readonly serverInfo: { readonly port: number; readonly alive: boolean } | null;
  /** The office starts by itself, and the private app copy it (and the login item) runs. */
  readonly autostart: {
    readonly on: boolean;
    /** version.txt of the app copy; null when the copy (or its office.mjs) is missing. */
    readonly appVersion: string | null;
    readonly loginItem: boolean;
    /** This Claude Room's version, which the copy should match. */
    readonly version: string;
    /** CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set, so the hook never starts the office. */
    readonly blocked?: boolean;
    /** The last start did not answer, so sessions skip it for a few minutes. */
    readonly failed?: { readonly log: string } | null;
  };
  /** The macOS login item; 'node-missing' when the Node.js it runs is gone. */
  readonly loginItem?: 'off' | 'on' | 'node-missing';
}

const ok = (text: string, fix = ''): Check => ({ status: 'ok', text, fix });
const fail = (text: string, fix: string): Check => ({ status: 'fail', text, fix });
const info = (text: string, fix: string): Check => ({ status: 'info', text, fix });

/** "npx claude-room <rest>" with --port added when the port is not the default one. */
const cmd = (facts: DoctorFacts, rest = ''): string => {
  const port = facts.port.checked === facts.port.fallback ? '' : ` --port ${facts.port.checked}`;
  return `npx claude-room${rest ? ` ${rest}` : ''}${port}`;
};

function nodeCheck(version: string): Check {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  const good = major > 18 || (major === 18 && minor >= 18);
  return good
    ? ok(`Node ${version}`)
    : fail(`Node ${version} is too old`, 'Install Node 18.18 or newer from https://nodejs.org');
}

function settingsChecks(list: readonly SettingsFacts[]): Check[] {
  return list
    .filter((s) => s.error !== null)
    .map((s) =>
      fail(
        `${s.file} is not valid JSON`,
        `Fix the JSON in ${s.file} (or restore a settings backup next to it), then run doctor again`,
      ),
    );
}

function hookChecks(f: DoctorFacts): Check[] {
  const { global, project, plugin } = f.hooks;
  const checks: Check[] = [];
  if (global || project || !plugin) {
    checks.push(
      f.emitter.exists
        ? ok(`Hook emitter at ${f.emitter.path}`)
        : fail(`Hook emitter missing at ${f.emitter.path}`, 'Run: npx claude-room install'),
    );
  }
  const where = global ? 'global' : plugin ? 'plugin' : project ? 'this project' : 'none';
  checks.push(
    global || plugin || project
      ? ok(`Hooks installed (${where})`)
      : fail(
          'Hooks installed (none)',
          'Run: npx claude-room install (or install the pixel-room plugin)',
        ),
  );
  if (global && plugin) {
    checks.push(
      fail(
        'Hooks installed twice (settings and plugin), so every event is sent twice',
        'Run: npx claude-room uninstall (the plugin keeps working)',
      ),
    );
  }
  return checks;
}

function portChecks(f: DoctorFacts): Check[] {
  const { checked, hooks } = f.port;
  const checks: Check[] = [];
  if (checked !== hooks) {
    checks.push(
      fail(
        `The hooks send events to port ${hooks}, but the office is on port ${checked}`,
        `Use one port: set CLAUDE_ROOM_PORT=${checked} where you run Claude Code, or start with: npx claude-room --port ${hooks}`,
      ),
    );
  }
  if (f.server === 'office') checks.push(ok(`Office running on port ${checked}`));
  else if (f.server === 'other') {
    const free = checked + 1;
    checks.push(
      fail(
        `Port ${checked} is used by another program, not Claude Room`,
        `Start on a free port: npx claude-room --port ${free}, and set CLAUDE_ROOM_PORT=${free} where you run Claude Code`,
      ),
    );
  } else {
    checks.push(fail(`Nothing answers on port ${checked}`, `Start the office: ${cmd(f)}`));
  }
  return checks;
}

/** server.json links the opt-in hooks to the running office; only checked while it runs. */
function serverInfoCheck(f: DoctorFacts): Check[] {
  if (f.server !== 'office' || !(f.approve.on || f.messages.on)) return [];
  const restart = `Stop the office (Ctrl+C) and start it again: ${cmd(f)}`;
  if (!f.serverInfo)
    return [fail('server.json is missing, so the opt-in hooks stay silent', restart)];
  if (!f.serverInfo.alive || f.serverInfo.port !== f.port.checked)
    return [fail('server.json belongs to an office that is no longer running', restart)];
  return [ok('server.json matches the running office')];
}

function approveChecks(f: DoctorFacts): Check[] {
  const a = f.approve;
  const turnOn = 'npx claude-room install --approve-from-screen';
  if (a.changed)
    return [fail('Approve from the screen: the hook was changed by hand', `Reset it: ${turnOn}`)];
  if (!a.on) return [info('Approve from the screen: off', `Turn on: ${turnOn}`)];
  return [
    a.scriptExists
      ? ok(
          `Approve from the screen: on (audit log: ${a.auditLog})`,
          'Turn off: npx claude-room install --no-approve-from-screen',
        )
      : fail('Approve from the screen: on, but permission.mjs is missing', `Run: ${turnOn}`),
  ];
}

function messageChecks(f: DoctorFacts): Check[] {
  const m = f.messages;
  const turnOn = 'npx claude-room install --messages-from-screen';
  if (m.changed)
    return [fail('Messages from the screen: the hook was changed by hand', `Reset it: ${turnOn}`)];
  if (!m.on) return [info('Messages from the screen: off', `Turn on: ${turnOn}`)];
  return [
    m.scriptExists
      ? ok(
          `Messages from the screen: on (log: ${m.log})`,
          'Turn off: npx claude-room install --no-messages-from-screen',
        )
      : fail(
          'Messages from the screen: on, but message.mjs is missing',
          `Start the office (${cmd(f)}): it copies the hook there. Or run: ${turnOn}`,
        ),
  ];
}

function githubChecks(f: DoctorFacts): Check[] {
  const g = f.github;
  if (g.broken)
    return [
      fail(
        'GitHub in the office: its setting file is broken (counts as off)',
        'Run: npx claude-room install --github (or --no-github)',
      ),
    ];
  if (!g.on)
    return [info('GitHub in the office: off', 'Turn on: npx claude-room install --github')];
  return [
    g.ghFound
      ? ok(
          'GitHub in the office: on (uses your gh login, asks api.github.com every 3 min)',
          'Turn off: npx claude-room install --no-github',
        )
      : fail(
          'GitHub in the office: on, but the gh command is not installed',
          'Install the GitHub CLI from https://cli.github.com, then run: gh auth login',
        ),
  ];
}

/**
 * The app copy against this Claude Room. A newer copy (an older doctor run after a newer
 * install) is fine: suggesting `install` here would put the older version back.
 */
function copyState(appVersion: string | null, version: string): 'missing' | 'old' | 'fine' {
  if (appVersion === null) return 'missing';
  return compareVersions(appVersion, version) < 0 ? 'old' : 'fine';
}

function autostartChecks(f: DoctorFacts): Check[] {
  const a = f.autostart;
  const copy = copyState(a.appVersion, a.version);
  const problem = `the copy of the office is ${copy}`;
  if (!a.on) {
    const off = ok('Office starts by itself: off', 'Turn on: npx claude-room install --autostart');
    // Start at login runs the same copy, so it needs it even with autostart off.
    if (!a.loginItem || copy === 'fine') return [off];
    return [
      off,
      fail(`Start at login: ${problem}`, 'Run: npx claude-room install --start-at-login'),
    ];
  }
  if (a.blocked)
    return [
      info(
        'Office starts by itself: saved as on, but it stays off while CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set',
        'Unset them to use it',
      ),
    ];
  if (a.failed && copy === 'fine')
    return [
      fail(
        'Office starts by itself: on, but the last start failed',
        `See ${a.failed.log}. Sessions try again in a few minutes.`,
      ),
    ];
  return [
    copy === 'fine'
      ? ok('Office starts by itself: on', 'Turn off: npx claude-room install --no-autostart')
      : fail(
          `Office starts by itself: on, but ${problem}`,
          'Run: npx claude-room install --autostart',
        ),
  ];
}

/** Only a broken login item is worth a line: launchd fails at login and says nothing. */
function loginItemChecks(f: DoctorFacts): Check[] {
  if (f.loginItem !== 'node-missing') return [];
  return [
    fail(
      'Start at login (macOS): the Node.js it runs is gone, so the office will not start at login',
      'Run: npx claude-room install --start-at-login',
    ),
  ];
}

export function doctorChecks(f: DoctorFacts): Check[] {
  return [
    nodeCheck(f.node),
    ...settingsChecks(f.settings),
    ...hookChecks(f),
    ...portChecks(f),
    ...serverInfoCheck(f),
    ...approveChecks(f),
    ...messageChecks(f),
    ...githubChecks(f),
    ...autostartChecks(f),
    ...loginItemChecks(f),
  ];
}
