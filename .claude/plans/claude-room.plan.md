# Plan: Claude Room — Live Animated Office for Claude Agents

**Complexity**: Large (built in releases; the MVP is Medium)
**Location**: /Users/kumar/Documents/claude-room (empty, new project)

## Summary

A local web app that turns real Claude Code activity into a live pixel-art office.
Every session or subagent is a character. Tool use becomes an animation. When Claude
needs permission or asks a question, the character walks to the BOSS desk (you) and
waits. All data comes from Claude Code hooks and transcript JSONL files. Nothing is faked.

## Patterns to Mirror

No existing code, so this is a new project. One real constraint: `~/.claude/settings.json`
already has hooks for Notification, PermissionRequest, PreToolUse, PostToolUse,
PostToolUseFailure, SessionStart, SessionEnd, Stop, SubagentStart, SubagentStop,
TaskCompleted, TeammateIdle and UserPromptSubmit. Our hooks must be **appended**,
never replace these.

## Defaults (change any of these)

- Runs in a browser tab at http://localhost:4777
- Global hooks, so all projects show up
- Original cozy pixel-art style

---

## Feature list

### Release 1 (MVP): "It's alive"

| #   | Feature                                                                                   | Data source                         |
| --- | ----------------------------------------------------------------------------------------- | ----------------------------------- |
| 1   | One character per session, one desk per project                                           | SessionStart / SessionEnd           |
| 2   | Work animations: type (Edit/Write), read (Read/Grep/Glob), terminal (Bash), window (Web*) | PreToolUse / PostToolUse            |
| 3   | Speech bubble with the real detail ("Editing auth.ts", "npm test")                        | tool_input                          |
| 4   | **Walk to the BOSS desk for permission or a question, and queue if several are waiting**  | Notification, PermissionRequest     |
| 5   | Walk back when you answer                                                                 | next PostToolUse / UserPromptSubmit |
| 6   | Subagents come in as junior characters, then hand over a report and leave                 | SubagentStart / SubagentStop        |
| 7   | Error: smoke puff and head scratch                                                        | PostToolUseFailure                  |
| 8   | Done: stretch, then go to the coffee machine                                              | Stop                                |
| 9   | Live event log sidebar                                                                    | all                                 |

### Release 2: "Feels like a real office"

| #   | Feature                                                                                                                   | Data source                           |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| 10  | **Monitor zoom**: click a character to see the actual code it's writing, typed out live with syntax highlighting          | Edit/Write tool_input                 |
| 11  | **Todo whiteboard**: the agent's task list on a kanban board in the room                                                  | TodoWrite / Task tools, TaskCompleted |
| 12  | **Impatience meter**: waiting at the boss → taps foot (30s) → yawns (2m) → falls asleep (5m), plus a browser notification | timer                                 |
| 13  | **Energy bar = context window**: gets tired as context fills, and drinks coffee on compaction                             | transcript JSONL usage, PreCompact    |
| 14  | **Cost meter** for each agent and for the day (tokens → $)                                                                | transcript JSONL usage                |
| 15  | Model hats: Opus, Sonnet and Haiku each look different                                                                    | transcript model field                |
| 16  | Celebrations: confetti when tests pass, a bell on git commit, a rocket on git push                                        | Bash command + exit result            |
| 17  | MCP calls: a courier arrives with a package labeled with the connector name (Linear, Slack…)                              | tool_name `mcp__*`                    |
| 18  | Plan mode: the character draws on the whiteboard                                                                          | plan-mode tools                       |
| 19  | Sound effects and an ambient lo-fi toggle                                                                                 | —                                     |
| 20  | Rooms: one room per project with tabs to switch, plus an overview of all rooms                                            | cwd                                   |

### Release 3: "Power features"

| #   | Feature                                                                               | Notes                                                                                                            |
| --- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 21  | **Approve from the screen**: Allow / Deny buttons on the boss desk                    | PermissionRequest hook waits for a reply from the server (timeout, then falls back to the terminal). Opt-in only |
| 22  | **Replay timeline**: scrub through the day and watch it again at 10x                  | events saved to SQLite/JSONL                                                                                     |
| 23  | Day stats wall: files changed, tests run, commits, cost, busiest agent, heatmap       | event store                                                                                                      |
| 24  | Export a GIF or video clip of a session                                               | canvas capture                                                                                                   |
| 25  | Agent teams: teammates pass notes to each other and an idle teammate sits on the sofa | TeammateIdle, SendMessage                                                                                        |
| 26  | TV / kiosk mode and an OBS overlay mode (transparent background) for streaming        | —                                                                                                                |
| 27  | Privacy mode: hide code and file names (for screen sharing)                           | —                                                                                                                |
| 28  | Phone view: see who's waiting at the boss desk from your phone on the same Wi-Fi      | LAN bind, opt-in with a token                                                                                    |
| 29  | Character editor: names, colors, outfits for each project                             | localStorage                                                                                                     |

---

## Architecture

```
Claude Code ──hook──> hooks/emit.sh ──POST /event──> server (Node, ws, zod)
                                                        │  ├─ reducer: agent state
~/.claude/projects/*.jsonl ──tail──> transcript reader ─┤  ├─ event store (SQLite)
                                                        │  └─ (R3) permission broker
                                                        ▼ WebSocket
                                              web (Vite + TS + PixiJS)
                                              office scene, UI panels
```

## File structure

```
claude-room/
  package.json (pnpm workspace)
  hooks/emit.sh                 # fire-and-forget, 1s timeout, always exit 0
  hooks/install.ts              # safely MERGES hooks into settings.json (backs it up first)
  packages/shared/              # event + state types, zod schemas
  packages/server/src/
    index.ts  http.ts  ws.ts
    reducer/agentReducer.ts     # pure (state, event) => newState
    transcript/tailer.ts        # usage, model, todos from JSONL
    store/eventStore.ts         # R2/R3
  packages/web/src/
    main.ts  net/socket.ts
    scene/Office.ts  scene/layout.ts  scene/pathfinding.ts
    actors/Character.ts  actors/animations.ts
    ui/Bubble.ts  ui/EventLog.ts  ui/MonitorZoom.ts  ui/Whiteboard.ts
    assets/sprites/             # original pixel art
  tests/ (vitest unit + playwright e2e)
```

## Tasks (in order)

### Task 1: Scaffold

- pnpm workspace, TypeScript strict, Vite, Vitest, ESLint/Prettier
- **Validate**: `pnpm build && pnpm test`

### Task 2: Shared event schema (TDD)

- zod schema for each hook payload, mapped to our `RoomEvent` union
- **Validate**: unit tests with real sample hook JSON

### Task 3: Server + hook emitter

- `POST /event` accepts only localhost, validates input, broadcasts over ws
- `emit.sh` never blocks Claude (curl `--max-time 1`, `|| true`)
- **Validate**: `echo '{...}' | hooks/emit.sh` shows up in the ws client

### Task 4: Agent reducer (TDD, core logic)

- States: idle, walking, working(kind), asking_boss, returning, done, error
- Boss queue ordering and subagent parent/child links
- **Validate**: 80%+ coverage on the reducer

### Task 5: Hook installer

- Back up `settings.json`, append our command to each event and never touch existing entries. Includes `--uninstall`
- **Validate**: diff before and after, and existing hooks are unchanged

### Task 6: Office scene + characters

- Tile layout, desks, boss desk, coffee machine, shelf, window
- Placeholder shapes first, then sprites
- Grid pathfinding (A*) between fixed points
- **Validate**: Playwright test that a fake event moves a character to the boss desk

### Task 7: Bubbles, event log, end-to-end with real Claude

- **Validate**: run Claude in another terminal, see it work, trigger a permission and watch the walk to the boss

**→ Release 1 done. Demo.**

### Tasks 8–14: Release 2 features (#10–20), each with reducer tests first

### Tasks 15–20: Release 3 features (#21–29); approving from the screen gets its own security review

## Validation

```bash
pnpm lint && pnpm typecheck && pnpm test --coverage && pnpm e2e
```

## Risks

| Risk                                                  | Level  | Mitigation                                                                         |
| ----------------------------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| A hook slows or breaks Claude                         | HIGH   | Fire-and-forget, 1s timeout, exit 0, tested with the server off                    |
| Installer damages the existing hooks in settings.json | HIGH   | Back up first, merge-only, uninstall command, diff check                           |
| Approving from the screen = remote code approval      | HIGH   | R3, opt-in, localhost only, per-launch token, terminal fallback                    |
| Code and secrets shown on screen                      | MEDIUM | 127.0.0.1 bind, privacy mode, redact `.env`-like values                            |
| Transcript JSONL format changes                       | MEDIUM | One parser module that keeps working (degrades gracefully) when fields are missing |
| Art/animation polish eats time                        | MEDIUM | Shapes first, sprites later, so features aren't blocked by art                     |
| Many agents = too many sprites                        | LOW    | PixiJS handles hundreds, cap at 30 per room                                        |

## Estimates

- Release 1: ~1–1.5 days
- Release 2: ~2–3 days
- Release 3: ~3–4 days

## Acceptance (Release 1)

- [ ] Real Claude session shows up as a character within 1s
- [ ] Permission prompt makes the character walk to the boss and come back after you answer
- [ ] Subagents show up and leave
- [ ] Claude works normally with the server off
- [ ] Existing hooks untouched, tests pass with 80%+ coverage on server logic
