/**
 * Pixel-art pieces the office level adds to the painted Classic room (1080×810 world pixels):
 * dust sheets over closed desks, the garage's boxes, plants, the office dog, a coffee bar, a
 * plant wall and a jukebox. Drawn with plain rectangles on 2-pixel steps, like the kit.
 */
import type { Graphics } from 'pixi.js';
import type { LevelDecor } from '../../../src/shared/level-unlocks';
import { C } from './palette';

type G = Graphics;

const px = (g: G, x: number, y: number, w: number, h: number, color: number): G =>
  g.rect(x, y, w, h).fill(color);

/** A box with a 2px ink outline. */
const box = (g: G, x: number, y: number, w: number, h: number, color: number): G =>
  px(px(g, x, y, w, h, C.ink), x + 2, y + 2, w - 4, h - 4, color);

/** Where a desk's dust sheet goes: over the desk, its monitor and its chair. */
export function sheetRect(desk: number): { x: number; y: number; w: number; h: number } {
  const col = desk % 3;
  const row = Math.floor(desk / 3);
  return { x: 230 + col * 220, y: 372 + row * 192, w: 180, h: 134 };
}

/** Where a desk's front meets the floor (the sheet hangs over it). */
export const sheetBottom = (desk: number): number => 508 + Math.floor(desk / 3) * 192;

export function drawSheet(g: G, desk: number): void {
  const r = sheetRect(desk);
  const cloth = 0xe8e2d4;
  const fold = 0xc9c0ad;
  // A cloth draped over the chair (the bump at the top) and the desk.
  box(g, r.x + 96, r.y, 52, 40, cloth);
  box(g, r.x, r.y + 28, r.w, r.h - 28, cloth);
  px(g, r.x + 98, r.y + 28, 48, 4, cloth);
  for (const fx of [24, 62, 118, 150]) px(g, r.x + fx, r.y + 34, 2, r.h - 44, fold);
  // The ragged hem.
  for (let x = r.x + 4; x < r.x + r.w - 8; x += 16) px(g, x, r.y + r.h - 2, 8, 4, C.ink);
}

/** Where each piece goes (top-left, world pixels), clear of walk spots and other props. */
export const SPOTS = {
  boxes: { x: 880, y: 600 },
  plants: [
    { x: 352, y: 222 },
    { x: 756, y: 206 },
  ],
  pet: { x: 18, y: 734 },
  'coffee-bar': { x: 872, y: 574 },
  'plant-wall': { x: 16, y: 196 },
  jukebox: { x: 1012, y: 296 },
} as const;

function drawBoxes(g: G): void {
  const { x, y } = SPOTS.boxes;
  const tape = 0xd8c08a;
  const card = 0xb98a55;
  box(g, x, y + 32, 52, 44, card);
  box(g, x + 48, y + 40, 44, 36, 0xa87a48);
  box(g, x + 12, y, 40, 34, card);
  for (const [dx, dy] of [
    [24, 32],
    [68, 40],
    [30, 0],
  ] as const)
    px(g, x + dx, y + dy + 2, 4, 18, tape);
}

function pot(g: G, x: number, y: number, leaf: number): void {
  box(g, x, y + 28, 28, 22, 0xc06a4a);
  for (const [dx, dy] of [
    [6, 0],
    [-4, 10],
    [16, 6],
    [2, 16],
    [14, 18],
  ] as const)
    box(g, x + dx, y + dy, 16, 14, leaf);
}

function drawPlants(g: G): void {
  const [a, b] = SPOTS.plants;
  pot(g, a.x, a.y, 0x5f9e4a);
  pot(g, b.x, b.y, 0x4f8c56);
}

function drawPet(g: G): void {
  const { x, y } = SPOTS.pet;
  const fur = 0xc98d4e;
  // Bed, then a sleeping dog curled up on it.
  box(g, x, y + 22, 76, 30, 0x8b6bb8);
  px(g, x + 6, y + 26, 64, 8, 0xa58bd0);
  box(g, x + 14, y + 8, 46, 26, fur);
  box(g, x + 50, y, 22, 20, fur);
  px(g, x + 66, y + 6, 4, 4, C.ink);
  px(g, x + 52, y, 8, 10, 0x9a6634);
  px(g, x + 12, y + 26, 14, 6, 0xf0d8b0);
}

function drawCoffeeBar(g: G): void {
  const { x, y } = SPOTS['coffee-bar'];
  // Counter with a dark top, an espresso machine, cups and a little menu board.
  box(g, x, y + 46, 124, 48, 0x8a5a3a);
  px(g, x, y + 38, 124, 10, C.ink);
  px(g, x + 4, y + 40, 116, 4, 0x5a3a2a);
  box(g, x + 10, y + 4, 40, 36, 0xb8bfc6);
  px(g, x + 16, y + 12, 12, 8, C.ink);
  px(g, x + 32, y + 12, 12, 8, C.screenDot);
  px(g, x + 22, y + 28, 16, 4, C.ink);
  for (const dx of [58, 76]) box(g, x + dx, y + 24, 14, 16, C.cream);
  box(g, x + 94, y, 26, 40, 0x2f3b33);
  for (const dy of [8, 16, 24]) px(g, x + 98, y + dy, 18, 2, C.cream);
  for (const dx of [12, 52, 92]) px(g, x + dx, y + 70, 18, 4, 0x6a4430);
}

function drawPlantWall(g: G): void {
  const { x, y } = SPOTS['plant-wall'];
  box(g, x, y, 32, 130, 0x6b4a32);
  const leaves = [0x5f9e4a, 0x4f8c56, 0x7fbf5f, 0x3f7a44];
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 2; col++) {
      const color = leaves[(row + col * 2) % leaves.length] ?? C.ok;
      px(g, x + 4 + col * 12 + (row % 2) * 2, y + 4 + row * 15, 10, 12, color);
    }
  for (const dy of [20, 64, 104]) px(g, x + 12, y + dy, 6, 6, 0xd97757);
}

function drawJukebox(g: G): void {
  const { x, y } = SPOTS.jukebox;
  box(g, x, y, 52, 84, 0x8a3a4a);
  px(g, x + 4, y + 4, 44, 22, 0xd9a441);
  px(g, x + 8, y + 8, 36, 14, 0xf0c060);
  box(g, x + 8, y + 30, 36, 24, C.screenOn);
  for (const dy of [34, 40, 46]) px(g, x + 12, y + dy, 28, 2, C.code[1]);
  C.code.slice(0, 3).forEach((color, i) => px(g, x + 8 + i * 14, y + 60, 8, 8, color));
  px(g, x + 4, y + 74, 44, 6, C.ink);
}

const DRAW: Readonly<Record<LevelDecor, (g: G) => void>> = {
  boxes: drawBoxes,
  plants: drawPlants,
  pet: drawPet,
  'coffee-bar': drawCoffeeBar,
  'plant-wall': drawPlantWall,
  jukebox: drawJukebox,
};

export function drawDecor(g: G, decor: LevelDecor): void {
  DRAW[decor](g);
}
