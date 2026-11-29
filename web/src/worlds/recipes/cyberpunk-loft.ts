import type { WorldRecipe } from '../recipe';

/**
 * A loft above a rainy neon city: dark brick with neon signs, cables along the wall, holo
 * screens and steam from the radiator. Out of the window it rains on a wet, neon-lit skyline.
 * Everyone wears neon-trimmed jackets and visors.
 */
export const cyberpunkLoft: WorldRecipe = {
  id: 'cyberpunk-loft',
  name: 'Cyberpunk loft',
  palette: {
    brick: '#4a2c3e',
    mortar: '#261824',
    pink: '#ff4fa3',
    cyan: '#3fe0ff',
    ink: '#16121e',
  },
  wall: { pattern: 'brick', base: 'brick', accent: 'mortar', trim: 'ink' },
  // Tiles a step lighter than dark trousers, so legs still read on the floor.
  floor: { pattern: 'grid', base: '#3a3348', accent: '#4e4268' },
  window: {
    outside: 'rain-neon',
    frame: '#3a3448',
    sky: {
      // A pale violet dawn behind the towers.
      morning: ['#4a3a78', '#c8b4e8'],
      day: ['#4a4a6a', '#8a7a9a'],
      evening: ['#1a1030', '#8a2a6a'],
      night: ['#07050f', '#2a1040'],
    },
    // Neon from the signs outside, not sunshine.
    light: 'neon',
  },
  // A lighter top with a cyan rim that stays lit, so desks keep their shape at night.
  desks: {
    top: '#6e6488',
    front: '#2e2840',
    rim: 'cyan',
    props: ['can', 'figurine', 'coil'],
  },
  // Charcoal chairs with a cyan edge: heads and caps stand out from them.
  chairs: { seat: '#2c2a34', frame: '#1a1820', edge: 'cyan' },
  // A magenta line round the bezel and a dim violet standby glow on idle screens.
  monitors: { frame: '#1a1622', edge: '#c04a90', standby: '#221a3e' },
  plants: { pot: '#2a2436', leaf: '#3fbf8a' },
  lamps: { pole: 'ink', shade: 'cyan', glow: 'pink' },
  shelves: { wood: '#3a3050', books: ['pink', 'cyan', '#b46bff', '#f0d060'] },
  // Dark glass with cyan writing.
  board: { frame: '#3a3448', surface: '#120e1c', lines: '#3a2a5a', text: 'cyan' },
  rug: { pattern: 'stripes', base: '#3a1e4a', accent: '#a03a78' },
  door: { wood: '#3a3448', handle: 'cyan' },
  clock: { face: 'ink', rim: 'pink' },
  machines: { body: '#3a3448', light: 'cyan' },
  sofa: { base: '#4a2a5a', cushion: '#6a3a7a' },
  signs: { main: 'pink', second: 'cyan' },
  extras: ['neon-signs', 'floating-screens', 'cables', 'steam'],
  lighting: {
    // A pink dawn haze, so morning differs from day.
    morning: { ambient: '#ffc0dc', ambientStrength: 0.14, lampGlow: 0.2, windowLight: 0.15 },
    day: { ambient: '#e0d8ff', ambientStrength: 0.06, lampGlow: 0.3, windowLight: 0.2 },
    evening: {
      ambient: '#a050c0',
      ambientStrength: 0.2,
      lampGlow: 0.75,
      windowLight: 0.3,
      shadow: 0.15,
    },
    night: {
      ambient: '#30206a',
      ambientStrength: 0.22,
      lampGlow: 1,
      windowLight: 0.35,
      shadow: 0.4,
    },
  },
  people: {
    // Colours the purple room does not use, so nobody melts into the floor, rug or chairs.
    shirts: ['#3fe0ff', '#b4ff4f', '#ff8a4a', '#f0ece4', '#f0d060', '#3fbf8a'],
    hairColours: ['#1a1a2a', '#b46bff', '#3fe0ff', '#ff4fa3', '#e8e8f0'],
    hairStyles: ['buzz', 'short', 'bun', 'long'],
    bottoms: ['#1e1a2e', '#2a2440', '#14141e'],
    pattern: 'stripes',
    gear: 'neon',
    accents: ['#3fe0ff', '#ff4fa3', '#b4ff4f'],
    helperTop: '#2a2440',
  },
};
