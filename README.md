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

## Approve from the screen (opt-in)

Off by default. Turn it on to get **Allow / Deny** buttons on the boss queue card and in the
agent's speech bubble, showing the full command or file:

```bash
npx claude-room install --approve-from-screen      # turn on (asks first, backup made)
npx claude-room install --no-approve-from-screen   # turn off
```

- It adds one extra `PermissionRequest` hook (`~/.claude-room/permission.mjs`). It waits up to
  55 seconds for your click. With no click, the server down, or any error it prints nothing,
  and Claude asks in the terminal as usual. Nothing is ever approved automatically.
- What you see is what you approve: the full Bash command, or every field of other tools
  (for example the path and the new text of an Edit). Hidden characters (controls, bidi
  overrides, zero-width) are shown as `[U+XXXX]`. Anything too long to show in full can only
  be denied on the screen; allow it in the terminal. The bubble buttons act only on the
  request the queue card shows in full.
- Web pages and other sites cannot answer: a fresh random secret every time the server starts,
  handed only to a same-origin browser request (`Sec-Fetch-Site: same-origin`), plus Host and
  Origin checks against DNS rebinding. Each answer works once and only for a request that is
  still waiting.
- Threat model: other programs running as **your user** on this machine are trusted, just
  like they are for your `~/.claude` settings. Such a program could forge those headers, read
  the secret and answer, or fill the 32 waiting slots (new requests then fall back to the
  terminal). If that is not acceptable for you, leave this feature off.
- Every click is logged as one JSON line in `~/.claude-room/approvals.log` (mode 0600, the
  folder 0700, rotated to `approvals.log.1` at 5 MB). It holds full commands, which can contain
  secrets. Timeouts are not logged: they change nothing.
- While the hook waits, the terminal prompt may appear only after it gives up, so answer on
  the screen or turn the feature off if you prefer the terminal.

## Privacy

- Runs only on your machine and listens on `127.0.0.1`.
- No telemetry, no accounts, no network calls besides your own browser to localhost.
- The hook never prints anything and always exits 0, so it can't change what Claude does
  (the opt-in approve hook above only answers with your explicit click).

## Develop

```bash
pnpm install
pnpm build && pnpm start      # or: pnpm dev:web for the UI with hot reload
pnpm test && pnpm lint && pnpm typecheck
```

## License

MIT for the code. Fonts (JetBrains Mono, Pixelify Sans) are under the SIL Open Font License, see `web/public/assets/fonts/LICENSE-fonts.txt`.
