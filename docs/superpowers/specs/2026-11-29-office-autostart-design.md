# The office starts itself

Status: approved 2026-11-29. Size: a small project, one PR.

## Why

The office runs only while `npx claude-room` runs in a terminal. People forget to start it the
next day. Then the hooks stay silent (on purpose, so Claude Code is never slowed down), and
whatever the agents did meanwhile is lost without anyone noticing. Claude Room should just be
there whenever Claude Code is used.

## Goals

- When a Claude Code session starts and the office is not running, the office starts by itself
  in the background. No terminal window, nothing to remember.
- An optional "start at login" on macOS, so the office is ready before any session starts.
- A clear way to see, stop and turn off the background office.
- It works however Claude Room was installed (npx today; Homebrew or an app later).

## Non-goals

- A menu bar app, a Dock app or Homebrew. Those can come later and build on this.
- Start at login on Windows or Linux. They still get start-with-session.
- Opening a browser tab on its own.

## Anti-goals (a failure even if it works)

- Claude Code gets slower, prints anything, or shows an error because of this.
- Two offices fight over the port when several sessions start at once.
- Tests or throwaway offices start the user's real office.
- Turning on autostart without the user knowing.

## Approaches considered

- **A. The office starts itself (picked).** The hook starts it; an optional login item keeps it
  ready. Small, fixes "forgot to open" directly, and B and C can sit on top later.
- B. Menu bar app. Feels like a real app, but it is a new native app plus Apple signing and
  notarization. Later.
- C. Homebrew with `brew services`. Needs the code somewhere people can download it, and the
  repo is private. Later.

## Design

1. **Opt-in at install.** `install` asks "Start the office by itself when Claude Code starts?"
   (default yes in the question; `--autostart` / `--no-autostart` to set it without asking).
   Stored in `~/.claude-room/config.json`. Existing users keep today's behaviour until they
   turn it on. `doctor` shows whether it is on and how to change it.
2. **A copy of the office that does not disappear.** npx keeps the code in a cache that can be
   cleaned at any time, so install keeps a private, self-contained copy of the office in
   `~/.claude-room/app/` (server bundled with its dependencies, plus the web files; about
   5 MB). Each `start` or `install` with a newer version replaces it.
3. **The hook starts it.** On `SessionStart`, if autostart is on and nothing answers on the port,
   the emit hook starts `~/.claude-room/app` detached, with no window and output to a log file,
   and does not wait for it. A lock file stops two sessions from starting two offices. The
   session's first events are kept and sent once the office answers (a short retry inside the
   hook's existing time limit), so the session is not lost.
4. **Start at login (macOS, opt-in).** `install --start-at-login` adds a LaunchAgent
   (`~/Library/LaunchAgents/…claude-room.plist`) that runs the same copy at login;
   `--no-start-at-login` and `uninstall` remove it.
5. **See and stop it.** `claude-room status` (running or not, since when, port, autostart and
   login state) and `claude-room stop`. The page says "Running in the background" at the top of
   the settings panel's Opt-ins section. (Changed from "the page footer": the office page has
   no footer, a lasting line on the main view would also show in kiosk and stream views, and
   the status comes from /api/opt-ins, which answers this computer only.)
6. **Tell the user once a day.** On the first autostart of the day, a macOS notification:
   "Claude Room is running at localhost:4777". No browser tab opens on its own.
7. **Safety.** Never autostart when `CLAUDE_ROOM_HOME` or `CLAUDE_CONFIG_DIR` points somewhere
   other than the defaults, or when `CLAUDE_ROOM_NO_AUTOSTART=1`. Same privacy, phone and
   opt-in rules as a manually started office. `uninstall` removes the app copy, the login item
   and the setting.

## Left to the builder

- How the server bundle includes `ws` and `zod` (tsup `noExternal` or a separate entry).
- The exact lock and retry timings, within "Claude Code must not notice".
- The notification method on macOS.
