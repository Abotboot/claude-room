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
    log: '#8a5a36',
    logDark: '#6a4128',
    pine: '#3f7a4f',
    rust: '#b4553a',
    cream: '#f3e6cc',
  },
  wall: { pattern: 'logs', base: 'log', accent: 'logDark', trim: '#4a2e1e' },
  floor: { pattern: 'wood', base: '#a8774a', accent: '#8a5f38' },
  window: {
    outside: 'forest-snow',
    frame: 'cream',
    sky: {
      morning: ['#8aa8d8', '#f8c8a0'],
      day: ['#8fbfe8', '#dcecf8'],
      evening: ['#4a3a6a', '#f09060'],
      night: ['#0a1430', '#2a3a6a'],
    },
  },
  desks: { top: '#b4875a', front: '#8a5a36' },
  chairs: { seat: 'rust', frame: '#3a2a20' },
  monitors: { frame: '#2e2a26' },
  plants: { pot: 'rust', leaf: 'pine' },
  lamps: { pole: '#3a2a20', shade: '#f2d49a', glow: '#ffc870' },
  shelves: { wood: 'logDark', books: ['rust', 'pine', '#d9a441', '#4f7cac', 'cream'] },
  board: { frame: 'log' },
  rug: { pattern: 'diamonds', base: '#8a3a2e', accent: '#e8c37a' },
  door: { wood: 'logDark', handle: '#e8c37a' },
  clock: { face: 'cream', rim: '#4a2e1e' },
  machines: { body: '#5a4a40', light: '#9be37f' },
  sofa: { base: '#6a7a4a', cushion: '#8a9a5e' },
  extras: ['fireplace-glow', 'blinking-lights'],
  lighting: {
    morning: { ambient: '#ffc8a0', ambientStrength: 0.12, lampGlow: 0.3, windowLight: 0.35 },
    day: { ambient: '#ffffff', ambientStrength: 0, lampGlow: 0.15, windowLight: 0.4 },
    evening: { ambient: '#ff9050', ambientStrength: 0.28, lampGlow: 0.7 },
    night: { ambient: '#2a2650', ambientStrength: 0.46, lampGlow: 0.95 },
  },
  people: {
    shirts: ['#b4553a', '#3f7a4f', '#d9a441', '#4f6a8a', '#8a5a7a', '#c48a4a'],
    hairColours: ['#7a4a2e', '#3a2a24', '#d9b26a', '#a8482a', '#5a3a2a'],
    hairStyles: ['short', 'long', 'bun'],
    bottoms: ['#3e3a4a', '#4a3a2a', '#3a4a5a'],
    pattern: 'check',
    gear: 'winter',
    accents: ['#c43a3a', '#e8c37a', '#3f7a4f', '#4f6a8a'],
    helperTop: '#c48a4a',
  },
};
