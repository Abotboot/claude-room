import type { WorldRecipe } from '../recipe';

/**
 * A space station office: riveted steel walls, a grid floor, a big window on the stars with a
 * planet that turns through the day, hovering console desks, glowing alien plants and a status
 * panel of blinking lights. The crew wear suits and helmets.
 */
export const spaceStation: WorldRecipe = {
  id: 'space-station',
  name: 'Space station',
  palette: {
    hull: '#5a6478',
    hullDark: '#3a4252',
    panel: '#8a96aa',
    steel: '#c8d0dc',
    cyan: '#5fd8f0',
    void: '#05060f',
  },
  wall: { pattern: 'panels', base: 'hull', accent: 'hullDark', trim: '#2a303c' },
  // Two steps darker than the walls, so the room is not one flat grey.
  floor: { pattern: 'grid', base: '#2c3240', accent: '#4a546a' },
  window: {
    outside: 'stars-planet',
    frame: 'panel',
    sky: {
      morning: ['void', '#2a1a48'],
      day: ['#070a1a', '#16204a'],
      evening: ['void', '#3a1438'],
      night: ['void', '#0a0c1e'],
    },
  },
  desks: {
    top: 'steel',
    front: '#7a869a',
    style: 'hover',
    glow: 'cyan',
    props: ['ration', 'pod', 'tool'],
  },
  chairs: { seat: '#4a5a7a', frame: '#232934' },
  // A steel edge parts the bezel from the desk; idle screens sit on a dim standby teal.
  monitors: { frame: '#1e2430', edge: '#8a96aa', standby: '#13303a' },
  plants: { pot: '#d0d6e0', leaf: '#3a9a8a', kind: 'alien', glow: '#9bffd8' },
  lamps: { pole: '#2a303c', shade: '#bff4ff', glow: 'cyan' },
  shelves: { wood: '#7a869a', books: ['cyan', '#f0a040', '#e0e4ea', '#8a6bd8'] },
  // Dark glass with cyan writing.
  board: { frame: 'panel', surface: '#0e1a26', lines: '#2f5a6a', text: 'cyan' },
  // Riveted deck plates in two teals, with a muted hazard stripe round the edge.
  rug: { pattern: 'deck', base: '#1f4a4f', accent: '#a08048' },
  door: { wood: 'panel', handle: 'cyan' },
  clock: { face: '#0e1a2a', rim: 'cyan' },
  machines: { body: '#6a7488', light: 'cyan' },
  sofa: { base: '#3a4a6a', cushion: '#5a6a8a' },
  extras: ['floating-screens', 'status-lights', 'hazard-trim'],
  lighting: {
    // Sunrise over the planet: a warm wash, so morning is not the same as day.
    morning: { ambient: '#ffc898', ambientStrength: 0.24, lampGlow: 0.3, windowLight: 0.15 },
    day: { ambient: '#ffffff', ambientStrength: 0, lampGlow: 0.2, windowLight: 0.12 },
    evening: {
      ambient: '#9070c0',
      ambientStrength: 0.18,
      lampGlow: 0.6,
      windowLight: 0.08,
      shadow: 0.15,
    },
    night: {
      ambient: '#283060',
      ambientStrength: 0.22,
      lampGlow: 0.9,
      windowLight: 0,
      shadow: 0.42,
    },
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
