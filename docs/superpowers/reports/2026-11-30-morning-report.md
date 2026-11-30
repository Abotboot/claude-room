# Morning report, 2026-11-30

Branch tested: `origin/chore/extras` at `e28b6cd` (built with `pnpm build`). Code was not changed.

How: a throwaway office on port 4807 (its own `CLAUDE_ROOM_HOME` and `CLAUDE_CONFIG_DIR`), first with
`?demo`, then with real hook events posted to `/event`: a worker with a todo list and a costly
transcript ($10 est.), an agent failing `pnpm test` 4 times, a session with 5 helpers, an agent
asking for permission, a finished session, a `gh pr merge`, and two agents that fixed tests and
took a break. I drove it with Playwright for about 15 minutes and looked at every screenshot.
The office was stopped and its folder deleted afterwards.

No page errors and no console errors in any pass (only WebGL driver performance warnings).

Screenshots are in [2026-11-30-morning-report/](2026-11-30-morning-report/).

## What works well

- **Worlds.** All three drawn worlds look distinct and finished, and people, bubbles, desks and
  the boss queue sit in the same places as in Classic. `?world=` works with `?demo`.
  ([space station](2026-11-30-morning-report/04-world-space-station.png),
  [cozy cabin](2026-11-30-morning-report/04-world-cozy-cabin.png),
  [cyberpunk loft](2026-11-30-morning-report/04-world-cyberpunk-loft.png))
- **While you were away.** Short, useful, and every line is a link. The secret in the failing
  command shows as `API_KEY=***`. In privacy mode it keeps counts only and drops the cost.
- **Stuck detector.** The red **!** over the agent is easy to spot, the palette answers
  "Why is billing stuck?", and the monitor says why in one line. In privacy mode the reason
  becomes "The same step failed 4 times in 1 minute".
  ([monitor](2026-11-30-morning-report/12-stuck-monitor.png))
- **Workflow board.** The flip chart (2/5 and a green-amber bar) reads at a glance, and the card
  shows done, running and failed, run time and the first line of each answer.
  ([card](2026-11-30-morning-report/13-workflow-card.png))
- **Insights (This week).** Clear tiles, a per-day bar chart, the busiest hour, cost by project
  and the most failing commands, with a friendly first-week note.
  ([this week](2026-11-30-morning-report/15-this-week.png))
- **Cost guard.** Setting $5 while at $10 at once gave a calm toast, a red cost chip, $10.00 on
  the coffee machine and dim lights. Setting it from `?demo` does not touch the real config.
  ([over budget](2026-11-30-morning-report/22-over-budget.png))
- **Levels.** The **Lv** badge and card explain the points well. Garage dust sheets and boxes
  show, and agents still get a desk. ([level card](2026-11-30-morning-report/14-level-card.png))
- **Surprises.** `gh pr merge` set off the cheer, balloons and bunting, plus achievement toasts.
  ([merge](2026-11-30-morning-report/23-merge-surprise.png))
- **Coffee talk.** Two agents on the sofa said real things: "Tests are green again. Phew" and
  "Just finished a task". ([coffee talk](2026-11-30-morning-report/50-coffee-talk.png))
- **Games add-on.** Before the switch, no game code loads. After it, only the `games-*.js` chunk
  is fetched. Coins match real work (9 = 1 session + 2 tasks). Turning games off removes every
  bug at once. ([shop](2026-11-30-morning-report/31-shop.png))
- **Bug hunt.** Four real failures crawl out as bugs. A keyboard squash pays one coin, and the
  card shows the redacted command with a button to the monitor. A failure that later passed
  turned into a golden bug. ([bug card](2026-11-30-morning-report/40-bug-card.png))
- **Arcade.** All three games start and play with the keyboard. Esc pauses, and Quit to games
  works. A new question while you play pauses the game, and **Go to api** opens that agent's
  monitor. ([arcade](2026-11-30-morning-report/41-arcade.png),
  [paused on a question](2026-11-30-morning-report/46-arcade-pause-on-ask.png))
- **Puzzle.** The sticky note, the card, one try a day and the "Why" line all work.
  ([answered](2026-11-30-morning-report/33-puzzle-answered.png))
- **Other modes.** Kiosk and the stream overlay show no bugs and no palette. At 390 px wide the
  page does not scroll sideways. With reduced motion the page still loads cleanly.

## What feels rough or confusing

1. **Two cards at once on a first visit.** The welcome tour and the away card open together, and
   the away card covers half of the tour.
   ([screenshot](2026-11-30-morning-report/10-live-first.png))
2. **The boss desk sign is hidden.** "Over today's budget" sits right where the agent waiting at
   the boss desk stands, so it reads "Over t… budget".
   ([screenshot](2026-11-30-morning-report/22-over-budget.png))
3. **The stuck monitor shows only the command.** The error text we sent ("exit 1: 3 tests
   failed") is not shown anywhere on the monitor, so you still have to open the terminal to see
   why it failed. ([screenshot](2026-11-30-morning-report/12-stuck-monitor.png))
4. **Palette search is too loose.** `stuck` also lists Open settings, Turn coffee talk off,
   Everything unlocked and the GitHub rack. `start` lists 13 unrelated entries. Helpers show as
   three identical "Conversation with reviewer" lines.
5. **`morning` finds nothing on most days.** The README says to type `morning` to read the paper,
   but with no paper yet there is no entry and no hint why.
6. **Shop counters are unclear.** "A task finished: 2 coins … 4 of 30 today" counts coins, but it
   reads like 4 of 30 tasks (only 2 tasks were done).
7. **Puzzle streak after a miss.** "Streak: 0 days in a row · Best 0" feels a bit harsh. "No
   streak yet" would read better.
8. **Spend on wall displays.** Kiosk shows $10.00 on the coffee machine and "Over today's budget"
   on the desk. That may be more than a shared screen should show.
   ([kiosk](2026-11-30-morning-report/60-kiosk.png))
9. **Demo palette offers things the demo cannot use.** "Turn everything unlocked on" (the demo
   already shows everything) and "Turn on games" (the demo has no coins).
10. **Settings panel edges.** The panel's bottom tucks under the toolbar, and the Holiday
    decorations select is cut off at "Hallow".
    ([settings](2026-11-30-morning-report/03-settings-top.png))
11. **Drawn worlds keep a blank whiteboard.** In the demo, Classic drew the diagram and the todo
    board on the whiteboard, but the three drawn worlds showed an empty dark board. I did not
    check whether this is on purpose.

## Bugs found

### 1. A second question while the arcade banner is up does not pause the game

Steps:

1. Turn on games. Have agent `docs` waiting for permission (`PermissionRequest`).
2. Open the arcade (palette, **Play arcade games**). The banner already says "docs needs you",
   but games are not paused.
3. Play **Deploy Dash**.
4. Have a second agent `api` send a `PermissionRequest`.

Expected: the game pauses and the banner names `api` (as it does when nobody was waiting first).
Actual: the game keeps running and ends in "Game over" while you are away, and the banner still
names only `docs`.
([screenshot](2026-11-30-morning-report/44-arcade-needs-you.png); compare
[the case that works](2026-11-30-morning-report/46-arcade-pause-on-ask.png))

### 2. `status` reports the wrong office for a separate home

Steps:

1. Start an office with `CLAUDE_ROOM_HOME=<dir>/room CLAUDE_CONFIG_DIR=<dir>/claude node dist/cli.js start --no-open --yes --port 4807`.
2. With the same two variables, run `node dist/cli.js status` (no `--port`).

Expected: it describes the office for that home on 4807.
Actual: "Claude Room is running, started from a terminal. Port: 4777". That is a different
office (no "Since" line). With `--port 4807` it is right. The command only read the port and
sent no events.

### 3. The welcome tour and the away card overlap

Steps: in a browser where the welcome tour was never finished but `claude-room.last-seen` is
older than 20 minutes, open the office while something has happened. Both cards open together,
and the away card covers the tour's text.
([screenshot](2026-11-30-morning-report/10-live-first.png)) Showing the away card after the tour
closes would fix it.

## Next ideas, ranked by benefit to developers vs effort

1. **Show why a step failed on the stuck monitor** (small).
   Add the first line of the redacted error under "Looks stuck…", so you know what to tell the agent without opening its terminal.
2. **One "needs you" queue for the arcade and away card** (small).
   Pause on every new question, name the newest agent and show "+2 more". This also fixes bug 1.
3. **Stricter palette ranking** (small).
   Rank whole-word and prefix matches first, drop weak fuzzy matches, and label helpers "reviewer 2 · infra".
4. **A "nudge" line to copy for stuck agents** (small).
   One click copies a fixed sentence built from the stuck reason ("npm test failed 4 times; stop and read the first error") to paste into Claude Code.
5. **Cost drill-down from the cost chip** (medium).
   Show today by session and model, with cache-read share, so a $10 day can be traced in two clicks.
6. **Per-project budgets** (medium).
   Let the cost guard hold a budget per project next to the daily one, with the same calm 80% and 100% steps.
7. **Wait time as a first-class number** (medium).
   Show "agents waited 42 min for you today" in stats, This week and the morning paper, with the longest wait. It shows exactly where the developer slows things down.
8. **Workflow board helper timeline** (medium).
   Show a bar per helper with its run time and the slowest one, and let a click open that helper's conversation.
9. **This week as a standup note** (small).
   Add a "Copy as text" button that copies the week (hours, tasks, top failures, cost) as plain Markdown for a standup or PR.
10. **`status` and doctor follow `CLAUDE_ROOM_HOME`** (small).
    Read the port the office recorded for that home (this fixes bug 2), and show "how it started" in the settings panel for every start mode.
