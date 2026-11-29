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
  floor: { pattern: 'grid', base: '#2c2638', accent: '#41365a' },
  window: {
    outside: 'rain-neon',
    frame: '#3a3448',
    sky: {
      morning: ['#3a2a5a', '#c86a8a'],
      day: ['#4a4a6a', '#8a7a9a'],
      evening: ['#1a1030', '#8a2a6a'],
      night: ['#07050f', '#2a1040'],
    },
  },
  desks: { top: '#4a4258', front: '#2e2840' },
  chairs: { seat: '#c03a80', frame: 'ink' },
  monitors: { frame: '#1a1622' },
  plants: { pot: '#2a2436', leaf: '#3fbf8a' },
  lamps: { pole: 'ink', shade: 'cyan', glow: 'pink' },
  shelves: { wood: '#2a2436', books: ['pink', 'cyan', '#b46bff', '#f0d060'] },
  board: { frame: '#3a3448' },
  rug: { pattern: 'stripes', base: '#3a1e4a', accent: '#a03a78' },
  door: { wood: '#3a3448', handle: 'cyan' },
  clock: { face: 'ink', rim: 'pink' },
  machines: { body: '#3a3448', light: 'cyan' },
  sofa: { base: '#4a2a5a', cushion: '#6a3a7a' },
  signs: { main: 'pink', second: 'cyan' },
  extras: ['neon-signs', 'floating-screens', 'cables', 'steam'],
  lighting: {
    morning: { ambient: '#ffb0c8', ambientStrength: 0.1, lampGlow: 0.4 },
    day: { ambient: '#e0d8ff', ambientStrength: 0.06, lampGlow: 0.3 },
    evening: { ambient: '#a050c0', ambientStrength: 0.28, lampGlow: 0.75 },
    night: { ambient: '#30206a', ambientStrength: 0.42, lampGlow: 1 },
  },
  people: {
    shirts: ['#ff4fa3', '#3fe0ff', '#b46bff', '#f0d060', '#3fbf8a', '#ff8a4a'],
    hairColours: ['#1a1a2a', '#b46bff', '#3fe0ff', '#ff4fa3', '#e8e8f0'],
    hairStyles: ['buzz', 'short', 'bun', 'long'],
    bottoms: ['#1e1a2e', '#2a2440', '#14141e'],
    pattern: 'stripes',
    gear: 'neon',
    accents: ['#3fe0ff', '#ff4fa3', '#b4ff4f'],
    helperTop: '#2a2440',
  },
};
