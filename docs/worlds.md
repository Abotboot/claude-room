# Office worlds

A **world** is a whole look for the office: the walls, floor, furniture, the view out of the
window, the lighting at each time of day and how the people dress. Pick one in
**Settings → Look → Office world**, or from the command palette (`Ctrl/Cmd+K`, "office world").

| World              | What it looks like                                                                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Classic**        | The painted office. Always the default, and the only world with seasons, holidays, posters and upgrades.                                                                                  |
| **Space station**  | Riveted steel panels, a grid floor, hovering console desks, glowing alien plants and a status panel of blinking lights. A planet turns in the big window. Everyone wears a helmet.        |
| **Cozy cabin**     | Log walls, a plank floor and a rug, a crackling fireplace, warm lamps and string lights. The sun comes up over the pines in the morning and snow falls at night. Plaid, beanies, scarves. |
| **Cyberpunk loft** | Dark brick with neon signs, cables, holo screens and steam from the radiator. Rain on a wet neon skyline. Neon-trimmed jackets and visors.                                                |

Every world keeps every desk, monitor, door, board and item exactly where Classic has them, so
people sit at the right desks, and bubbles, item cards, approvals, the GitHub rack, privacy
mode, kiosk, the stream overlay, demo, replay and the phone view all work the same. Page themes
and office colours sit on top of any world.

To try a world without saving it, add `?world=<id>` to the address, for example
`http://localhost:4777/?world=cozy-cabin`. It works with `?demo` too:
`?demo&world=cyberpunk-loft` shows a made-up office in that world.

## How a world is made

Classic is painted by hand. Every other world is a **recipe**: one small TypeScript data file
that says which colours and patterns to use, and code draws it as crisp 2x pixel art. There are
no picture files to make.

- Recipes live in `web/src/worlds/recipes/`, one file per world.
- The list of worlds is in `web/src/worlds/index.ts` (one import and one entry per world).
- Recipes are bundled at build time. Nothing is fetched or run from outside the app.
- `checkRecipe()` (`web/src/worlds/validate.ts`) checks a recipe and never throws: a mistake
  becomes a plain note and that value falls back to its default, so a half-written world still
  draws.
- The same world and time of day always draw the same pixels.

### An example recipe

```ts
import type { WorldRecipe } from '../recipe';

/** A beach hut: sandy planks, a sea view and a striped rug. */
export const beachHut: WorldRecipe = {
  id: 'beach-hut', // lowercase letters, digits and dashes: used in ?world= and saved settings
  name: 'Beach hut', // shown in the picker
  palette: { sand: '#e8d4a8', sea: '#3fa8c8', coral: '#f07a5a' }, // names the parts can use
  wall: { pattern: 'planks', base: '#f3ead8', accent: '#d8c8a8', trim: '#8a6a48' },
  floor: { pattern: 'wood', base: 'sand', accent: '#d0b888' },
  window: {
    outside: 'city',
    frame: '#ffffff',
    sky: { day: ['#7fc8f0', '#d8f0ff'], night: ['#0a1430', '#24305a'] },
  },
  desks: { top: '#f0e0c0', front: '#c8a878' },
  plants: { pot: 'coral', leaf: '#4f9a4a' },
  rug: { pattern: 'stripes', base: 'sea', accent: '#ffffff' },
  extras: ['blinking-lights'],
  lighting: { evening: { ambient: '#ff9a60', ambientStrength: 0.3, lampGlow: 0.6 } },
  people: { pattern: 'stripes', hairStyles: ['long', 'bun', 'short'] },
};
```

Every part is optional. Anything left out uses the default in `web/src/worlds/defaults.ts`.
Colours are `"#rrggbb"` or a name from the recipe's `palette`.

### Recipe fields

| Part       | Settings                                                                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`       | Short and stable: lowercase letters, digits and dashes. Goes in `?world=` and in saved settings.                                                                                                                                                                                                  |
| `name`     | Shown in the picker and the command palette.                                                                                                                                                                                                                                                      |
| `palette`  | Named colours, e.g. `{ hull: '#5a6478' }`, that any colour below can use by name.                                                                                                                                                                                                                 |
| `wall`     | `pattern` (`panels` with rivets, `planks`, `logs`, `brick`, `neon-grid`, `plain`), `base`, `accent`, `trim` (the skirting board)                                                                                                                                                                  |
| `floor`    | `pattern` (`tiles`, `wood`, `carpet`, `grid`, `metal`), `base`, `accent`                                                                                                                                                                                                                          |
| `window`   | `outside` (see below), `frame`, `sky` per time of day as `[top, bottom]`, `light` (`sun`, or `neon`: pink and cyan bands from the signs outside), `beam` (the sunbeam's colour)                                                                                                                   |
| `desks`    | `top`, `front`, `style` (`legs`, or `hover` for floating consoles), `glow` (a hovering desk's light), `rim` (a thin light along the desk edge that stays lit after dark), `props` (one per desk in turn: `mug`, `candle`, `pinecone`, `book`, `can`, `figurine`, `coil`, `ration`, `pod`, `tool`) |
| `chairs`   | `seat`, `frame`                                                                                                                                                                                                                                                                                   |
| `monitors` | `frame` (the screens themselves are drawn live)                                                                                                                                                                                                                                                   |
| `plants`   | `pot`, `leaf`, `kind` (`leafy`, or `alien`: curling stems with bulbs that glow after dark), `glow` (the bulbs)                                                                                                                                                                                    |
| `lamps`    | `pole`, `shade`, `glow`                                                                                                                                                                                                                                                                           |
| `shelves`  | `wood`, `books` (a list of colours)                                                                                                                                                                                                                                                               |
| `board`    | `frame`, `surface`, `lines`, `text`: the board and its column lines and titles (the notes are drawn live)                                                                                                                                                                                         |
| `rug`      | `pattern` (`plain`, `stripes`, `diamonds`), `base`, `accent`                                                                                                                                                                                                                                      |
| `door`     | `wood`, `handle`                                                                                                                                                                                                                                                                                  |
| `clock`    | `face`, `rim`                                                                                                                                                                                                                                                                                     |
| `machines` | `body`, `light`: the coffee machine, server rack, terminal, radiator, status panel and holo screens; `rack` (`metal`, or `wood` for a wooden cabinet)                                                                                                                                             |
| `sofa`     | `base`, `cushion`                                                                                                                                                                                                                                                                                 |
| `signs`    | `main`, `second`: the neon tube colours (with the `neon-signs` extra)                                                                                                                                                                                                                             |
| `extras`   | Any of the extras below                                                                                                                                                                                                                                                                           |
| `lighting` | Per `morning`, `day`, `evening`, `night`: `ambient` colour, `ambientStrength`, `lampGlow`, `windowLight` (each 0 to 1). Leave a time out to keep the default for it.                                                                                                                              |
| `people`   | `shirts` (one per project), and to draw the world's own people: `skins`, `hairColours`, `hairStyles`, `bottoms`, `pattern`, `gear`, `accents`, `helperTop`                                                                                                                                        |

**Window views** (`window.outside`), each changing with the time of day:

- `city`: a skyline; windows light up after dark.
- `stars-planet`: stars and a ringed planet. The sun rises on its edge in the morning, it is
  fully lit by day, red at dusk and a dark crescent with city lights at night.
- `forest-snow`: snowy pines. Sunrise in the morning, clouds by day, sunset in the evening,
  the moon and falling snow at night.
- `rain-neon`: a neon skyline in the rain, with neon smeared in the puddles on the street.

**Extras** (drawn and animated by code):

- `blinking-lights`: a string of lights along the top of the wall.
- `steam`: a radiator under the window, steaming.
- `floating-screens`: two holo screens beside the clock, glowing in the `machines.light` colour.
- `fireplace-glow`: a fireplace with a flickering fire on the free wall beside the board.
- `status-lights`: a status panel of blinking lights on that same free wall.
- `neon-signs`: a big neon sign on that same free wall, and a thin one beside the bookshelf.
- `cables`: cables sagging along the top of the wall to the server rack.
- `hazard-trim`: yellow and black warning stripes along the skirting board and round the door,
  and small coloured status lights on the wall.

The fireplace, the status panel and the big neon sign share one spot on the wall: pick one.

**People** (`people`): each agent picks a skin tone, hair colour, hair style, trousers and
accent from these lists by its own id, so the same agent always looks the same. Each project
gets its own shirt from `shirts` while there are colours to spare, so two teams never look
alike until the list runs out. `pattern` is
the shirt print (`plain`, `stripes`, `check`, `zip`) and `gear` is `helmet`, `winter` (beanie
and scarf), `neon` (visor and glowing trim) or `none`. Shirts stay the project colour, so the
character editor still works. A world with no `people` part keeps the painted Classic people.
More detail is in [theme-kit.md](theme-kit.md#drawn-people).

## Make a new world with Claude Code

You do not need to write the recipe by hand. In this repository, ask Claude Code something
like:

> Make a beach hut world for Claude Room: sandy planks, a sea view, a striped rug, palm-green
> plants, warm lamps in the evening, and people in striped shirts. Follow docs/worlds.md, add it
> as `web/src/worlds/recipes/beach-hut.ts`, add it to `web/src/worlds/index.ts`, and check it
> with `pnpm test`.

What happens:

1. Claude writes `web/src/worlds/recipes/beach-hut.ts` (one recipe, like the example above) and
   adds one import and one entry to the `RECIPES` list in `web/src/worlds/index.ts`.
2. `pnpm test` checks every registered world: it must validate with no notes, draw at all four
   times of day, and keep desks, door, board and click areas where Classic has them
   (`tests/worlds-starters.test.ts`, `tests/worlds-recipe.test.ts`).
3. Preview it: run `pnpm build`, start a spare office on another port (your real office on 4777
   keeps running):

   ```bash
   CLAUDE_ROOM_HOME=/tmp/room-try/room CLAUDE_CONFIG_DIR=/tmp/room-try/claude \
     node dist/cli.js start --no-open --yes --port 4807
   ```

   then open `http://localhost:4807/?demo&world=beach-hut` and step through Morning, Day,
   Evening and Night in **Settings → Look → Lighting**. Ask Claude to tweak colours until the
   people stand out clearly against the floor and the room reads well at night.

If the world needs something no recipe field offers yet (a new window view, a new extra), that
is a code change in `web/src/worlds/` (one small file per group of parts) plus a new value in
`web/src/worlds/recipe.ts`. See [theme-kit.md](theme-kit.md) for how the drawing code is laid
out.
