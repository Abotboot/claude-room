import type { WorldRecipe } from '../recipe';

/**
 * A log cabin in the pine woods: log walls, a plank floor and a rug, a crackling fireplace, warm
 * lamps and a string of lights. Out of the window the sun comes up over the snow in the morning
 * and snow falls at night. Everyone wears plaid, beanies and scarves.
 */
export const cozyCabin: WorldRecipe = {
  id: 'cozy-cabin',
  name: 'Cozy cabin',
  palette: {
    log: '#a8693c',
    logDark: '#84522e',
    pine: '#3f7a4f',
    rust: '#b4553a',
    cream: '#f3e6cc',
  },
  // Warm mid-tone logs over a clear, dark skirting board.
  wall: { pattern: 'logs', base: 'log', accent: 'logDark', trim: '#2a1a10' },
  // Grey walnut, darker and cooler than the logs and the desks, with soft plank seams.
  floor: { pattern: 'wood', base: '#644f3f', accent: '#5f4b3c' },
  window: {
    outside: 'forest-snow',
    frame: 'cream',
    sky: {
      morning: ['#8aa8d8', '#f8c8a0'],
      day: ['#8fbfe8', '#dcecf8'],
      evening: ['#4a3a6a', '#f09060'],
      night: ['#0a1430', '#2a3a6a'],
    },
    beam: '#ffd890',
  },
  desks: {
    top: '#d4a068',
    front: '#9a6438',
    props: ['mug', 'candle', 'pinecone', 'book'],
  },
  // Green leather: seated heads stand out from the chair backs.
  chairs: { seat: '#2f6040', frame: '#1c2a20' },
  monitors: { frame: '#2e2a26' },
  plants: { pot: 'rust', leaf: 'pine' },
  lamps: { pole: '#3a2a20', shade: '#f2d49a', glow: '#ffc870' },
  shelves: { wood: '#9a6438', books: ['rust', 'pine', '#d9a441', '#4f7cac', 'cream'] },
  // A chalkboard: dark slate, chalk lines and chalk titles.
  board: { frame: 'log', surface: '#2e3b33', lines: '#6f7f72', text: '#d8dccf' },
  rug: { pattern: 'diamonds', base: '#8a3a2e', accent: '#e8c37a' },
  door: { wood: 'logDark', handle: '#e8c37a' },
  clock: { face: 'cream', rim: '#4a2e1e' },
  machines: { body: '#5a4a40', light: '#9be37f', rack: 'wood' },
  sofa: { base: '#6a7a4a', cushion: '#8a9a5e' },
  extras: ['fireplace-glow', 'blinking-lights'],
  lighting: {
    morning: { ambient: '#ffc8a0', ambientStrength: 0.12, lampGlow: 0.3, windowLight: 0.25 },
    day: { ambient: '#ffffff', ambientStrength: 0, lampGlow: 0.15, windowLight: 0.3 },
    evening: { ambient: '#ff9050', ambientStrength: 0.2, lampGlow: 0.7, shadow: 0.15 },
    night: { ambient: '#2a2650', ambientStrength: 0.22, lampGlow: 0.95, shadow: 0.42 },
  },
  people: {
    // Away from the wood tones, so nobody melts into the desks and floor.
    shirts: ['#a83a2e', '#2f6a46', '#34507a', '#e8dcc0', '#6a3a6a', '#2f7a7a'],
    hairColours: ['#7a4a2e', '#3a2a24', '#d9b26a', '#a8482a', '#5a3a2a'],
    hairStyles: ['short', 'long', 'bun'],
    bottoms: ['#3e3a4a', '#4a3a2a', '#3a4a5a'],
    pattern: 'check',
    gear: 'winter',
    // Hats and scarves well away from hair and skin colours.
    accents: ['#c43a3a', '#f0ece4', '#2f6a46', '#34507a'],
    helperTop: '#c48a4a',
  },
};
