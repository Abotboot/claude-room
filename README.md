<p align="center"><img src="docs/banner-1280x640.png" alt="Claude Room: watch your AI agents work" width="800"></p>

# Claude Room

Watch your Claude Code agents work as tiny pixel office workers.

Every Claude Code session walks into a little office. It types at its desk when it
edits code, goes to the bookshelf to read, runs commands at the server rack and looks
out the window when it searches the web. When it needs your permission it **walks to
the BOSS desk (you) and waits in line**. Helpers (subagents) walk in, do their part and
leave. Everything you see comes from real Claude Code hook events. Nothing is faked.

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

## Privacy

- Runs only on your machine and listens on `127.0.0.1`.
- No telemetry, no accounts, no network calls besides your own browser to localhost.
- The hook never prints anything and always exits 0, so it can't change what Claude does.

## Develop

```bash
pnpm install
pnpm build && pnpm start      # or: pnpm dev:web for the UI with hot reload
pnpm test && pnpm lint && pnpm typecheck
```

## License

MIT for the code. Fonts (JetBrains Mono, Pixelify Sans) are under the SIL Open Font License, see `web/public/assets/fonts/LICENSE-fonts.txt`.
