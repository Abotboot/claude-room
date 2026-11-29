# The Office Starts Itself: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a Claude Code session starts and the office is not running, the office starts itself in the background (opt-in), with an optional macOS start at login, plus `status` and `stop` commands.

**Architecture:** A new self-contained `dist/office.mjs` bundle, with ws and zod inside, runs the office with no prompts and no browser. `install` copies it with the web files and hook scripts to `~/.claude-room/app/`. The emit hook, on `SessionStart` only, starts that copy detached when nothing answers on the port, guarded by a lock file, and retries its send for up to 2 s. A LaunchAgent plist covers start at login on macOS.

**Tech Stack:** TypeScript, Node ≥18.18, tsup, Vitest, existing CLI helpers (`confirm`, `replacePrivateFile`, `ensurePrivateDir`).

**Spec:** `docs/superpowers/specs/2026-11-29-office-autostart-design.md`

## Global Constraints

- Autostart is opt-in. People who already have Claude Room keep today's behaviour until `install` asks them, or until they pass `--autostart`.
- The install question is exactly: `Start the office by itself when Claude Code starts?`, answered with Y/n, default yes. It is asked only when the setting has never been decided.
- The emit hook never prints to stdout, never throws, and never adds more than 2 s to a session start. With autostart off it adds no time at all.
- Never autostart when `CLAUDE_ROOM_HOME` or `CLAUDE_CONFIG_DIR` is set to something other than the default path, or when `CLAUDE_ROOM_NO_AUTOSTART=1`.
- No browser tab opens on its own. The once-a-day macOS notification text is: `Claude Room is running at http://localhost:<port>`.
- Paths: `~/.claude-room/autostart.json` (`{"version":1,"enabled":bool}`), `~/.claude-room/app/` (the copy), `~/.claude-room/office.log`, `~/.claude-room/autostart.lock`, `~/.claude-room/notified` (last notification date, YYYY-MM-DD), and `~/Library/LaunchAgents/com.claude-room.office.plist`.
- LaunchAgent label: `com.claude-room.office`. It sets `RunAtLoad` true and `KeepAlive` false.
- `uninstall` removes the app copy, the plist (unloading it first) and `autostart.json`.
- Existing repo rules apply: immutable updates, files under 400 lines, functions under 50 lines, no `console.log` in library code, and private files written with `replacePrivateFile`. Tests never touch the real `~` (use a temp `CLAUDE_ROOM_HOME` or injected dirs), and never use port 4777.

## Review Focus

1. **Several sessions start at once while the office is down.** Exactly one office process starts. Test: Task 3, `starts one office when two hooks race`.
2. **The npx cache was cleaned, or the app copy is missing or half-copied.** The hook does nothing and exits 0, and `doctor` says to run `npx claude-room install`. Tests: Task 3 `does nothing when the app copy is missing`; Task 2 `copies into a temp dir and swaps atomically`.
3. **A stale lock from a crashed start.** A lock older than 30 s is ignored and replaced. Test: Task 3 `replaces a lock older than 30 s`.
4. **The port is held by another program**, so the office cannot start. The hook still exits within its budget and loops nothing. Test: Task 3 `gives up after 2 s when nothing answers`.
5. **Tests or e2e runs with a temp `CLAUDE_ROOM_HOME`.** They never start the real office. Test: Task 3 `never autostarts with a non-default CLAUDE_ROOM_HOME`.

---

### Task 1: Self-contained office bundle that runs in the background

**Files:**
- Create: `src/cli/office.ts`
- Modify: `src/cli/commands.ts` (`start` gains a `background` option)
- Modify: `tsup.config.ts` (new entry `office`)
- Modify: `src/server/server.ts` (`/health` adds `background`)
- Test: `tests/office-bundle.test.ts`

**Interfaces:**
- Produces: `dist/office.mjs`, which runs as `node office.mjs [--port <n>]`. It starts the office with `open:false`, never prompts, and never installs hooks.
- Produces: `start(f: Flags, version: string, opts?: { background?: boolean }): Promise<void>`. When `background` is true, it skips `ensureEmitter`, the install check and `openBrowser`, and passes `background: true` to `startServer`.
- Produces: `startServer({ ..., background?: boolean })`. `/health` replies `{ ok, name, version, background }`.

- [x] **Step 1: Write the failing tests** in `tests/office-bundle.test.ts`:
  - `dist/office.mjs has no bare imports`: read the file and expect it not to match `/from ["'](ws|zod)["']/`.
  - `runs from a folder with no node_modules`: copy `dist/office.mjs`, `dist/web/`, `dist/emit.mjs`, `dist/permission.mjs` and `dist/message.mjs` into a temp dir. Pick a free port with `net` (listen on 0, read it, close), spawn `node office.mjs --port <that port>`, and set `CLAUDE_ROOM_HOME` to a temp dir. Poll `/health` until it answers. Expect `background === true` and `version === pkg.version`. Kill the process.
- [x] **Step 2: Run** `pnpm exec vitest run tests/office-bundle.test.ts`. Expected: FAIL, because `dist/office.mjs` is missing.
- [x] **Step 3: Implement.** Add the tsup entry `{ entry: { office: 'src/cli/office.ts' }, noExternal: [/.*/], splitting: false, platform: 'node', format: ['esm'], target: 'node18', outExtension: () => ({ js: '.mjs' }) }`. In `office.ts`, parse only `--port` (fall back to `CLAUDE_ROOM_PORT`, then `DEFAULT_PORT`), then call `start({...defaults, open:false, yes:true}, pkg.version, { background: true })`. Thread `background` through to `/health`.
- [x] **Step 4: Run** `pnpm build && pnpm exec vitest run tests/office-bundle.test.ts tests/server.test.ts`. Expected: PASS.
- [x] **Step 5: Commit** with `feat: a self-contained office bundle that runs in the background`.

### Task 2: The app copy and the autostart setting

**Files:**
- Create: `src/cli/autostart-cmd.ts`
- Modify: `src/cli/paths.ts`, `src/cli/index.ts`, `src/cli/commands.ts` (`install`, `start`, `uninstall`)
- Test: `tests/autostart-cmd.test.ts`

**Interfaces:**
- Consumes: `dist/office.mjs` from Task 1.
- Produces, in `paths.ts`: `appDir()`, `autostartSettingPath()`, `officeLogPath()`, `autostartLockPath()` and `notifiedPath()`, all under `roomDir()`.
- Produces, in `autostart-cmd.ts`:
  - `autostartOn(file?: string): boolean`. Missing, broken or odd means off.
  - `autostartDecided(file?: string): boolean`. True when the file exists and parses.
  - `setAutostart(opts: { yes: boolean }, on: boolean): Promise<boolean>`
  - `ensureApp(version: string, from?: string): string`. Copies `office.mjs`, `web/`, `emit.mjs`, `permission.mjs` and `message.mjs` plus `version.txt`. It does nothing when `version.txt` already equals `version`. It copies into `appDir()+'.tmp'`, then renames over `appDir()`.
  - `removeApp(): void`
- Produces: `Flags.autostart: boolean | null` and `Flags.startAtLogin: boolean | null`, parsed from `--autostart`/`--no-autostart` and `--start-at-login`/`--no-start-at-login`.

- [x] **Step 1: Write the failing tests:**
  - `autostart is off when the file is missing, broken or has enabled:false`
  - `setAutostart(true) saves {"version":1,"enabled":true} with 0600 and makes the app copy`
  - `setAutostart(false) saves enabled:false and keeps the app copy only if start at login is on`
  - `copies into a temp dir and swaps atomically`: a leftover `app.tmp` is replaced, and `app/version.txt` equals the version.
  - `skips the copy when version.txt matches`: compare mtime before and after.
  - `install asks once`: with `yes:false` and no TTY, an undecided setting stays undecided. With `yes:true` and undecided, it becomes on. When already decided, nothing is asked.
  - `uninstall removes app/, autostart.json and the login item`. Use the login-item stub from Task 4 via injection, or assert that `removeLoginItem` was called.
- [x] **Step 2: Run** `pnpm exec vitest run tests/autostart-cmd.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement**, mirroring `github-cmd.ts` (zod schema, `replacePrivateFile`, explain-then-`confirm`). Behaviour:
  - `install` asks the Global Constraints question only when `!autostartDecided()` and `flags.autostart === null`.
  - `start` (not background) calls `ensureApp(version)` when `autostartOn()`.
  - In `index.ts`, `--no-autostart` joins the "only turning something off" branch, and `HELP` gains an "Office starts by itself" block listing the four flags and `status`/`stop`.
- [x] **Step 4: Run** `pnpm exec vitest run tests/autostart-cmd.test.ts tests/commands.test.ts`. Expected: PASS.
- [x] **Step 5: Commit** with `feat: install asks to start the office by itself and keeps a private copy`.

### Task 3: The hook starts the office

**Files:**
- Create: `src/cli/autostart.ts` (pure decisions plus a spawn helper, imported by emit; no zod)
- Modify: `src/cli/emit.ts`
- Test: `tests/autostart.test.ts`, `tests/emit.test.ts`

**Interfaces:**
- Consumes: the paths from Task 2 (`emit.ts` resolves the room dir the same way as `roomDir()`).
- Produces:
  - `shouldAutostart(env: NodeJS.ProcessEnv, home: string, read: (p: string) => string | null): boolean`. True only when `autostart.json` says enabled, `app/office.mjs` exists, `CLAUDE_ROOM_NO_AUTOSTART` is not `1`, and `CLAUDE_ROOM_HOME`/`CLAUDE_CONFIG_DIR` are unset or equal to `join(home,'.claude-room')`/`join(home,'.claude')`.
  - `takeLock(file: string, now: number): boolean`. Uses `openSync(file,'wx')`. When the file exists, the lock is free only if it is older than 30 000 ms, and is then replaced.
  - `launchOffice(appDir: string, port: number, log: string): void`. Runs `spawn(process.execPath, [join(appDir,'office.mjs'), '--port', String(port)], { detached:true, stdio:['ignore', fd, fd], env:{...process.env, CLAUDE_ROOM_PORT:String(port)} })`, then `unref()`.
- emit flow: send as today. If the send failed **and** the event's `hook_event_name === 'SessionStart'` **and** `shouldAutostart` **and** `takeLock`, then `launchOffice` and retry the send every 200 ms until it succeeds or 2 000 ms have passed since the first failure.

- [x] **Step 1: Write the failing tests:**
  - `shouldAutostart`: true for default env and an enabled file. False for `enabled:false`, a missing `office.mjs`, `CLAUDE_ROOM_NO_AUTOSTART=1`, a non-default `CLAUDE_ROOM_HOME`, and a non-default `CLAUDE_CONFIG_DIR`.
  - `takeLock`: the first call is true and the second false; `replaces a lock older than 30 s` (set the file mtime 31 s back).
  - In `emit.test.ts`, run the built `dist/emit.mjs` with `HOME` set to a temp dir (so the default paths fall inside it) and a stub `app/office.mjs` that starts a tiny HTTP server on `CLAUDE_ROOM_PORT` and records each POST to a file:
    - `starts the office on SessionStart and delivers that event`
    - `does not start anything for other events`
    - `starts one office when two hooks race`: two concurrent emits lead to exactly one stub start (count starts in a file).
    - `does nothing when the app copy is missing`: exits 0 within 1.5 s.
    - `gives up after 2 s when nothing answers`: the stub never listens; the emit finishes in under 3.5 s with exit 0 and empty stdout.
    - `never autostarts with a non-default CLAUDE_ROOM_HOME`
- [x] **Step 2: Run** `pnpm build && pnpm exec vitest run tests/autostart.test.ts tests/emit.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** as specified in Interfaces. Keep `emit.ts` under 120 lines by putting the logic in `autostart.ts`.
- [x] **Step 4: Run** the same command. Expected: PASS, and the existing emit tests still pass.
- [x] **Step 5: Commit** with `feat: the hook starts the office when a session starts and it is not running`.

### Task 4: Start at login on macOS, plus status and stop

**Files:**
- Create: `src/cli/login-item.ts`, `src/cli/status-cmd.ts`
- Modify: `src/cli/index.ts` (the `status` and `stop` commands; the `--start-at-login` flags), `src/cli/commands.ts` (`uninstall`)
- Test: `tests/login-item.test.ts`, `tests/status-cmd.test.ts`

**Interfaces:**
- Consumes: `appDir()`, `officeLogPath()` and `ensureApp` from Task 2.
- Produces:
  - `plistText(node: string, office: string, port: number, log: string): string`. Label `com.claude-room.office`, `ProgramArguments` [node, office, `--port`, port], `RunAtLoad` true, `KeepAlive` false, and the log in both `StandardOutPath` and `StandardErrorPath`. XML-escape every value.
  - `setStartAtLogin(opts: { yes: boolean; platform?: NodeJS.Platform; agentsDir?: string; run?: (cmd: string, args: string[]) => void }, on: boolean): Promise<boolean>`. On a platform that isn't darwin it prints `Start at login is only on macOS for now. The office still starts with your Claude Code sessions.` and returns false. When turning it on, it calls `ensureApp` and runs `launchctl bootstrap gui/<uid> <plist>`. When turning it off, it runs `launchctl bootout gui/<uid>/com.claude-room.office` and removes the plist.
  - `loginItemOn(agentsDir?: string): boolean`
  - `status(port: number): Promise<StatusLines>` and `printStatus`. The output covers: running or not (via `/health`), since when (server.json mtime), port, whether it was started in the background, autostart on/off and start at login on/off, each with the command that flips it.
  - `stop(port: number): Promise<boolean>`. Reads the pid from server.json, checks that `/health` answers on that port, then sends `SIGTERM` and waits until `/health` stops answering (up to 5 s).
- [x] **Step 1: Write the failing tests:**
  - `plistText` matches the expected label and keys, and escapes `&` and `<` in paths.
  - `setStartAtLogin` writes and removes the plist in a temp `agentsDir` and calls `run` with the exact launchctl args.
  - It returns false with the message on `linux`.
  - `status` reports "not running" for a closed port, and "running, in the background" against a `startServer({ background:true })`.
  - `stop` stops a spawned `dist/office.mjs` and returns true; with nothing running, it returns false and prints `Claude Room is not running.`
- [x] **Step 2: Run** `pnpm exec vitest run tests/login-item.test.ts tests/status-cmd.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** as specified in Interfaces.
- [x] **Step 4: Run** the same command. Expected: PASS.
- [x] **Step 5: Commit** with `feat: start at login on macOS, plus status and stop commands`.

### Task 5: Tell the user, show it on the page and in doctor, and write the docs

**Files:**
- Create: `src/cli/notify-once.ts`
- Modify: `src/cli/office.ts`, `src/shared/opt-ins.ts`, the `/api/opt-ins` handler in `src/server/server.ts`, `web/src/ui/OptInsSection.ts`, `src/cli/doctor-checks.ts`, `src/cli/doctor.ts`, `README.md`
- Test: `tests/notify-once.test.ts`, `tests/opt-ins.test.ts`, `tests/doctor.test.ts`

**Interfaces:**
- Produces:
  - `notifyOncePerDay(opts: { file: string; today: string; port: number; platform: NodeJS.Platform; run: (cmd: string, args: string[]) => void }): boolean`. On darwin, when the file does not hold `today`, it runs `osascript -e 'display notification "Claude Room is running at http://localhost:<port>" with title "Claude Room"'`, writes `today` and returns true. Otherwise it returns false. It never throws. `office.ts` calls it after the server listens.
  - `OptIns` gains `autostart: boolean` and `background: boolean`. `OPT_IN_KEYS` gains `'autostart'` (name `Office starts by itself`, flag `autostart`, after text `Takes effect with your next Claude Code session.`). `OptInsSection` shows `Running in the background.` when `background` is true. This replaces the spec's "page footer" (the page has none; see spec point 5); the line comes from the pure `backgroundNote(status)` in `src/shared/opt-ins.ts`.
  - `DoctorFacts.autostart: { on: boolean; appVersion: string | null; loginItem: boolean }`. The `doctorChecks` line is ok when it is off, or when it is on and the app copy matches the version. It fails with the fix `npx claude-room install --autostart` when it is on and the copy is missing or old.
- [x] **Step 1: Write the failing tests:**
  - It notifies once, then not again the same day, then again the next day. It does nothing on linux. A throwing `run` returns false.
  - `optInRows` has 4 rows, and the autostart row's command flips correctly.
  - There are doctor checks for each of: off, on with the copy fine, and on with the copy missing.
- [x] **Step 2: Run** `pnpm exec vitest run tests/notify-once.test.ts tests/opt-ins.test.ts tests/doctor.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement** as specified in Interfaces. In the README, add an "The office starts by itself" section: what it does, the question at install, the four flags, `status` and `stop`, start at login (macOS only), and how to turn it off. Also update the Troubleshooting entry "nobody walks in".
- [x] **Step 4: Run all checks:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm exec playwright test`. Expected: all pass, with coverage at least 80%.
- [x] **Step 5: Commit** with `feat: a daily notice, status in settings and doctor, and docs for autostart`.
