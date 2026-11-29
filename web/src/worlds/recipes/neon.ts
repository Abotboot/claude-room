import type { WorldRecipe } from '../recipe';

/** A loft above a rainy neon city: brick, a grid floor and steam from the radiator. */
export const neon: WorldRecipe = {
  id: 'neon',
  name: 'Neon loft',
  palette: {
    brick: '#5a3448',
    mortar: '#2e1c2a',
    pink: '#ff4fa3',
    cyan: '#3fe0ff',
    ink: '#16121e',
  },
  wall: { pattern: 'brick', base: 'brick', accent: 'mortar', trim: 'ink' },
  floor: { pattern: 'grid', base: '#241e30', accent: '#3a2e4e' },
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
  desks: { top: '#3a3448', front: '#2a2436' },
  chairs: { seat: 'pink', frame: 'ink' },
  monitors: { frame: '#1a1622' },
  plants: { pot: '#2a2436', leaf: '#3fbf8a' },
  lamps: { pole: 'ink', shade: 'cyan', glow: 'pink' },
  shelves: { wood: '#2a2436', books: ['pink', 'cyan', '#b46bff', '#f0d060'] },
  board: { frame: '#3a3448' },
  rug: { pattern: 'stripes', base: '#3a1e4a', accent: 'pink' },
  door: { wood: '#3a3448', handle: 'cyan' },
  clock: { face: 'ink', rim: 'pink' },
  machines: { body: '#3a3448', light: 'cyan' },
  sofa: { base: '#4a2a5a', cushion: '#6a3a7a' },
  extras: ['steam', 'blinking-lights', 'floating-screens'],
  lighting: {
    morning: { ambient: '#ffb0c8', ambientStrength: 0.12, lampGlow: 0.4 },
    day: { ambient: '#e0d8ff', ambientStrength: 0.08, lampGlow: 0.3 },
    evening: { ambient: '#a050c0', ambientStrength: 0.3, lampGlow: 0.75 },
    night: { ambient: '#30206a', ambientStrength: 0.45, lampGlow: 1 },
  },
  people: { shirts: ['#ff4fa3', '#3fe0ff', '#b46bff', '#f0d060', '#3fbf8a', '#ff8a4a'] },
};
