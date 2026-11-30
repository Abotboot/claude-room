<p align="center"><img src="docs/banner-1280x640.png" alt="Claude Room: watch your AI agents work" width="800"></p>

# Claude Room

[![npm](https://img.shields.io/npm/v/claude-room?color=cb3837&logo=npm)](https://www.npmjs.com/package/claude-room)
[![license](https://img.shields.io/npm/l/claude-room)](LICENSE)
[![node](https://img.shields.io/node/v/claude-room)](package.json)

<p align="center">
  <a href="https://harpreetkbadhan.github.io/claude-room/"><img src="https://img.shields.io/badge/%E2%96%B6%20%20Try%20it%20in%20your%20browser-no%20install-d97757?style=for-the-badge&labelColor=2b2522" alt="Try it in your browser: no install" height="48"></a>
</p>

**Watch your Claude Code agents work as tiny pixel office workers, and see at a glance who needs you.**

Every Claude Code session walks into a little office. It types at its desk when it edits code,
reads at the bookshelf, runs commands at the server rack and looks out of the window when it
searches the web. When it needs your permission it **walks to the BOSS desk (you) and waits in
line**. Everything you see comes from real Claude Code hook events. Nothing is faked.

<p align="center"><img src="docs/demo.gif" alt="Claude Room in action: tests pass and confetti falls, a commit rings a bell, a push launches a rocket past the window" width="720"></p>

<p align="center"><img src="docs/screenshots/office.png" alt="The office: three agents at work, one waiting at the boss desk, the boss queue in the sidebar" width="900"></p>

> Unofficial community project. Not made by, endorsed by or affiliated with Anthropic.
> "Claude" and "Claude Code" are names of Anthropic's products, used here only to say what
> this tool works with.

## Quick start

Needs Node 18.18 or newer and Claude Code. Claude Room has two parts: the **office** (a small
local web page) and the **hooks** (they tell the office what Claude Code is doing). Pick one
way to add the hooks:

**Option A: npm only (one command)**

```bash
npx claude-room
```

The first run shows exactly what it will add to `~/.claude/settings.json`, makes a backup and
asks before changing anything. Then it opens `http://localhost:4777`. Start (or restart)
Claude Code in any project and your agents walk in.

**Option B: Claude Code plugin (nothing written to `settings.json`)**

In Claude Code:

```text
/plugin marketplace add harpreetkbadhan/claude-room
/plugin install pixel-room@pixel-room
```

Restart Claude Code, then open the office in a terminal with `npx claude-room`. See
[Claude Code plugin](#or-install-the-hooks-as-a-claude-code-plugin) for details.

Use it often? Install it once instead of using `npx` each time:

```bash
npm install -g claude-room
claude-room
```

Just want to look? [Try the demo online](https://harpreetkbadhan.github.io/claude-room/), or
open `http://localhost:4777/?demo` for the same made-up office running locally.

| Command                     | What it does                                                 |
| --------------------------- | ------------------------------------------------------------ |
| `npx claude-room`           | Start the office (installs the hooks on first run)           |
| `npx claude-room install`   | Add the hooks to `~/.claude/settings.json` (backup first)    |
| `npx claude-room uninstall` | Remove only Claude Room's hooks                              |
| `npx claude-room doctor`    | Check that everything is set up                              |
| `npx claude-room emit`      | Send one hook event from stdin (this is what the hooks call) |

| Option        | Meaning                                                                             |
| ------------- | ----------------------------------------------------------------------------------- |
| `--yes`, `-y` | Don't ask before changing settings                                                  |
| `--project`   | Use `./.claude/settings.local.json` instead of the global settings                  |
| `--no-open`   | Don't open the browser                                                              |
| `--port <n>`  | Port (default 4777). Hooks read `CLAUDE_ROOM_PORT`, so set it to the same number    |
| `--lan`       | Phone view on the same Wi-Fi (see [Phone view](#phone-view-opt-in)). Off by default |

### Or: install the hooks as a Claude Code plugin

Prefer not to have anything written into `settings.json`? The npm package is also a Claude Code
plugin, named `pixel-room`. It bundles the same hooks, pointing at the emitter that ships
inside the package.

1. In Claude Code, add this repo as a plugin marketplace and install the plugin:

   ```text
   /plugin marketplace add harpreetkbadhan/claude-room
   /plugin install pixel-room@pixel-room
   ```

   Or pick it from the list: run `/plugin`, open **Discover**, and choose **pixel-room**.

2. Restart Claude Code so the hooks load.
3. Open the office in a terminal: `npx claude-room`. The plugin only sends events; the office
   is what you look at.
4. Check it: `npx claude-room doctor` should say `Hooks installed (plugin)`.

When the plugin is enabled, `npx claude-room` doesn't offer to add settings hooks. If you used
`npx claude-room install` before, run `npx claude-room uninstall` so events aren't sent twice
(doctor warns about this).

| In a terminal                                   | What it does                        |
| ----------------------------------------------- | ----------------------------------- |
| `claude plugin update pixel-room@pixel-room`    | Get the newest version              |
| `claude plugin disable pixel-room@pixel-room`   | Pause the hooks (office goes quiet) |
| `claude plugin uninstall pixel-room@pixel-room` | Remove the plugin                   |

To try the plugin from a clone: `pnpm build && claude --plugin-dir .`

Plugin files: `.claude-plugin/plugin.json` (manifest), `hooks/hooks.json` (the hooks, kept in
sync with the installer by a unit test) and `.claude-plugin/marketplace.json` (lists the plugin,
fetched from the `claude-room` npm package).

If Claude Room made you smile, a ⭐ on GitHub helps other people find it.

## What you see

| On screen                                              | What Claude is doing                                    |
| ------------------------------------------------------ | ------------------------------------------------------- |
| Walks in through the door                              | A session started (`SessionStart`)                      |
| Types at a desk                                        | Editing or writing a file (`Edit`, `Write`)             |
| Sits at the desk, thinking                             | Working on your prompt between tools                    |
| Reads at the bookshelf                                 | Reading or searching code (`Read`, `Grep`, `Glob`)      |
| Stands at the server rack                              | Running a command (`Bash`)                              |
| Looks out of the window                                | Searching or fetching the web (`WebSearch`, `WebFetch`) |
| Draws on the whiteboard                                | Planning (plan mode) or updating its todo list          |
| Walks to the BOSS desk and waits in line               | Needs your permission or has a question                 |
| Taps a foot, then falls asleep in the queue            | You haven't answered for 30 seconds, then 2 minutes     |
| Smoke puff and head scratch                            | A tool failed (`PostToolUseFailure`)                    |
| Smaller junior walks in, hands over a report, leaves   | A subagent (`SubagentStart` / `SubagentStop`)           |
| Courier brings a package labelled "Linear", "Slack"... | An MCP tool call                                        |
| Confetti / a bell / a rocket out of the window         | Tests passed / `git commit` / `git push`                |
| Paper plane flies between two agents                   | Agent teams: one teammate sends another a message       |
| Gets a coffee at the coffee machine                    | Compacting its context (`PreCompact`)                   |
| "Done! Coffee time", then rests on the sofa            | Finished the turn (`Stop`)                              |
| Naps on the sofa                                       | An idle teammate (`TeammateIdle`)                       |
| Walks out of the door                                  | The session ended (`SessionEnd`)                        |
| Bar over the head (green, yellow, red)                 | Context window left; sleepy when it runs low            |
| Crown / cap / headband                                 | Opus / Sonnet / Haiku                                   |

The speech bubble shows the real detail ("Editing cart.ts", "$ npm test"). The sidebar lists
who is in the room, the boss queue, the agent's todo list and a live activity log.

## Features

### Rooms

One room per project. Tabs over the office switch between **All** and each project; the
**Rooms** cards in the sidebar show how many agents each has and who is waiting.

Agents working in a git worktree inside a repo (`<repo>/.claude/worktrees/<name>` or
`<repo>/.worktrees/<name>`) join that repo's room, with its name, colour and stats. Older
history from such worktrees is moved into the repo's room too.

<p align="center"><img src="docs/screenshots/office-live.png" alt="Two projects in one office: an agent editing, one running tests, one searching the web and one waiting at the boss desk" width="720"></p>

### Boss queue

Up to three spots in front of the BOSS desk, then a list in the sidebar. The card shows who
asks, what they want to do and how long they have waited. Answer in that agent's Claude Code
terminal and it walks back to work. Press **Bell** to get a browser notification (and a dot on
the tab icon) when someone starts waiting.

### Monitor zoom

Click a character to look over its shoulder: the code it last edited or wrote, typed out with
syntax highlighting and the changed lines marked, or the command it last ran.

<p align="center"><img src="docs/screenshots/monitor.png" alt="Monitor zoom showing a real Edit with the added line highlighted" width="720"></p>

### Desk zoom

Click a desk (not the person on it) and the camera glides in. The card beside it shows who
works there, their model, cost and context left, what they are doing, the real code or
command on their screen, their todos as sticky notes and their latest actions. Esc or a click
on the floor zooms back out.

<p align="center"><img src="docs/screenshots/desk-zoom.png" alt="Desk zoom: one desk up close with a card showing the agent, its terminal command and latest actions" width="720"></p>

### Office items

Everything in the office opens something. Point at an item to see its name, click it for a
small card (Esc or × closes it). The **Items** button lists the same cards for the keyboard
and screen readers.

| Item                  | What its card shows                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clock                 | The time, how long agents were at work today, the first and latest activity, and when the room turns to morning, day, evening and night.         |
| Window                | A bigger view out of the window, with the time of day, rain and season decorations.                                                              |
| Whiteboard            | Every agent's tasks in one place (To do, Doing, Done), and a link to put any agent's list up on the wall.                                        |
| Boss desk             | Approvals and questions waiting for you.                                                                                                         |
| Employee of the month | Which project earned the frame and why (its tool calls in the last 30 days).                                                                     |
| Bookshelf             | Past days: open the replay or read the last four weekly newspapers.                                                                              |
| Trophy shelf          | Your achievements (once the shelf is earned).                                                                                                    |
| Door                  | Who came in and who left today.                                                                                                                  |
| Couch                 | Who is on a break, and for how long.                                                                                                             |
| Coffee machine        | Today's estimated cost and coffee breaks (memory tidy-ups), and who is at the machine.                                                           |
| Posters and plants    | A quick picker to put the posters up or down and choose each plant.                                                                              |
| GitHub rack           | Your open pull requests with their checks, and pull requests waiting for your review (see [GitHub in the office](#github-in-the-office-opt-in)). |
| Mail tray             | How many GitHub notifications are unread, the latest few titles and a link to all of them.                                                       |
| Workflow board        | Helper runs on show: progress, time running and the latest results (see [Workflow board](#workflow-board)).                                      |

Cards only show what the rest of the page already shows: privacy mode keeps hiding questions,
task names and costs, and **Hide project names** hides them here too. In kiosk mode and on a
phone the cards are read-only, and the history cards say the history stays on this computer.
The stream overlay has no item cards. Click areas follow the office look: move a poster or pick
a new plant and its card moves with it. Characters always win the click (the monitor), and
desks keep their zoom.

<p align="center"><img src="docs/screenshots/item-card.png" alt="The whiteboard card: one agent's tasks in To do, Doing and Done" width="720"></p>

### Conversation

The **Conversation** button (in the monitor, the desk card and the task list) opens a drawer
with what you asked the agent, what it answered and every tool it ran, with ✓ or ✗ for how
each ended. It is read live from the session transcript, with secrets masked and long
messages cut. Thinking and tool output stay in the transcript. It works on this computer
only: phones never get it, and privacy mode closes it.

<p align="center"><img src="docs/screenshots/conversation.png" alt="The conversation drawer: the question, a formatted answer with a heading, code and a list, a failed test step, and the message box at the bottom" width="720"></p>

### Energy, cost and hats

Read from each session's transcript in `~/.claude/projects`. The bar over a character is the
context window left (200k tokens assumed unless the model id ends in `[1m]`); it fetches a
coffee when the context is compacted. Costs per agent and the "$X.XX today" chip are **estimates** at
public list prices (`src/shared/pricing.ts`), not a bill. Turn the bars off with **Energy bars**
in Settings (the gear).

### Cost guard

Set a **daily budget** in Settings, under Office (or press Ctrl+K and pick **Set a daily
budget**). It is off until you type an amount in dollars. The office keeps it in
`~/.claude-room/config.json`, so every tab on this computer uses the same budget.

- At 80% of today's estimated cost you get one calm note, and the cost chip gets a yellow edge.
- At 100% the lights dim a little, the coffee machine shows today's spend, the boss desk says
  "Over today's budget", the cost chip turns red and you get one notification that day (a
  browser one too when the bell is on).

It only shows things. It never stops or blocks your agents. The cost is the same estimate as
the chip, not a bill. Privacy mode leaves the amounts out of the notes and the coffee machine.
The phone view gets no budget.

<p align="center"><img src="docs/screenshots/budget.png" alt="Over the daily budget: the room is a little darker, the coffee machine shows $4.50, the boss desk says Over today's budget and the cost chip is red" width="720"></p>

### Whiteboard and tasks

The agent's todo list is pinned to the whiteboard as a small kanban (To do, Doing, Done) and in
the **Tasks** panel of the sidebar. Click a character to show its list.

### Celebrations and couriers

Passing tests throw confetti, a commit rings a bell, a push launches a rocket, and MCP calls
arrive by courier with the connector's name on the box. Turn them all off with **Effects** in
Settings.

### Surprises

A few small surprises, each set off by something that really happened:

| Surprise                               | When it happens                                                                 | At most                              |
| -------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------ |
| Desk bell and a short cheer            | An agent merges a pull request with `gh pr merge`                               | Once every 2 minutes                 |
| The plumber goes to the GitHub rack    | Checks on one of your pull requests turn red (needs GitHub in the office)       | Once every 15 minutes                |
| Morning paper on the boss desk         | The first event after 6 quiet hours. It sums up the last working day            | Once a day                           |
| A small trophy over the workflow board | A helper run of 10 minutes or more finishes                                     | Once every 5 minutes                 |
| Pizza delivery                         | Friday from noon to 6 pm, someone is working, and the week had 15+ active hours | Once a day (shared with pizza night) |

Their sounds play only when **Sound** is on. With reduced motion, you get a short note instead
of anything that walks or pops. No surprise goes off in focus mode, replay, the stream overlay or
on a phone. Privacy mode keeps names out of the morning paper. Turn them
all off with **Surprises** in Settings, or type `surprises` in the command palette; type
`morning` to read today's paper.

<p align="center"><img src="docs/screenshots/surprises.png" alt="The plumber fixing the GitHub rack, its lights red" width="720"></p>

### Coffee talk

When two agents take a break together at the coffee machine or on the sofa, they swap a short
speech bubble about what they really did lately: "Finally got the tests green", "Third try on
that migration…", "Touched 12 files today". Each line is a fixed sentence filled in with counts
and a short word (a file name or "the tests") from the agent's own events. Command text never
shows. A pair talks at most once every 5 minutes. Privacy mode, kiosk and the stream overlay
turn it into small talk ("Good coffee today"). Turn it off with **Coffee talk** in Settings,
or type `coffee` in the command palette.

<p align="center"><img src="docs/screenshots/coffee-talk.png" alt="Two agents on the sofa; one says: Tests are green again. Phew" width="720"></p>

### Stuck agents

The office notices when an agent goes in circles, from its real events only:

- the same command fails 3 times in 10 minutes;
- the same file is edited 6 times in 10 minutes, with failures in between;
- the agent is working but nothing new has happened for 10 minutes, and no tool is still
  running. Waiting for your answer, for your next task (after you press Esc), or for its
  helpers to finish, never counts.

A stuck agent gets a red **!** by its head, and its monitor says why in plain words ("npm test
failed 4 times in 6 minutes"). With the **Bell** on, you also get a notification while the tab
is hidden. Everything clears by itself once work moves on: the command passes, tests pass or a
new prompt comes in. Open the command palette and type `stuck` to see who is stuck and why.
**Stuck alerts** in Settings turns the toasts and notifications off. Privacy mode keeps the
reason and hides the command and file name.

<p align="center"><img src="docs/screenshots/stuck.png" alt="The monitor of a stuck agent: Looks stuck: npm test failed 4 times in 1 minute" width="720"></p>

### Workflow board

When one session runs many helpers side by side (3 or more busy at once, or started within 2
minutes of each other), a flip chart goes up by the boss desk. It shows how many helpers have
finished and a progress bar: green for done, red for failed, amber for still running. Click it,
or open the command palette and pick **Open the workflow board**, for the card: the session's
name, helpers done, running and failed, how long the run has taken, and the last 5 helpers to
finish with the first line of their answer when Claude Code sends one.

Everything comes from the hook events the office already gets. A helper counts as failed when
it stopped with no answer right after a failed step, when its session ended before it finished,
or when it has been silent for an hour. A helper whose last search found nothing but that still
answered counts as done. The board comes down 10 minutes after the run ends; today's stats and the weekly
newspaper still count the run. Privacy mode hides the results, and phones get no board.

<p align="center"><img src="docs/screenshots/workflow-board.png" alt="The workflow board card: eight helpers for one session, a progress bar, and the latest results" width="720"></p>

### Replay

Press **Replay** (or open `http://localhost:4777/?replay`) to scrub through the last 24 hours at
1x, 10x or 60x. Marks on the timeline show boss visits, errors and commits.

<p align="center"><img src="docs/screenshots/replay.png" alt="Replay timeline under the office with markers for a boss visit and a commit" width="720"></p>

### Day stats and recording

**Stats** opens today's wall: files changed, tests passed and failed, commits, estimated cost,
boss visits, average wait, the busiest agent, helper runs and activity by hour.

**Record 10s** saves a clip of the office. The button next to it switches between **WebM**
video and **GIF** (480 px wide, easy to drop into a chat or a pull request). To record an
earlier moment, open **Replay**, move the timeline to where you want to start, pick a speed
and press **Record replay**: it records what plays until you click again or the replay stops
(up to 60 s of WebM or 20 s of GIF).

<p align="center"><img src="docs/screenshots/stats.png" alt="Today's stats: files changed, tests, commits, cost, boss visits and an hourly heatmap" width="720"></p>

### This week

**This week** (a button on the stats wall, or "Open this week" in the command palette) puts
the last 7 days next to the 7 before: active hours per day as a small bar chart, sessions,
agents and helpers, tasks done, failed steps, the busiest hour, estimated cost per project
(top 5) and the commands that failed most (top 5, with secrets hidden). With GitHub on, it
also counts pull requests merged with `gh pr merge`.

Everything is counted on your computer from the office's own history (`GET /api/insights`,
for this computer only, never phones). Spend is not in that history, so the office keeps a
small private `costs.json` with the estimated cost per project per day. Privacy mode hides
project names and commands here. With little history yet, it says so instead.

<p align="center"><img src="docs/screenshots/week.png" alt="This week: active hours, sessions, tasks, failed steps and cost next to last week, a bar per day, cost by project and the most failing commands" width="720"></p>

### First visit and settings

The first time you open the office, a short welcome (four small steps) says what you are
looking at, what to click, where the settings are and how privacy mode works. Skip it, finish
it or press Esc: it never shows again in that browser. It never shows in the demo, kiosk, stream
overlay or phone view. While no agent is in the room, a note says how agents walk in and how to
check the setup with `npx claude-room doctor`.

The bottom bar keeps the everyday buttons (sound, privacy, replay, bell, items, stats,
recording, mini window). Everything else is in one **Settings** panel. The menu bar across the top
of the office opens it: **Settings**, or any section by name to go straight there. The section
tabs inside the panel stay pinned while you scroll:

- **Look:** office world (see [Worlds](#worlds)), everything unlocked (see [The office grows](#the-office-grows)), lighting, page theme, office colours, season and holiday decorations, and the decor
  (rug, plants, desk items, posters, employee of the month).
- **Sound:** sound on or off, volume and the lo-fi loop.
- **Privacy:** privacy mode and hiding project names.
- **Office:** energy bars, effects, focus mode, [coffee talk](#coffee-talk),
  [stuck alerts](#stuck-agents) and an optional [daily budget](#cost-guard).
- **Games:** the optional [games add-on](#games-optional-add-on).
- **Opt-ins:** whether approve from the screen, messages from the screen and GitHub in the
  office are on, with the command that turns each one on or off. The page only shows this; the
  terminal command changes it. Approve from the screen is checked in your global settings and
  the folder Claude Room started in; for a `--project` install in another folder, run
  `npx claude-room doctor` there.
- **Characters:** the character editor (below).

Your choices are remembered in this browser, as before.

### Character editor

The **Characters** part of the settings panel gives each project a display name, a shirt color
and a hat. They are saved in `~/.claude-room/config.json`, so every open tab shows the same
office.

Some hours it rains on the office window (add `?rain` to the address to see it now). With
reduced motion turned on in your system settings, it never rains.

**Mini** (Chrome and Edge) opens a small always-on-top window with only the boss queue and the
counters, for when the office tab is hidden behind other windows.

### Page themes and office colours

The **Look** part of the settings panel has these choices, remembered in this browser:

- **Page theme** colours the sidebar, cards, the conversation drawer, settings and the bottom
  bar: **Cream** (the original look, the default), **Dark** or **High contrast** (black, white
  and yellow). If your system asks for more contrast, High contrast is picked until you choose
  another. Every theme keeps text at WCAG AA contrast or better.
- **Office colours** tint the office itself: **Natural** (no tint), **Warm**, **Cool**,
  **Sepia**, **Mono** or **Neon night**. The tint sits on top of the time of day, seasons and
  holidays, so they all still change as usual. Speech bubbles keep their own colours, and
  people stay easy to read in every mood.

The office itself can also be a whole other place: see [Worlds](#worlds).

<p align="center"><img src="docs/screenshots/theme-dark.png" alt="The Dark page theme with the Neon night office colours, the settings panel open on Look" width="720"></p>

### Worlds

**Settings → Look → Office world** swaps the whole room. **Classic** (the painted office) is the
default; three more are drawn by code as pixel art:

- **Space station**: riveted steel walls, a grid floor, hovering console desks, glowing alien
  plants and a status panel of blinking lights. A planet turns in the big window through the
  day. Everyone wears a space helmet.
- **Cozy cabin**: log walls, a plank floor and a rug, a crackling fireplace, warm lamps and
  string lights. The sun rises over snowy pines in the morning and snow falls at night. Plaid
  shirts, beanies and scarves.
- **Cyberpunk loft**: dark brick with neon signs, cables and holo screens. Rain on a wet neon
  skyline. Neon-trimmed jackets and visors.

Each world looks different in the morning, day, evening and night (lamps, screens and neon glow
after dark). Every desk, monitor, door and item stays where Classic has it, so people, bubbles,
item cards and approvals work the same; privacy mode, kiosk, the stream overlay, demo, replay
and the phone view work in every world, and page themes and office colours sit on top. Seasons,
holidays, posters and upgrades show in Classic only. Add `?world=cozy-cabin` to the address to
try one without saving it (`?demo&world=space-station` works too).

|                                                                                                                                                                 |                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/world-space-station-night.png" alt="The space station at night: hover desks glow and a dark planet hangs in the window" width="420"> | <img src="docs/screenshots/world-cyberpunk-loft-night.png" alt="The cyberpunk loft at night: neon signs, holo screens and rain on a neon city" width="420"> |
| Space station, night                                                                                                                                            | Cyberpunk loft, night                                                                                                                                       |
| <img src="docs/screenshots/world-cozy-cabin-morning.png" alt="The cozy cabin in the morning: sunrise over snowy pines and a lit fireplace" width="420">         | <img src="docs/screenshots/world-cozy-cabin-night.png" alt="The cozy cabin at night: warm lamps, the fire and snow falling outside" width="420">            |
| Cozy cabin, morning                                                                                                                                             | Cozy cabin, night                                                                                                                                           |

Want your own? A world is one small recipe file, and Claude Code can write it for you: ask
something like "make a beach hut world" and follow [docs/worlds.md](docs/worlds.md) (the recipe
fields, an example, and how to preview it with `?world=`).

### The office grows

The office starts small and grows with your real work. It has six levels: **Garage**, **Spare
room**, **Small office**, **Office**, **Big office** and **Studio**. The **Lv** badge in the
bottom bar shows your level and how far it is to the next one. Click it (or pick **Open the
office level** in the command palette) for the card: what has counted so far and what each
level brings.

Points come from milestones the office counts from its own history, on your computer:

- 10 points for each hour with agents at work (counted in quarter hours);
- 5 for each task an agent finishes on its todo list;
- 4 for each session (once a day);
- 25 for each day of your longest streak of active days in a row;
- 20 for each pull request merged with `gh pr merge`, while GitHub in the office is on.

The garage has three open desks; the others wait under dust sheets, and the floor has moving
boxes. Each level opens one more desk until all six are open, and adds decor: two plants, an
office dog, a coffee bar, a plant wall and a jukebox. The drawn worlds open too: **Cozy cabin**
at level 3, **Space station** at 4 and **Cyberpunk loft** at 5. Classic is always open.

Nothing is ever taken away. An agent always gets its desk (the sheet comes off while it works),
a world you once picked in this browser stays yours even after you switch away, and an
existing office starts at the level its stored history earns. A browser that used the office
before levels keeps everything it had: **Everything unlocked** starts on there (once, with a
short note), and its worlds stay open even if you turn it off. Turn on **Everything unlocked** in Settings, under Look (or in the command
palette), to have it all now. On a level up you get a short note and a party (no confetti
with Effects off in Settings or reduced motion in your system), and the weekly newspaper prints it.

The counts are kept in `~/.claude-room/levels.json` and only the office writes them: the page
can read the level (`GET /api/level`, this computer only) but never change it. They hold
numbers only, nothing from your agents' work. Level decor shows in Classic; phones and the demo
show the full office, and the stream overlay shows none of it.

|                                                                                                                                                |                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/level-garage.png" alt="Level 1, the garage: two desks under dust sheets and moving boxes on the floor" width="420"> | <img src="docs/screenshots/level-studio.png" alt="Everything unlocked: all six desks, plants, an office dog, a coffee bar, a plant wall and a jukebox" width="420"> |
| Level 1, the garage                                                                                                                            | Everything unlocked                                                                                                                                                 |

<p align="center"><img src="docs/screenshots/level-card.png" alt="The office level card: progress to the next level, what counted and what each level brings" width="720"></p>

### Games (optional add-on)

Off by default. Turn on **Get games** in Settings, under Games (or type `games` in the command
palette and pick **Turn on games**). Until then nothing game-related is downloaded or runs: the
game code is a separate file of about 33 KB (13 KB zipped) that the page fetches only when the
switch is on. The arcade's games are one more file of about 21 KB (9 KB zipped), fetched the
first time you open the cabinet, and the daily puzzles one of about 10 KB (4 KB zipped), fetched
the first time you open the puzzle. Turning it off takes everything back out of the office. The switch is kept in
`~/.claude-room/config.json`, so every tab on this computer agrees. Phones never get games.

- **Coins** come only from real work, counted by the office from its own history:

  | What happened                                                 | Coins | Most per day |
  | ------------------------------------------------------------- | ----- | ------------ |
  | A task on an agent's todo list is done                        | 2     | 30           |
  | A session ends                                                | 5     | 25           |
  | A step that failed works later (same agent and command)       | 3     | 30           |
  | Checks on a pull request turn green (GitHub in the office on) | 5     | 25           |
  | A pull request is merged with `gh pr merge` (GitHub on)       | 10    | 50           |
  | A bug squashed in Bug Hunt (one per real failure; golden: 3)  | 1     | 20           |
  | Today's puzzle answered right (one try a day)                 | 5     | 5            |

  The daily caps mean a flood of events can never earn more than a normal busy day. When games
  are first turned on, the last week of history counts.

- **The shop counter** stands by the left wall, and the coins badge sits next to the level badge.
  Click either (or pick **Open the shop** in the palette) for the shop card: desk styles,
  chairs, lamps, pets, rugs, window views, office plants and trophies. A bought item goes
  straight into the office, in every world where it fits (window views only in Classic). Click an
  item you own to put it away or use it again. Everything is just for looks.

The coins are kept in `~/.claude-room/coins.json` (private to you). Only the office writes it: the
page can read the coins, buy and pick what is in use, and the only ways it can add a coin are a
Bug Hunt squash, which the office checks against a real failed step, and the day's puzzle,
which the office checks against its own copy. Wall displays (kiosk) show
the shop but cannot buy. The demo has no coins.

|                                                                                                                                                       |                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/games-office.png" alt="The shop counter by the left wall, a cat, striped desks, blue chairs and a runner rug" width="420"> | <img src="docs/screenshots/games-shop.png" alt="The shop card: ways to earn today and the desk styles, chairs and lamps on sale" width="420"> |
| Bought upgrades in the office                                                                                                                         | The shop card                                                                                                                                 |

#### Bug Hunt

On with the games (Settings > Games > **Bug hunt**, or **Turn bug hunt off** in the palette).
Every real failed step becomes a small bug that crawls out of that agent's desk and wanders the
floor. At most 8 are out at once; older ones wait their turn. Click or tap a bug to squash it,
or press Tab until a bug's ring shows and press Enter. The office pays each failure once. A
card then says what failed (the first line, secrets hidden), which agent and project, with a
button to open that agent's monitor. When the same command works later, its bug turns gold:
slower, easier to hit, and worth 3 coins. Privacy mode hides what failed. With reduced motion,
bugs fade in and out in place instead of crawling. Not on wall displays, phones or the demo.

<img src="docs/screenshots/games-bug-hunt.png" alt="Two red bugs and a golden bug on the office floor, one with a yellow keyboard focus ring" width="420">

#### Arcade

An arcade cabinet stands near the lower desks, with a small score board beside it showing each
game's best. Click it (or pick **Play arcade games** in the palette) for a full-screen arcade
with three short games, each over in three minutes at most:

- **Merge Conflict**: coloured code lines fall in stacks of three. Move them, turn the colours
  and line up three or more of one colour (in a row, a column or a diagonal) to resolve them.
  It speeds up as you go, and ends when the stack reaches the top.
- **Deploy Dash**: run through a server room. Jump the bugs, duck the cables, grab the green
  checks. Your score is the distance plus 50 a check.
- **Bug Squash**: bugs come down in eight waves. Squash them before they reach the desks.
  Quick squashes in a row make a combo, up to ×5.

Play with the arrow keys (or WASD) and Space, the mouse, or touch (on-screen buttons and taps).
Esc or P pauses. **Calm speed** slows every game down; it starts on when your system asks for
less motion. Sounds use the office's sound setting. The top 10 scores of each game are kept in
this browser only. When an agent needs you (an approval or a question), the arcade pauses and a
banner names the agent, with a button that takes you to it. Not on wall displays or phones.

|                                                                                                                                               |                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/games-arcade-office.png" alt="A purple arcade cabinet and a small score board with three best scores" width="420"> | <img src="docs/screenshots/games-arcade.png" alt="The arcade: three games with their best scores and the high score card" width="420"> |
| The cabinet and its score board                                                                                                               | The arcade and its high scores                                                                                                         |

<img src="docs/screenshots/games-arcade-merge.png" alt="Merge Conflict: stacks of coloured code lines on a dark board, the next piece beside it" width="420">

#### Daily puzzle

One small developer puzzle a day, with games on. A yellow sticky note hangs on the wall next to
the whiteboard until you answer it. Click it (or pick **Solve today's puzzle** in the palette).
The kinds take turns, day by day:

- **Shell output**: what does this short shell command print?
- **Spot the bug**: what is wrong in a 5-line snippet?
- **Regex match**: which string matches the pattern?
- **Git puzzle**: which command gets you there?

There are 32 hand-written puzzles built in. The day picks one: the same day always gets the same
puzzle, and none comes back within 30 days. Nothing is fetched from the internet and no model is
asked. Pick one of the 3 or 4 answers. You get one try a day, then the card shows the right answer
and why. A right answer pays 5 coins, once a day; the office checks it. Your streak (right
answers on days in a row) and your best are kept in this browser. Not on wall displays or phones;
the demo plays along but pays nothing.

|                                                                                                                                                                |                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/games-puzzle.png" alt="A yellow sticky note with a question mark beside the whiteboard, and today's regex puzzle card" width="420"> | <img src="docs/screenshots/games-puzzle-answer.png" alt="The answered puzzle: the right choice, plus 5 coins, a 1-day streak and why" width="300"> |
| The note and today's puzzle                                                                                                                                    | Answered: the coins, the streak and why                                                                                                            |

### While you were away

Come back to the office tab after 20 minutes or more and a small card says what happened
meanwhile: who finished, who is waiting for you and since when, how many steps failed (the top
three, with secrets hidden), tasks done, pull request and check changes when GitHub is on, and
what was spent. Click a line to open that agent's monitor or conversation, the GitHub card or
today's stats. If nothing happened, there is no card. Press × or Esc to dismiss it, or open it
again from the command palette with **What happened while I was away**. Privacy mode shows
counts only. The time you last looked is kept in this browser. A pull request only shows as
merged or closed while an agent still works on its repo and branch, so one that just left the
card when its agent went home is not reported. After a very busy break the card says the counts
may be incomplete.

<p align="center"><img src="docs/screenshots/away.png" alt="The While you were away card: an agent waiting, failed steps, agents that finished, tasks done and the cost" width="720"></p>

### Command palette and shortcuts

Press **Ctrl+K** (**Cmd+K** on a Mac) for the command palette: type a few letters to find an
agent (watch its monitor or open its conversation), any office item's card, the lighting, page
theme or office colours, privacy mode, settings, replay, today's stats, the workflow board, the
office level or what happened while you were away. ↑ and ↓ choose, Enter runs, Esc closes and puts focus back where it was. Press
**?** for the list of keyboard shortcuts. Neither key does anything while you type in a text field. The palette offers only
what the page shows: privacy mode keeps conversations out, phones get agents and items only,
and the kiosk and stream overlay have no palette.

<p align="center"><img src="docs/screenshots/palette.png" alt="The command palette filtered to shop: watch an agent or open its conversation" width="720"></p>

### Privacy, kiosk and stream overlay

- **Privacy mode** (press `P` or the **Privacy** button) hides file names, commands and
  questions: bubbles say "Editing a file", the boss card says "Needs your OK", and the monitor
  zoom is hidden. Good for screen sharing.
- `http://localhost:4777/?kiosk=1`: just the office (all rooms), no sidebar, tabs or buttons, and
  the mouse pointer hides after 3 seconds. Good for a spare screen or a TV.
- `http://localhost:4777/?overlay=1`: transparent background with only the characters and
  their bubbles, for an OBS browser source.
- Lighting (Settings, **Look**): **Auto** follows the clock (morning, day, evening, night), or
  pick one. An empty office always shows at night.
- Office look (Settings, **Look**): choose the lounge rug, the three floor plants and the item on each
  desk. Rugs, plants and some desk items are unlocked by achievements (see **Stats**).
- Seasons: autumn (leaves, a scarf on the coat rack, a pumpkin) from 22 September to 30
  November, winter (pine tree, string lights, wreath, snow) from 1 December to 6 January. Pick
  one or turn them off under the gear button.
- The office grows with your work (see [The office grows](#the-office-grows)): a trophy shelf, a bigger bookshelf, a deluxe coffee machine
  and a big plant on the boss desk appear as you reach milestones. Desks get messy with open
  tasks (paper piles) and long sessions (mugs); finishing tasks clears them.
- Visitors drop by now and then: the office cat naps on the sofa, a pigeon lands on the window
  ledge and, in daylight, the window cleaner comes past. Add `?visitors` to see them all now.
  Focus mode (gear button) turns visitors, idle breaks, rain and effects off.

### Sounds

**Off by default.** The speaker button turns on soft typing, footsteps, a ding when someone
reaches the boss, a bell, an error buzz and, for surprises, a desk bell and a short cheer, each
rate-limited so a busy office stays calm. A
volume slider and an optional ambient **Lo-fi** loop appear in Settings (**Sound**) once sound
is on. Everything is
synthesized in the browser; nothing is downloaded.

### Phone view (opt-in)

Off by default. See who is waiting at the boss desk from your phone on the same Wi-Fi:

```bash
npx claude-room --lan
```

It prints a one-time link and a QR code. Phones get a read-only mobile layout with privacy mode
always on. To preview that layout on your computer, open `http://localhost:4777/?phone=1`.

### Approve from the screen (opt-in)

Off by default. Turn it on to get **Allow / Deny** buttons on the boss queue card, showing the
full command or file. The agent's speech bubble offers **Review** (jumps to the card) and
**Deny**, never Allow:

```bash
npx claude-room install --approve-from-screen      # turn on (asks first, backup made)
npx claude-room install --no-approve-from-screen   # turn off
```

It adds one extra `PermissionRequest` hook (`~/.claude-room/permission.mjs`) that waits up to
55 seconds for your click. With no click, the server down, or any error it prints nothing and
Claude asks in the terminal as usual. Nothing is ever approved automatically. See
[Approve from the screen security](#approve-from-the-screen-security) for how it is protected.

### Messages from the screen (opt-in)

Off by default. Turn it on to write to an agent from its conversation drawer:

```bash
npx claude-room install --messages-from-screen      # turn on (asks first, backup made)
npx claude-room install --no-messages-from-screen   # turn off
```

- **Agent at work:** it gets your message as soon as it finishes the current step.
- **Agent idle:** it wakes up and gets the message right away. This works for one hour after
  its last step. After that, type in its terminal.
- **One message at a time:** a message that is still waiting can be withdrawn. It is withdrawn
  on its own if you type in the agent's terminal or the session ends, and after one hour, so an
  old instruction never wakes an agent later. The drawer says which of these applies.
- **How Claude sees it:** as a note from Claude Room, not as text typed in the terminal. Its
  normal permission prompts still apply to anything it does.

It adds one extra `Stop` hook (`~/.claude-room/message.mjs`) that runs in the background after
every turn. Restart Claude Room and your Claude sessions after turning it on. See
[Messages from the screen security](#messages-from-the-screen-security).

### GitHub in the office (opt-in)

Off by default. Turn it on to see your GitHub work in the room:

```bash
npx claude-room install --github      # turn on (asks first)
npx claude-room install --no-github   # turn off
```

- **A server rack** by the right wall, its lights showing CI: **green** when every check on
  your pull requests passed, **amber** while checks are still running, **red** when one failed,
  and dim when the feature is off. Click it for your open pull requests (with their checks),
  the pull requests of the branches your agents work on, and pull requests waiting for your
  review. Every row links to the page on github.com, in a new tab.
- **A mail tray** on the boss desk with the number of unread GitHub notifications. Click it for
  the latest few titles.
- **The desk card** of an agent shows the pull request of the branch it works on, and its checks.
  Only pull requests whose branch is in that same repository count, never a fork's branch that
  happens to have the same name.

It uses the login of the [GitHub CLI](https://cli.github.com) you already have: install `gh`
and run `gh auth login` first. If `gh` is missing or not logged in, or GitHub refuses its login
(revoked or expired), the rack stays dim and its card says how to fix it. For the notification count, gh needs the `notifications` scope
(`gh auth refresh -s notifications`). Restart Claude Room after turning it on or off.
`npx claude-room doctor` shows whether it is on.

<p align="center"><img src="docs/screenshots/github.png" alt="The GitHub rack card: your pull requests with their checks and one waiting for your review" width="720"></p>

### The office starts by itself (opt-in)

`install` asks once: "Start the office by itself when Claude Code starts?". Say yes, and when a
session starts while the office is not running, the hook starts it in the background. No
terminal window and no browser tab. A private copy of the office is kept in
`~/.claude-room/app/`, so it keeps working after the npx cache is cleaned. `--yes` skips the
question and leaves autostart off; only `--autostart` turns it on without asking.

```bash
npx claude-room install --autostart          # turn on without asking
npx claude-room install --no-autostart       # turn off
npx claude-room install --start-at-login     # also start it when you log in (macOS)
npx claude-room install --no-start-at-login  # turn start at login off
npx claude-room status                       # is the office running, and how
npx claude-room stop                         # stop the background office
```

The first time each day the office starts this way, macOS shows a notification: "Claude Room
is running at http://localhost:4777". Open that address to see it. The settings panel says
"Running in the background." for an office started this way, and lists "Office starts by
itself" with the command that turns it on or off. `npx claude-room doctor` says whether it is
on, and tells you to run `npx claude-room install --autostart` when the private copy is missing
or older than the Claude Room you ran doctor with. A newer copy is fine and is left alone.

It never starts an office for a test or a throwaway office: it stays off when
`CLAUDE_ROOM_HOME` or `CLAUDE_CONFIG_DIR` points somewhere else, or when
`CLAUDE_ROOM_NO_AUTOSTART=1` is set. To turn it off for good, run
`npx claude-room install --no-autostart` (and `--no-start-at-login` if you turned that on).
`npx claude-room uninstall` removes the copy, the login item and the setting. Turning it off
or uninstalling first stops a background office that runs from the copy.

If a start fails (say another program holds the port), sessions skip starting it for five
minutes, so Claude Code never gets slower. `status` and `doctor` say so and point to
`~/.claude-room/office.log`. When you run a newer `npx claude-room` while an older background
office runs, the copy is left alone and you are told to run `npx claude-room stop` first.
Start at login keeps the `PATH` you turned it on with, so the office finds `gh` as your
terminal does.

Start at login runs the Node.js you used to turn it on. If you remove or upgrade that Node.js
(for example with nvm or Homebrew), the office cannot start at login. `status` and `doctor` say
so: run `npx claude-room install --start-at-login` again to fix it. Turning start at login off
also stops an office it started; the command tells you when it did.

## Screenshots

|                                                                                                                                                |                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/night.png" alt="The office at night" width="420">                                                                   | <img src="docs/screenshots/privacy.png" alt="Privacy mode: bubbles only say what kind of work is happening" width="420">      |
| Night lighting                                                                                                                                 | Privacy mode                                                                                                                  |
| <img src="docs/screenshots/kiosk.png" alt="Kiosk mode: only the office, no sidebar" width="420">                                               | <img src="docs/screenshots/characters.png" alt="Character editor with name, shirt color and hat" width="420">                 |
| Kiosk mode                                                                                                                                     | Character editor                                                                                                              |
| <img src="docs/screenshots/morning.png" alt="The office in morning light" width="420">                                                         | <img src="docs/screenshots/day.png" alt="The office in daylight" width="420">                                                 |
| Morning light                                                                                                                                  | Daylight                                                                                                                      |
| <img src="docs/screenshots/visitors.png" alt="Daylight in autumn with the office cat, a pigeon on the window ledge and a courier" width="420"> | <img src="docs/screenshots/achievements.png" alt="Achievements on the stats wall with progress bars and unlocks" width="420"> |
| Autumn and visitors                                                                                                                            | Achievements                                                                                                                  |

<p align="center"><img src="docs/screenshots/phone.png" alt="Phone view: agents and the boss queue first, the office below" width="260"><br>Phone view</p>

Regenerate them, and the ones in Features, with `pnpm build && pnpm screenshots` (see
[Development](#development)).

## Privacy & safety

- **Strict page policy.** The page runs only its own scripts (no inline scripts, no `eval`)
  and may only connect to this server: a content security policy enforces it.
- **Hide project names.** In privacy mode, the gear button can also hide project names: each
  project shows as a stable code name such as "Project 716", in tabs, bubbles, the log, toasts
  and notifications, because a repo folder name can name a client.
- **Local only.** The server listens on `127.0.0.1` and checks the `Host` header of every
  request (DNS rebinding guard). Hook posts (`/event`) must be JSON with no `Origin` at all, and
  settings changes and the live feed accept only the exact origin of the page this server
  served, so other websites, including pages on other localhost ports, can't talk to it. Every
  response forbids framing (`X-Frame-Options: DENY`, `frame-ancestors 'none'`) and content
  sniffing. The only exception is the opt-in `--lan` phone view.
- **No telemetry**, no accounts, no network calls besides your own browser to localhost. The
  one exception is the opt-in [GitHub in the office](#github-in-the-office-security), which
  asks `api.github.com` about your pull requests only after you turn it on.
- **The event hook can't change what Claude does.** It prints nothing, gives up after one
  second and always exits 0, so Claude Code works normally with the office closed. Only the
  two opt-in hooks below answer Claude: approve from the screen and messages from the screen.
- **Your existing hooks are kept.** Install and uninstall only add or remove Claude Room's own
  entries, and back up `settings.json` first.
- **Untrusted input is validated.** Hook events are checked against a schema and size-capped on
  the server before anything reaches the page.
- **Secrets are masked.** Secret-looking values (API keys like `sk-…`, `ghp_…`, `xox…-`,
  `AKIA…`, Bearer tokens, passwords in URLs, `API_KEY=…` style values, long hex or base64
  strings) are replaced with `***` before anything reaches the browser.
- **What is stored.** Room events (not your prompts or file contents) are kept for 30 days in
  `~/.claude-room/events.db` (or `events.jsonl` on Node without `node:sqlite`) for replay and
  stats, and `~/.claude-room/costs.json` keeps the estimated cost per project per day (31 days)
  for This week, and `~/.claude-room/levels.json` keeps the office level's counts (numbers
  only). With games on, `~/.claude-room/coins.json` keeps your coins and what you bought (numbers
  and ids only). The monitor zoom keeps only a short, capped snippet in memory and never writes
  it to disk. Delete `~/.claude-room` any time.
- **Transcripts are read, never changed.** Model, token usage and todos come from the session
  transcripts in `~/.claude/projects`.

### Phone view security

- Only with `--lan`. The link works **once** and gives that phone a session cookie; every other
  device on the network is turned away.
- Phones are read-only and always private: they cannot post events, edit settings or
  read the replay history, and the server redacts their feed too.
- Anyone who scans the QR code first gets in, so only show it to your own phone, and use it on
  networks you trust.

### Approve from the screen security

- **Off by default, never automatic.** Only an explicit click answers. A timeout (55 s), the
  server being down, a missing secret, too many waiting requests, a rate limit or any error
  means the hook prints nothing and Claude asks in the terminal as usual. Questions
  (`AskUserQuestion`) and plan approval (`ExitPlanMode`) always stay in the terminal.
- **The hook and the server prove who they are to each other.** At every start the server
  writes a fresh random secret, its port and its process id to `~/.claude-room/server.json`
  (mode 0600, folder forced to 0700).
  - The hook trusts only the `server.json` next to its own installed script. It ignores
    `CLAUDE_ROOM_HOME` and `CLAUDE_ROOM_PORT`, which a repo's `.claude/settings.json` could set
    for hooks, and takes the port only from `server.json`. If that file is missing or its server
    process is gone (a stale file after a crash), it prints nothing.
  - Before sending anything, the hook asks the server to prove it knows the secret
    (`/api/hook-hello`, a fresh challenge answered with an HMAC). Only then does it send the
    request, so whatever squats on the port never sees your command.
  - The request carries a new challenge and an HMAC over it and the sha256 of the exact body;
    the server refuses any request without a valid, unused proof, so nobody else can open or
    fake a request, and nobody in between can swap the text you will see.
  - The server signs its answer with HMAC-SHA256 over the challenge, the decision, the request
    id and the body's sha256, and the hook prints a decision only if that checks out
    (constant-time compare). Anything else listening on the port can never make it print an
    allow.
- **What you see is what you approve.** Allow is only on the queue card, which shows the full
  Bash command with every field but the description (sandbox, background and timeout flags
  too), or every field of other tools, with the line count and no height limit. Only letters,
  digits, punctuation, symbols, spaces and newlines are shown as they are; everything else
  (controls, tabs, bidi and zero-width marks, odd spaces, blank-looking symbols) appears as
  `[U+XXXX]`, also in the tool name. Runs of blank lines and long runs of spaces are shown as a
  count. Anything too long to show in full can only be denied on the screen. The bubble only
  offers Review and Deny. After a new request appears on the card, Allow and Deny wake up only
  after 0.4 s, so a request that swaps in under the cursor can't take your click.
- **Only this page can answer.** The page gets a per-launch token from `/api/bootstrap`, which
  answers only a same-origin `fetch()` (`Sec-Fetch-Site: same-origin`, `Sec-Fetch-Dest: empty`,
  so never a frame), with no CORS headers. Each decision sends the token back (constant-time
  compare) and needs the exact `Origin` of this server, a local `Host`, a JSON body and the
  same fetch metadata. No page can frame the office (`X-Frame-Options: DENY`,
  `frame-ancestors 'none'`). We chose this bootstrap over putting the token in the URL fragment:
  a fragment is kept in browser history and is visible in the process list of the command that
  opens the browser, and it would only work in the one tab the CLI opened. Browsers cannot fake
  fetch metadata, and a program that can forge headers could read `server.json` anyway (see the
  threat model).
- **Pending requests go only to that page.** The live feed with pending requests is sent only to
  websocket connections whose `Origin` is exactly this server; local tools without an `Origin`
  get the room but no requests, and pages on other localhost ports are refused. The
  `/api/approvals` list needs the same checks as a click (same-origin fetch, exact `Origin`, the
  page token).
- **One answer, one request.** Every waiting request has its own random nonce. A decision must
  name the request and its nonce, so it applies to that exact request only, and only once.
- **One request per agent at a time.** Answering one request leaves the agent's other waiting
  requests open (parallel tool calls). If you answer in the terminal instead, the finished tool
  ends only its own screen request. When the agent clearly moved on (a new prompt, a different
  tool, the session ended), its remaining requests are cancelled: nothing then waits for a click
  that can no longer matter, and Claude falls back to the terminal.
- **Rate limited, without locking you out.** The permission, bootstrap and decision routes answer
  `429` to floods (60 requests a minute, 30 page loads a minute, 30 clicks per 10 s), and at most
  32 requests wait at once. Callers that fail authentication are refused before they are
  counted, so they cannot use up your clicks.
- **Phones are read-only.** With `--lan`, phones never see pending requests and can never fetch
  the token or answer. Privacy mode and replay hide the buttons too.
- **Audit log.** Every outcome is one JSON line in `~/.claude-room/approvals.log` (or
  `$CLAUDE_ROOM_HOME`): allow, deny, timeout, cancel (with the reason), `late` (a click after the
  hook gave up, which changes nothing), and fallbacks such as `busy` or `server-down` (the hook
  logs that one itself). Each line has the time, agent, tool, a short summary with secrets
  masked, and the sha256 and length of the full input, never the input itself. The folder is
  forced to 0700, the file is 0600 and never written through a symlink, and it rotates to
  `approvals.log.1` at 5 MB. A click that cannot be logged is refused (fail closed).
  Rate-limited requests are not logged, so a flood cannot fill the disk.
- **Threat model.** Other programs running as **your user** on this machine are trusted, just
  like they are for your `~/.claude` settings: they can read `server.json` and the token.
  Machines shared by several OS users are **not supported** for this opt-in feature: another
  user can reach the local port, so leave it off there.
- While the hook waits, the terminal prompt may appear only after it gives up, so answer on the
  screen or turn the feature off if you prefer the terminal.
- `install --no-approve-from-screen` and `uninstall` remove only Claude Room's own hook objects
  (your hooks in the same entry stay) and delete `permission.mjs`. If you edited our entry by
  hand, install tells you and asks before replacing it.

### Messages from the screen security

- **Off by default, this computer only.** Phones (`--lan`) can never send. Privacy mode closes
  the drawer.
- **Same protection as approve from the screen.** The hook trusts only the `server.json` next
  to its own script and ignores `CLAUDE_ROOM_HOME` and `CLAUDE_ROOM_PORT`. The server proves
  it knows the per-launch secret before the hook asks for anything. Every poll carries a fresh
  challenge and an HMAC over the exact body.
- **Signed for one session.** The server signs each message with HMAC-SHA256 over that poll's
  challenge, the message id, the session id and the sha256 of the text. The hook wakes Claude
  only if the signature checks out, so nothing else on the port can put words in an agent's
  mouth.
- **Only this page can send.** Sending needs the page token, a same-origin `fetch()`, the exact
  `Origin` and a JSON body, as Allow / Deny clicks do. Messages are limited to 2,000
  characters with no control characters. Only an agent the room knows can get one.
- **No hidden text.** Messages with control characters or invisible ones (bidi overrides,
  zero-width spaces, line separators, tag characters) are refused, so a pasted text can't carry
  words you never saw. Zero-width joiners stay, for emoji and scripts that need them.
- **Rate limited.** 20 messages a minute. One message waits per agent at a time, for at most one
  hour; typing in the terminal or the session ending withdraws it.
- **The hook stops listening** when you type in the terminal or the session ends. It also
  stops after one hour, when the server goes away, or on any error, and then exits quietly.
- **Logged.** Each sent, delivered and withdrawn message is one JSON line in
  `~/.claude-room/messages.log` (0600, folder 0700, never through a symlink). A line holds the
  time, session, id, the length and the first 300 characters with secrets masked. A message
  whose `sent` line cannot be written is not sent (fail closed). If a later `delivered` or
  `cancelled` line cannot be written, the message still goes and the server prints a warning
  once.
- **Threat model:** the same as approve from the screen. Programs running as your user are
  trusted. Machines shared by several OS users are not supported.

### GitHub in the office security

- **Off by default.** Only `npx claude-room install --github` turns it on (after asking), and
  `--no-github` turns it off. The choice is saved in `~/.claude-room/github.json` (or
  `$CLAUDE_ROOM_HOME`); the page and the network can't change it.
- **What is fetched, from where.** Only from `https://api.github.com`, with GET requests:
  your login (`/user`), the open pull requests of the repositories your agents work in (up to
  50 per repository, at most 8 repositories), the checks and commit statuses of the pull
  requests shown (at most 20), and your unread notifications (up to 50; the card shows five
  titles). Nothing is ever sent to GitHub but these requests.
- **Which repositories.** Only the ones your agents work in: Claude Room runs
  `git -C <folder> remote get-url origin` and asks git for the current branch, for
  each agent's folder (no shell, fixed arguments). Only `github.com` remotes are used, and the
  owner and repository names are checked against a strict pattern before they go into a
  request. Other hosts are ignored.
- **How often.** Every 3 minutes, and only while an office page is open on this computer.
  Errors wait longer each time (up to 30 minutes), a rate limit waits until GitHub says so,
  and a missing or logged-out `gh` is checked again every 10 minutes.
- **Your token.** Claude Room asks `gh auth token` for it and keeps it in memory only. It is
  never written to disk, logged, sent to the page or put in a URL (it goes in the
  `Authorization` header to `api.github.com` only).
- **This computer only.** The live feed sends it only to the office page on this computer:
  phones (`--lan`) and local tools without an `Origin` get the "off" view. `/api/github`
  refuses phones and other websites (programs running as your user are trusted, as for
  approve from the screen). Privacy mode hides titles, repositories and links (the rack lights and the unread
  count stay).
- **Untrusted text.** Titles and branch names come from GitHub, so they are checked, cut to
  200 characters and shown as plain text. Links open in a new tab with
  `rel="noopener noreferrer"` and must start with `https://github.com/`.
- **Turn it off** with `npx claude-room install --no-github`, then restart Claude Room.

## Uninstall

```bash
npx claude-room uninstall          # removes Claude Room's hooks (backup made first) and autostart
npx claude-room uninstall --project  # if you installed with --project
rm -rf ~/.claude-room              # optional: event history, settings, hook script
```

Already-running Claude Code sessions keep the old hooks until they restart. The hook fails
silently if the office is gone, so nothing breaks in the meantime.

## FAQ and troubleshooting

**Start with the doctor.** It checks your Node version, your settings files, the hook script,
the hooks, the port (and whether the hooks send to the same one), each opt-in (approve,
messages, GitHub) and whether the office answers. Every problem line ends with `→` and the
exact command or step that fixes it:

```bash
npx claude-room doctor
```

**The page says offline.** Leave it open: it reconnects by itself (within 5 seconds of the
office coming back, at once when you switch back to the tab) and shows the room again without
a reload. The hooks never wait for the office: with it stopped they exit at once, silently.

Something specific not working? See [Troubleshooting](#troubleshooting) below.

**Does it slow Claude down?** No. The hook sends one small local request with a one-second
limit and never waits for the page.

**Does it work with several projects at once?** Yes. Hooks are global by default, every project
gets its own room, and **All** shows everyone.

**Are the costs exact?** No. They are estimates from token counts at public list prices.

**Can I use it while screen sharing?** Press `P` for privacy mode first.

**The page says it could not start.** The office needs WebGL or WebGPU. Turn on hardware
acceleration in your browser.

**Where are my settings kept?** In `~/.claude-room` (or `$CLAUDE_ROOM_HOME`). Claude Code's own
folder is `~/.claude` (or `$CLAUDE_CONFIG_DIR`).

## Troubleshooting

Each case below is a real way things go wrong, with the exact fix. When in doubt, run
`npx claude-room doctor` first: it spots most of them.

### Hooks not firing

Claude Code works, but nothing reaches the office (the activity log stays empty).

- **Sessions started before the install.** Claude Code reads hooks when a session starts.
  Quit the running sessions and start them again.
- **No hooks, or the hook script is gone.** The doctor says `Hooks installed (none)` or
  `Hook emitter missing`. Fix: `npx claude-room install`.
- **A settings file is broken.** The doctor says `… is not valid JSON`. Fix the JSON in that
  file (or restore the backup next to it), then run `npx claude-room install` again.
- **Another Claude folder.** If you run Claude Code with `CLAUDE_CONFIG_DIR` set, run the
  install with the same `CLAUDE_CONFIG_DIR`, so the hooks land in the settings Claude reads.
- **Every event shows twice.** The doctor says `Hooks installed twice (settings and plugin)`.
  Fix: `npx claude-room uninstall` (the plugin keeps working).

### Port busy

`npx claude-room` stops with `Port 4777 is busy`, or the doctor says
`Port 4777 is used by another program, not Claude Room`. Start on a free port and tell the
hooks about it, in the shell where you run Claude Code too:

```bash
export CLAUDE_ROOM_PORT=4778        # put this in your shell profile
npx claude-room --port 4778
```

If it says `Claude Room is already running`, the office is open already: use that tab, or stop
the other one (Ctrl+C in its terminal) first.

### Nobody walks in

The office runs, the hooks are installed, but the room stays empty.

- **The hooks send to another port.** The doctor says
  `The hooks send events to port 4777, but the office is on port 4778`. Use one port: set
  `CLAUDE_ROOM_PORT` to the office's port where you run Claude Code, or start the office on the
  hooks' port with `npx claude-room --port 4777`.
- **A room tab is picked.** The tabs over the office show one project at a time. Click
  **All**.
- **The page is offline.** The status next to the title says so. Leave it open: it reconnects
  by itself once the office is back.
- **The session is older than the office.** Agents walk in at their next step. Send the session
  a new prompt, or restart it.
- **The office was not running when the session started.** Without autostart, events sent while
  the office is closed are dropped. Turn it on with `npx claude-room install --autostart`, so
  the next session starts the office by itself. `npx claude-room status` shows whether it runs.
  Already on? Run `npx claude-room doctor`: the private copy of the office may be missing.

### Messages not listening

The message box says `Not listening right now`, or there is no message box at all.

- **No message box.** Messages from the screen are off. Fix:
  `npx claude-room install --messages-from-screen`, then restart the office and your Claude Code
  sessions.
- **Turned on, but nothing is delivered.** The office and the sessions must be started after
  turning it on. The doctor says `server.json is missing, so the opt-in hooks stay silent` when
  the office is older: stop it (Ctrl+C) and run `npx claude-room` again, then restart the
  sessions.
- **The agent was idle for over an hour.** An idle agent listens for one hour after its last
  step. A message still waits for its next step: type in its terminal to wake it.
- **The hook was edited by hand.** The doctor says
  `Messages from the screen: the hook was changed by hand`. Fix:
  `npx claude-room install --messages-from-screen`.

### gh not logged in

The GitHub rack stays dim and its card says what is wrong:

- `The GitHub CLI (gh) is not installed.` Install it from [cli.github.com](https://cli.github.com),
  then run `gh auth login`.
- `The GitHub CLI is not logged in. Run: gh auth login`. Run `gh auth login`. If GitHub refuses
  the login later (revoked or expired), run `gh auth login` again.
- **No unread count on the mail tray.** gh needs the notifications scope:
  `gh auth refresh -s notifications`.
- **The rack says GitHub in the office is off.** Run `npx claude-room install --github`, then
  restart the office.

### Phone view not loading

- **The link worked once, then not again.** The link works for one phone, once. Every other
  device sees `scan the QR code shown in the terminal`. Stop the office and start it again with
  `npx claude-room --lan` for a new link.
- **It worked yesterday.** A phone stays in for 12 hours. Start again with
  `npx claude-room --lan` for a new link.
- **The phone cannot reach the address.** The phone and the computer must be on the same Wi-Fi
  (guest networks often keep devices apart). If the terminal says
  `Connect to a network and restart with --lan`, the computer had no network address at start.
- **`Stop it first to start again with the phone view`.** An office without `--lan` is
  already running: stop it (Ctrl+C), then run `npx claude-room --lan`.

## Development

```bash
pnpm install
pnpm build && pnpm start      # or: pnpm dev:web for the UI with hot reload
pnpm lint && pnpm typecheck && pnpm test
pnpm coverage                 # unit tests with coverage (80% minimum)
pnpm e2e                      # Playwright, on port 4799 with throwaway home folders
pnpm screenshots              # refresh docs/screenshots (needs pnpm build first)
pnpm demo-gif                 # re-record docs/demo.gif (needs pnpm build first and ffmpeg)
```

- `src/shared`: pure logic (hook payload to room event, labels, the reducer with the boss
  queue, privacy, pricing, redaction).
- `src/server`: the local HTTP + WebSocket server, event store and transcript reader.
- `src/cli`: the `claude-room` command, the hook emitter and the safe settings merge.
- `web/src`: the PixiJS office, sidebar, monitor zoom, replay and stats.

Long-run check (not run in CI): `pnpm build && node scripts/soak.mjs` runs a throwaway office
on port 4807 for 20 minutes, feeds it a steady stream of made-up sessions, tools and helpers,
and prints the server's memory and the page's JS heap, DOM nodes, listeners and stage size
every minute, then whether each one levelled off. Options: --minutes, --port, --dir and
--sample-ms.

`pnpm screenshots` starts its own server on port 4801 with temporary `CLAUDE_ROOM_HOME` and
`CLAUDE_CONFIG_DIR` folders and drives the `?demo` office, so it never touches your real
settings or a running office. Then `scripts/shots` starts a second office in the test process
with made-up agents, a made-up transcript and a fake GitHub (no `gh`, no network) for the
feature screenshots, and `scripts/png-optimize.mjs` shrinks every PNG without changing a pixel.
Set `SHOTS_PORT` to use another spare port; `pnpm demo-gif` uses it too.

## Credits

- Pixel-art office (four times of day), customisation items, winter decorations, characters,
  hats and courier: original artwork designed for Claude Room (`web/public/assets`).
- Sounds and the lo-fi loop: synthesized in the browser with the Web Audio API
  (`web/src/audio`). No recorded samples, so there is nothing third-party to credit.
- Fonts: [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) and
  [JetBrains Mono](https://www.jetbrains.com/lp/mono/), both under the SIL Open Font License
  1.1. See `web/public/assets/fonts/LICENSE-fonts.txt`.
- Built on [PixiJS](https://pixijs.com), [ws](https://github.com/websockets/ws) and
  [zod](https://zod.dev).

## License

MIT, see [LICENSE](LICENSE). Fonts are under the SIL Open Font License
([web/public/assets/fonts/LICENSE-fonts.txt](web/public/assets/fonts/LICENSE-fonts.txt)).

Claude Room is an unofficial community project and is not affiliated with Anthropic.
