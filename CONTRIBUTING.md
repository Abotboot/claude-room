# Contributing to Claude Room

Thanks for wanting to help the little office grow. This guide covers setup, how we work
(test first), the checks every change must pass, and two common recipes: adding an
animation and adding a celebration matcher.

By taking part you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md). Found a
security problem? Please do not open an issue; see [SECURITY.md](SECURITY.md).

## Setup

You need Node.js 18.18 or newer (CI uses 22) and pnpm (the version is pinned in
`package.json` under `packageManager`; `corepack enable` picks it up).

```bash
pnpm install --frozen-lockfile
pnpm build && pnpm start      # real server on http://localhost:4777
pnpm dev:web                  # UI with hot reload; open /?demo for fake agents
```

Working on the hook installer? Point it at a throwaway home so your real
`~/.claude/settings.json` and `~/.claude-room` stay untouched:

```bash
CLAUDE_CONFIG_DIR="$(mktemp -d)" CLAUDE_ROOM_HOME="$(mktemp -d)" node dist/cli.js --port 4800
```

## Project layout

| Path                | What lives there                                                             |
| ------------------- | ---------------------------------------------------------------------------- |
| `src/shared`        | Pure logic: hook payload to `RoomEvent`, labels, the immutable room reducer  |
| `src/server`        | HTTP + WebSocket server on `127.0.0.1`, Host/Origin checks, zod validation   |
| `src/cli`           | `claude-room` commands, the hook emitter, settings merge                     |
| `web/src/scene`     | PixiJS office: layout, pathfinding, characters, bubbles, effects             |
| `web/src/ui`        | Sidebar and controls                                                         |
| `web/public/assets` | Office backgrounds and sprite sheets                                         |
| `tests`             | Vitest unit and integration tests                                            |
| `e2e`               | Playwright tests (isolated homes, port 4799)                                 |
| `tools`             | Repo tooling, e.g. the hygiene scan that keeps personal data out of the tree |

## How we work: test first

Every rule or piece of logic starts with a failing test.

1. Write the test in `tests/<area>.test.ts` and run `pnpm test:watch`. It should fail.
2. Write the smallest code that makes it pass.
3. Clean up while the tests stay green.

Keep logic pure and put it in `src/shared` or a small pure module under `web/src`, so it can
be tested without a browser. PixiJS classes should only draw what the pure code decides.

House rules:

- **Immutable updates only.** Return new objects; never mutate state in place.
- **Small files.** Around 200 to 400 lines; split anything that grows bigger.
- **No `console.log`** in product code.
- **DOM text via `textContent`**, never `innerHTML` with event data.
- **Event data is untrusted.** Validate with zod at the server boundary and cap sizes.
- **Calm by default.** New on-screen layers need a toggle if they are busy; sound stays off
  until the user turns it on.
- **Privacy first.** Nothing leaves the machine. Secret-looking values go through
  `src/shared/redact.ts` before they reach the browser.

## Checks

Run these before you open a pull request. CI runs the same on Linux, macOS and Windows.

```bash
pnpm lint
pnpm typecheck
pnpm test          # includes the repo hygiene scan
pnpm coverage      # must stay at 80% or above
pnpm build
pnpm e2e           # Playwright; run `pnpm exec playwright install chromium` once first
```

`pnpm format` applies Prettier. The hygiene scan (`tests/hygiene.test.ts`) fails if a tracked
file contains a real home directory (use `/home/dev/...` in fixtures), a personal email
address (use `you@example.com`) or something that looks like a real token.

## Recipe: add an animation

Characters are drawn from sprite sheets in `web/public/assets/sprites`. Every sheet uses the
same grid: 32x48 px frames (juniors are 32x40), one row per animation, up to 6 columns.
`agent-neutral.png` is the body, `agent-mask.png` marks the shirt pixels that get tinted per
project, and the hat sheets (`hat-crown.png`, `hat-cap.png`, `hat-headband.png`) share the
agent grid.

1. **Draw the row.** Add a new row at the bottom of `agent-neutral.png`, `agent-mask.png`,
   `junior.png` and each hat sheet, so all sheets keep the same row order. Keep it pixel
   crisp: no anti-aliasing, palette colors from `web/src/scene/palette.ts`.
2. **Register it.** Add an entry to `ANIMS` in `web/src/scene/sprites.ts`, e.g.
   `stretch: { row: 19, frames: 6, fps: 6 }`. Rows are sliced automatically.
3. **Decide when it plays (test first).** Where an agent stands and its pose come from the
   pure `wantFor` in `web/src/scene/targets.ts`; add a case there with a test in
   `tests/scene.test.ts`. Then map the pose to your animation in `STILL_ANIM` in `web/src/scene/Character.ts`.
4. **Try it.** `pnpm dev:web` and open `/?demo`; add a demo event in `web/src/net/demo.ts`
   if nothing triggers it yet.

Have an idea but not the pixels? Open an **Animation idea** issue.

## Recipe: add a celebration matcher

Celebrations (confetti on passing tests, a bell on commit, a rocket on push, a build badge)
come from one table: `COMMAND_RULES` in `src/shared/celebrations.ts`. Each rule has a `kind`,
a list of `patterns` tested against each simple command (a shell line is split on `&&`, `||`,
`;`, `|` and newlines, with env assignments and `time` stripped), an optional `unless`, and
the effect to show when the command ends (`onEnd`) or fails (`onFail`).

1. **Test first.** Add cases to the `commandKind` table in `tests/celebrations.test.ts`,
   including commands that must _not_ match:

   ```ts
   ['deno test', 'tests'],
   ['deno testing-notes.md', null],
   ```

2. **Add the pattern** to the right rule, anchored with `^` and ending on `\b` or `(?=$|\s)`:

   ```ts
   /^(?:go|cargo|deno)\s+test\b/,
   ```

3. Need a brand-new effect? Add it to `EFFECT_KINDS`, give it an `onEnd`/`onFail` rule, and
   draw it in `web/src/scene/fx.ts` (pure, tested) and `web/src/scene/Celebrations.ts`.
   Effects must respect the **Effects** toggle.

Commands are capped at `MAX_COMMAND_SCAN` characters before matching, so keep patterns
simple (no nested quantifiers) to stay fast on huge inputs.

## Commits and pull requests

- Branch from `main`: `feat/<short-name>` or `fix/<short-name>`.
- Commit messages follow `<type>: <description>` with types `feat`, `fix`, `refactor`,
  `docs`, `test`, `chore`, `perf`, `ci`, plus a short body explaining why.
- Fill in the pull request template. Screenshots or a short GIF help a lot for anything
  visual.
- Keep pull requests focused; one feature or fix each.

## Releases

Maintainers only. Publishing to npm happens in `.github/workflows/release.yml`, and only
when a maintainer pushes a version tag:

```bash
# 1. bump "version" in package.json on main and merge it
# 2. tag that exact commit and push the tag
git tag v0.1.0 && git push origin v0.1.0
```

The workflow checks that the tag matches `package.json`, runs every check, then publishes
with npm provenance using the `NPM_TOKEN` repository secret. Nothing else triggers it.
Before the first release, remove `"private": true` from `package.json`.
