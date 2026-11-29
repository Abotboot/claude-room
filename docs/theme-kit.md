# Office theme kit: what a whole new office needs

There are two ways to make a new office:

- **A drawn world** (below, "Drawn worlds"): one small recipe file, drawn by code as pixel art.
  No art files at all. Three ship today: Snowy cabin, Space station and Neon loft.
- **A painted office** like Classic: hand-made pictures and kit layers. The rest of this page is
  the art brief for that.

## Drawn worlds

A drawn world is one TypeScript data file in `web/src/worlds/recipes/`, added to the list in
`web/src/worlds/index.ts`. It is bundled at build time (never fetched or evaluated). The office
draws it as crisp 2x pixel art at the same fixed positions as Classic (taken from `layout.ts`,
`hotspots.ts`, `board.ts`, `github-spots.ts` and the window panes in `weather.ts`, see
`web/src/worlds/places.ts`), so people, monitors, bubbles, item cards, the GitHub rack and
approvals line up in every world.

```ts
import type { WorldRecipe } from '../recipe';

export const greenhouse: WorldRecipe = {
  id: 'greenhouse', // lowercase letters, digits and dashes: used in ?world= and storage
  name: 'Greenhouse', // shown in the settings picker
  palette: { glass: '#cfe8e0', moss: '#4f8a4a' }, // named colours parts can use
  wall: { pattern: 'panels', base: 'glass', accent: '#9cc4b8', trim: '#3a5a4a' },
  floor: { pattern: 'tiles', base: '#c8b89a', accent: '#a8987a' },
  window: { outside: 'forest-snow', frame: '#f3ead8' },
  plants: { pot: '#b4553a', leaf: 'moss' },
  extras: ['steam'],
  lighting: { night: { ambient: '#20304a', ambientStrength: 0.5, lampGlow: 0.9 } },
};
```

Every part is optional; anything missing uses the default (`web/src/worlds/defaults.ts`).
Colours are `"#rrggbb"` or a palette name.

| Part       | Settings                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wall`     | `pattern` (`panels`, `planks`, `logs`, `brick`, `neon-grid`, `plain`), `base`, `accent`, `trim` (skirting)                                                                            |
| `floor`    | `pattern` (`tiles`, `wood`, `carpet`, `grid`, `metal`), `base`, `accent`                                                                                                              |
| `window`   | `outside` (`city`, `stars-planet`, `forest-snow`, `rain-neon`), `frame`, `sky` per time of day: `[top, bottom]`                                                                       |
| `desks`    | `top`, `front`                                                                                                                                                                        |
| `chairs`   | `seat`, `frame`                                                                                                                                                                       |
| `monitors` | `frame` (the screens themselves are drawn live)                                                                                                                                       |
| `plants`   | `pot`, `leaf`                                                                                                                                                                         |
| `lamps`    | `pole`, `shade`, `glow`                                                                                                                                                               |
| `shelves`  | `wood`, `books` (a list of colours)                                                                                                                                                   |
| `board`    | `frame` (the notes are drawn live)                                                                                                                                                    |
| `rug`      | `pattern` (`plain`, `stripes`, `diamonds`), `base`, `accent`                                                                                                                          |
| `door`     | `wood`, `handle`                                                                                                                                                                      |
| `clock`    | `face`, `rim`                                                                                                                                                                         |
| `machines` | `body`, `light` (coffee machine, server rack, terminal, radiator)                                                                                                                     |
| `sofa`     | `base`, `cushion`                                                                                                                                                                     |
| `extras`   | any of `blinking-lights`, `steam`, `floating-screens`, `fireplace-glow` (drawn and animated by code)                                                                                  |
| `lighting` | per `morning`, `day`, `evening`, `night`: `ambient` colour, `ambientStrength`, `lampGlow`, `windowLight` (0 to 1)                                                                     |
| `people`   | `shirts` (one per project; the character editor still wins), and drawn people: `skins`, `hairColours`, `hairStyles`, `bottoms`, `pattern`, `gear`, `accents`, `helperTop` (see below) |

`checkRecipe()` in `web/src/worlds/validate.ts` checks a recipe and never throws: each mistake
becomes a plain note (for example `wall.pattern: "wallpaper" is not one of panels, planks, …;
using panels.`) and that value falls back to its default, so a half-written world still draws.
`tests/worlds-recipe.test.ts` checks every shipped recipe has no notes.

### Drawn people

A `people` part with anything besides `shirts` draws the world's own people
(`web/src/worlds/draw-people.ts`). Each person is the painted Classic sheet re-drawn by code,
so every animation, pose and hat lines up exactly as before:

- `skins`, `hairColours`, `bottoms` (trousers), `accents`: lists of colours. Each agent picks
  one of each by a stable hash of its id, so the same agent always looks the same.
- `hairStyles`: any of `short`, `buzz`, `bun`, `long`, also picked per agent.
- `pattern`: the shirt print, `plain`, `stripes`, `check` or `zip`. The shirt colour itself
  stays the project colour (tinted live), so the character editor still works.
- `gear`: `helmet` (a glass helmet, a see-through visor in the accent colour and a collar),
  `winter` (a beanie with a bobble and a scarf in the accent colour), `neon` (a solid glowing
  visor and glowing jacket trim) or `none`.
- `helperTop`: the shirt colour of helpers (subagents).

Missing fields come from `DEFAULT_FIGURES` in `defaults.ts`. A world with no `people` part, or
one with only `shirts`, keeps the painted Classic people. Model hats are drawn on top as usual.
Visitors and the courier are not drawn per world: they keep their painted Classic sprites in
every world. Each look is drawn once into a texture (`web/src/worlds/people-sheets.ts`) and
kept until the world changes; Classic always uses the painted sheets untouched.

What drawn worlds leave out: seasons, holidays, upgrades, wall posters, the employee of the
month and desk clutter are Classic-only kit layers, so they show in Classic only. The rug,
plant and desk-item picks in settings also only change Classic. Page themes and office colour
moods work on top of every world, and so do privacy mode, kiosk, the stream overlay, demo,
replay and the phone view.

The drawing code: `pixels.ts` (a tiny pixel toolkit: boxes, outlines, bevels, dithered
gradients, pattern fills, glows), `draw-room.ts` (the order parts are drawn in, then the
lighting pass and a 2x upscale), and one small file per group of parts. The same world and time
of day always draw the same pixels (`tests/worlds-draw.test.ts`).

## A painted office

This is the art brief for a complete new office theme (a cabin, a space station, a cyberpunk
loft, a beach hut). It describes the files the office already loads today, where they live,
their sizes and where things must sit, so new art can drop in without code guessing. No new
theme art exists yet: this page only describes what to make.

Page themes (Cream, Dark, High contrast) and office colour moods (Natural, Warm, Cool, Sepia,
Mono, Neon night) are not art: they are CSS tokens (`web/src/themes.css`) and one colour
filter over the scene (`web/src/look/moods.ts`). They work on top of any office theme.

## How the office is drawn today

1. **One painted background per time of day**: `web/public/assets/office-<time>.png`, loaded
   by `web/src/scene/sprites.ts` (`loadSprites`).
2. **Kit layers painted on top** (rug, plants, desk items, wall posters, upgrades, desk clutter,
   events, seasons, holidays): full-size transparent PNGs under
   `web/public/assets/kit/<group>/<time>/<name>.png`. `officeLayers()` in
   `web/src/scene/office-look.ts` picks the list; `Office.setScene()` in
   `web/src/scene/Office.ts` paints them onto one canvas in that order.
3. **Only each layer's box is drawn**: `web/public/assets/kit/bounds.json` maps every layer
   file to its painted box. The same boxes become click areas for the item cards
   (`web/src/scene/hotspots.ts`).
4. **Things that move are code, not art**: monitor screens, LEDs, coffee steam, rain on the
   window, the whiteboard notes, people, visitors and speech bubbles. They sit at fixed
   positions (below), so a new theme must leave room for them in the same places.

The time of day is one of `morning`, `day`, `evening`, `night` (`THEMES` in
`office-look.ts`). Every background and every kit layer exists once per time of day.

## Canvas and style rules

| Rule        | Value                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------- |
| World size  | **1080 × 810 px**, every background and every kit layer                                       |
| Pixel scale | 2× pixel art (each art pixel is 2 × 2 world pixels), no anti-aliasing                         |
| Format      | PNG, 8-bit RGBA. Backgrounds fully opaque; kit layers transparent outside the item            |
| Smoothing   | none: the office is drawn with nearest-neighbour scaling                                      |
| Size budget | backgrounds today are 40 to 65 KB each; keep each under about 150 KB                          |
| Light       | morning warm and low, day bright, evening orange lamps, night dark with lit lamps and screens |

Every kit layer must be painted **in the same light as its time of day**, so a rug patch for
`night` matches `office-night.png` exactly where it lands.

## Layer 1: backgrounds (required)

| File                                   | Size       |
| -------------------------------------- | ---------- |
| `web/public/assets/office-morning.png` | 1080 × 810 |
| `web/public/assets/office-day.png`     | 1080 × 810 |
| `web/public/assets/office-evening.png` | 1080 × 810 |
| `web/public/assets/office-night.png`   | 1080 × 810 |

The background includes the default look: the plum rug, the painted plants and the painted
desk items. A theme ships these four files under its own folder (see "Folder for a new theme").

## Layer 2: kit layers (per time of day)

Each file below exists four times, once in each of `morning/`, `day/`, `evening/`, `night/`.
All are 1080 × 810 transparent PNGs with only the item painted.

| Group folder    | Files (per time of day)                                                                                                                                                                                                     | Shown when                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `kit/custom/`   | `rug-plum`, `rug-terracotta`, `rug-sage`, `rug-navy`                                                                                                                                                                        | rug picked in settings    |
| `kit/custom/`   | `plant-<spot>-<plant>` for spots `left-upper`, `left-lower`, `right` and plants `fern`, `cactus`, `monstera`                                                                                                                | plant picked              |
| `kit/custom/`   | `desk<1-6>-<item>` for items `mug`, `plant`, `figurine`, `photo`                                                                                                                                                            | desk item picked          |
| `kit/wall/`     | `employee-of-the-month`, `poster-1`, `poster-2`, `poster-3`                                                                                                                                                                 | wall items on             |
| `kit/upgrades/` | `trophy-shelf`, `bookshelf-big`, `coffee-machine-deluxe`, `plant-boss-big`                                                                                                                                                  | achievements earned       |
| `kit/clutter/`  | `desk<1-6>-papers-1`, `desk<1-6>-papers-2`, `desk<1-6>-mugs`                                                                                                                                                                | open tasks, long sessions |
| `kit/events/`   | `party`, `pizza-box`                                                                                                                                                                                                        | rare office events        |
| `kit/seasonal/` | spring `blossom-branch`, `birds`, `flower-pots`; summer `desk-fan`, `sunshade`, `ice-cream-cart`; autumn `autumn-leaves`, `scarf-coat-rack`, `pumpkin`; winter `winter-pine`, `string-lights`, `door-wreath`, `window-snow` | season                    |
| `kit/holidays/` | `new-year`, `valentines`, `halloween`, `diwali`                                                                                                                                                                             | holiday dates             |

That is 82 layers per time of day, 328 files in all (the count in today's `bounds.json`). A
theme may reinterpret an item (a cabin's "coffee machine" can be a kettle on a stove) but must
keep the file name, because the code refers to the name.

Paint order, back to front, is: background, custom patches, upgrades, events, clutter, wall
items, season, holiday. Later layers cover earlier ones.

## Layer 3: bounds.json (required)

`web/public/assets/kit/bounds.json` maps every kit file to its painted box in world pixels:

```json
{
  "kit/seasonal/night/winter-pine.png": [326, 196, 368, 268]
}
```

The four numbers are `[left, top, right, bottom]`: the smallest box holding every
non-transparent pixel, with right and bottom exclusive. The office draws that box plus a
2 px margin, and the item cards use it as the click area, so it must be tight and correct for
every file in every time of day.

## Fixed positions a theme must keep

The floor plan is code (`web/src/scene/layout.ts`, `hotspots.ts`, `board.ts`, `Rain.ts`). A
new theme must paint its furniture where these boxes say, or the people will walk through
walls and the click areas will miss. All values are world pixels, `x, y, w, h`.

| Thing         | Box                                                     | Notes                                                                                        |
| ------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Back wall     | 0, 0, 1080, 150                                         | nobody walks here                                                                            |
| Door          | 18, 12, 76, 134                                         | people enter at (56, 160); door mat 26, 128, 60, 30 is walkable                              |
| Bookshelf     | 106, 6, 120, 144                                        |                                                                                              |
| Whiteboard    | 246, 18, 156, 90                                        | notes are drawn by code inside 250, 22, 148, 80                                              |
| Clock         | 520, 22, 38, 36                                         |                                                                                              |
| Window        | 660, 8, 234, 114                                        | rain is drawn on panes 670, 18, 102, 88 and 784, 18, 98, 88; visitors pass outside it        |
| Coffee nook   | 898, 58, 80, 106                                        | steam is drawn near (954, 54 to 78)                                                          |
| Server rack   | 988, 0, 80, 178                                         | LEDs drawn at (1050, 46), (1056, 106), (1050, 126)                                           |
| Terminal desk | 984, 192, 84, 90                                        | its light is drawn at (1008, 222)                                                            |
| Boss desk     | 420, 126, 242, 150                                      | "BOSS" label at (540, 248); the queue waits in a row at y 332 and 372                        |
| Desks 1 to 3  | x 232, 452, 672; y 425; 176 × 84 each                   |                                                                                              |
| Desks 4 to 6  | same x; y 617                                           |                                                                                              |
| Desk monitors | x 252, 472, 692; y 404 (row 1) and 596 (row 2); 60 × 34 | screens are drawn by code                                                                    |
| Desk fronts   | x 232 + 220 × column, y 452 + 192 × row, 176 × 56       | cut from the background and drawn over seated people: paint the desk front fully opaque here |
| Plants        | 22, 342, 48, 72 / 18, 650, 48, 74 / 998, 474, 50, 74    | left upper, left lower, right                                                                |
| Lamps         | 30, 512, 48, 100 and 930, 396, 44, 98                   |                                                                                              |
| Couch         | 862, 688, 194, 88                                       | people sit at y 778                                                                          |
| Lounge        | around (150 to 260, 300 to 350)                         | where idle people stand and chat                                                             |

The floor everywhere else must look walkable: people walk on a 15 px grid over it.

## Sprites (shared, not per theme)

People, hats, couriers and visitors live in `web/public/assets/sprites/` (32 × 48 frames,
192 px wide sheets). They are shared by every painted theme (a drawn world can re-draw its
people from them, see "Drawn people" above). A theme does not need new sprites, but
its floor and furniture colours should keep them readable: avoid large areas of the shirt
colours (`SHIRTS` in `web/src/scene/palette.ts`) right where people stand.

## Folder for a new theme (proposal)

Today's office has no theme folder: its files sit directly in `web/public/assets/`. When a
second office arrives, the plan is one folder per theme with the same layout inside, for
example a cabin:

```
web/public/assets/themes/cabin/
  office-morning.png  office-day.png  office-evening.png  office-night.png
  kit/
    bounds.json
    custom/{morning,day,evening,night}/*.png
    wall/{morning,day,evening,night}/*.png
    upgrades/{morning,day,evening,night}/*.png
    clutter/{morning,day,evening,night}/*.png
    events/{morning,day,evening,night}/*.png
    seasonal/{morning,day,evening,night}/*.png
    holidays/{morning,day,evening,night}/*.png
```

The loader then needs a theme prefix in `loadSprites()`, `Office.setScene()` and the
`bounds.json` fetch; the file names inside stay exactly as listed here.

## Checklist before handing over art

- [ ] Four backgrounds, 1080 × 810, opaque, one per time of day.
- [ ] All 82 kit layers in each of the four time-of-day folders (328 files).
- [ ] Every kit layer transparent outside its item, painted in its time of day's light.
- [ ] `bounds.json` with a tight `[left, top, right, bottom]` box for all 328 files.
- [ ] Furniture where the "Fixed positions" table says; desk fronts opaque.
- [ ] Window, whiteboard, monitors, coffee and rack left plain enough for the code-drawn rain,
      notes, screens, steam and LEDs.
- [ ] Looks right with each office colour mood (Natural, Warm, Cool, Sepia, Mono, Neon night).
