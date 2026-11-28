<p align="center"><img src="docs/banner-1280x640.png" alt="Claude Room: watch your AI agents work" width="800"></p>

# Claude Room

Watch your Claude Code agents work as tiny pixel office workers.

Every Claude Code session walks into a little office. It types at its desk when it
edits code, goes to the bookshelf to read, runs commands at the server rack and looks
out the window when it searches the web. When it needs your permission it **walks to
the BOSS desk (you) and waits in line**. Helpers (subagents) walk in, do their part and
leave. Passing tests throw confetti, a commit rings a bell, a push launches a rocket out of
the window, and MCP calls arrive by courier (toggle them with **Effects**). Everything you
see comes from real Claude Code hook events. Nothing is faked.

> Unofficial community project. Not made by or affiliated with Anthropic.

## Quick start

```bash
npx claude-room
```

The first run shows exactly what it will add to `~/.claude/settings.json`, makes a
backup, and asks before changing anything. Then it opens `http://localhost:4777`.

Just want to look? Open `http://localhost:4777/?demo`.

```bash
npx claude-room doctor      # check the setup
npx claude-room uninstall   # remove only Claude Room's hooks
```

Options: `--no-open` (don't open the browser), `--port <n>` (hooks read `CLAUDE_ROOM_PORT`),
`--yes` (don't ask), `--project` (use `./.claude/settings.local.json`).
Needs Node 18.18 or newer.

### Or: install the hooks as a Claude Code plugin

Prefer not to have anything written into `settings.json`? The package is also a Claude Code
plugin, named `pixel-room` (plugin names starting with `claude-` are reserved for Anthropic).
It bundles the same hooks, pointing at the emitter that ships inside the package:

```text
/plugin marketplace add harpreetkbadhan/claude-room
/plugin install pixel-room@pixel-room
```

Restart Claude Code, then run `npx claude-room` as usual to open the office. When the plugin is
enabled, `npx claude-room` doesn't offer to add settings hooks, and `npx claude-room doctor`
reports `Hooks installed (plugin)`. If you used `npx claude-room install` before, run
`npx claude-room uninstall` so events aren't sent twice (doctor warns about this).

To try the plugin from a clone: `pnpm build && claude --plugin-dir .`

Plugin files: `.claude-plugin/plugin.json` (manifest), `hooks/hooks.json` (the hooks, kept in
sync with the installer by a unit test) and `.claude-plugin/marketplace.json` (lists the plugin,
fetched from the `claude-room` npm package).

## Character editor

Click the gear under the office to give each project a display name, a shirt color and a
hat. Settings are saved in `~/.claude-room/config.json` (or `$CLAUDE_ROOM_HOME`), so every
browser tab shows the same office and updates live.

## Phone view (same Wi-Fi)

Off by default. To see who is waiting at the boss desk from your phone:

```bash
npx claude-room --lan
```

It prints a one-time link and a QR code. Scan it on a phone on the same Wi-Fi. The link
works once and gives that phone a session cookie; every other device on the network is
turned away. Phones get a read-only, mobile layout (agents and the boss queue first, the
office below) with privacy mode always on, and cannot approve, post events, edit settings
or read the replay history. Without `--lan` the server only listens on `127.0.0.1`.

## Privacy

- Runs only on your machine and listens on `127.0.0.1` (unless you opt in with `--lan`).
- No telemetry, no accounts, no network calls besides your own browser to localhost.
- The hook never prints anything and always exits 0, so it can't change what Claude does.
- Room events (not your prompts or file contents) are kept for 30 days in
  `~/.claude-room/events.db` (or `events.jsonl` on Node without `node:sqlite`) so you can
  replay the day. Delete the file any time.
- Secret-looking values (API keys like `sk-…`, `ghp_…`, `xox…-`, `AKIA…`, Bearer tokens,
  passwords in URLs, `API_KEY=…` style values, long hex/base64 strings) are always masked as
  `***` before anything reaches the browser.
- **Privacy mode** (press `P` or the Privacy button): bubbles and the sidebar show only what
  kind of work is happening ("Editing a file", "Running a command"), and questions read
  "Needs your OK". Handy for screen sharing. The choice is remembered in this browser.
- **Energy, cost and hats**: from each session's transcript. The bar over a character is the
  context window left (green, then yellow under 50%, red under 20%, when they get sleepy);
  200k tokens is assumed unless the model id ends in `[1m]`. Turn bars off with **Meters**.
  Costs per agent and the "$X.XX today" chip are estimates at public list prices
  (`src/shared/pricing.ts`), not a bill. Opus wears a crown, Sonnet a cap, Haiku a headband.
- Click a character to zoom into its monitor and see the code it last edited, wrote or ran.
  The monitor keeps showing that last edit or command (labelled "last edit", "last command")
  until the agent edits or runs something new. Only a short, capped snippet is kept in memory,
  secret-looking values are masked, it is never written to the event store, and privacy mode
  hides it completely.

## Kiosk and stream overlay

- `http://localhost:4777/?kiosk=1`: just the office, no sidebar or buttons; the mouse pointer
  hides after 3 seconds. Good for a spare screen or TV.
- `http://localhost:4777/?overlay=1`: transparent background with only the characters and
  their bubbles, for an OBS browser source.

## Replay

Press **Replay** under the office (or open `http://localhost:4777/?replay`) to scrub
through the last 24 hours at 1x, 10x or 60x. Marks on the timeline show boss visits,
errors and commits.

## Develop

```bash
pnpm install
pnpm build && pnpm start      # or: pnpm dev:web for the UI with hot reload
pnpm test && pnpm lint && pnpm typecheck
```

## License

MIT for the code. Fonts (JetBrains Mono, Pixelify Sans) are under the SIL Open Font License, see `web/public/assets/fonts/LICENSE-fonts.txt`.
