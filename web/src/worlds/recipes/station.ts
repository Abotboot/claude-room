import type { WorldRecipe } from '../recipe';

/** A space station office: metal plates, a planet out of the window and floating screens. */
export const station: WorldRecipe = {
  id: 'station',
  name: 'Space station',
  palette: {
    hull: '#5a6478',
    hullDark: '#3a4252',
    panel: '#8a96aa',
    cyan: '#5fd8f0',
    void: '#05060f',
  },
  wall: { pattern: 'panels', base: 'hull', accent: 'hullDark', trim: '#2a303c' },
  floor: { pattern: 'metal', base: '#4a5262', accent: 'cyan' },
  window: {
    outside: 'stars-planet',
    frame: 'panel',
    sky: {
      morning: ['void', '#1a1440'],
      day: ['void', '#141c3a'],
      evening: ['void', '#2a1440'],
      night: ['void', '#0a0c1e'],
    },
  },
  desks: { top: '#c8d0dc', front: '#8a96aa' },
  chairs: { seat: '#e0e4ea', frame: '#2a303c' },
  monitors: { frame: '#1e2430' },
  plants: { pot: '#e0e4ea', leaf: '#5fbf7a' },
  lamps: { pole: '#2a303c', shade: '#bff4ff', glow: 'cyan' },
  shelves: { wood: 'hullDark', books: ['cyan', '#f0a040', '#e0e4ea', '#8a6bd8'] },
  board: { frame: 'panel' },
  rug: { pattern: 'stripes', base: '#2a3a52', accent: '#3a5a7a' },
  door: { wood: 'panel', handle: 'cyan' },
  clock: { face: '#0e1a2a', rim: 'cyan' },
  machines: { body: '#6a7488', light: 'cyan' },
  sofa: { base: '#3a4a6a', cushion: '#5a6a8a' },
  extras: ['floating-screens', 'blinking-lights'],
  lighting: {
    morning: { ambient: '#c8d8ff', ambientStrength: 0.1, lampGlow: 0.3, windowLight: 0.1 },
    day: { ambient: '#ffffff', ambientStrength: 0, lampGlow: 0.2, windowLight: 0.1 },
    evening: { ambient: '#8090d0', ambientStrength: 0.25, lampGlow: 0.6, windowLight: 0.05 },
    night: { ambient: '#283060', ambientStrength: 0.45, lampGlow: 0.9, windowLight: 0 },
  },
  people: {
    shirts: ['#e0e4ea', '#f0a040', '#5fd8f0', '#c45a5a', '#8a6bd8', '#5fbf7a'],
    bottoms: ['#2a303c', '#3a4252', '#4a5262'],
    pattern: 'zip',
    gear: 'helmet',
    accents: ['#f0c040', '#5fd8f0', '#f08a40'],
    helperTop: '#c8d0dc',
  },
};
