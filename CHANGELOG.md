# Changelog

## 0.3.1

### Fixed

- Arcade: a question from a second agent now pauses the game too. The banner names the newest agent and shows "+N more" when several are waiting.
- `status`, `doctor` and `stop` now find the office that belongs to your `CLAUDE_ROOM_HOME`, using the port it recorded, instead of always checking 4777.
- On a first visit the "while you were away" card waits until the welcome tour is closed, so the two no longer overlap.

### Changed

- The release workflow skips a version that is already on npm instead of failing.

## 0.3.0 (first public release)

Watch your Claude Code agents work as tiny pixel office workers.

### The office

- Every Claude Code session shows up as a worker at a desk, driven by hooks (`npx claude-room install`).
- Workers have personalities and moods, a weekly rhythm, coffee-machine talk, and a daily paper, The Claude Room Times.
- A clickable office: every item opens something.
- Art kits for each season and holiday, plus code-drawn worlds: a space station, a cozy cabin and a cyberpunk loft.
- Page themes and office colour moods.
- The office grows with your work: locked desks open as you level up.

### Useful

- Approve permission prompts from the screen.
- Read an agent's conversation in the browser, and send it a message (opt-in).
- A stuck detector, "what it's thinking", and a resume button.
- While you were away, a workflow board, weekly insights and a cost guard.
- Desk commands, a command palette, and the option to hide project names.
- GitHub in the office (opt-in).
- The office starts itself: opt-in autostart, start at login, plus `status` and `stop`.

### Games (opt-in, off by default)

- Earn coins and spend them in the shop.
- A bug hunt built from your real test failures.
- An arcade cabinet and a daily puzzle.

### Settings

- A menu bar across the top of the office opens Settings, or goes straight to any section.

### Under the hood

- Local only: the server listens on localhost, checks the Host header against DNS rebinding, checks Origin and `Sec-Fetch-Site`, and uses a page token.
- Events are stored in SQLite on Node 22.5+, with a JSONL fallback on older Node.
