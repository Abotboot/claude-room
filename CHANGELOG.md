# Changelog

## 0.1.0 (first public release)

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
