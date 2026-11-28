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

## Character editor

Click the gear under the office to give each project a display name, a shirt color and a
hat. Settings are saved in `~/.claude-room/config.json` (or `$CLAUDE_ROOM_HOME`), so every
browser tab shows the same office and updates live.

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
