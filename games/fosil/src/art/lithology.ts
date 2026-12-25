import type { TextureRecipe } from '@oyun/core';
import type Phaser from 'phaser';

type G = Phaser.GameObjects.Graphics;

/** Side of a pattern tile, px. Every pattern repeats seamlessly. */
export const LITH = 96;
export const lithKey = (layer: number): string => `lith-${layer}`;

/** Marks scattered in the tile's inside, so nothing crosses its edge. */
const SPOTS = [[18, 16], [62, 26], [34, 50], [80, 60], [14, 78], [52, 82]] as const;

/**
 * Rock patterns as a geological map prints them (limestone bricks, sandstone dots, salt crosses,
 * breccia triangles…), one per layer in LAYERS order. Drawn in black; the map colour shows through.
 */
const PATTERNS: readonly ((g: G) => void)[] = [
  // soil: rootlets
  (g) => SPOTS.forEach(([x, y]) => g.lineBetween(x, y - 7, x, y + 7).lineBetween(x, y, x - 7, y - 7).lineBetween(x, y, x + 7, y - 7)),
  // glacial till: pebbles and chips
  (g) => SPOTS.forEach(([x, y], i) => (i % 2 ? g.strokeCircle(x, y, 7) : g.strokeTriangle(x - 8, y + 6, x + 8, y + 6, x + 1, y - 8))),
  // chalk: bricks
  (g) => {
    for (let r = 0; r < 4; r++) {
      g.lineBetween(0, r * 24, LITH, r * 24);
      for (const x of [r % 2 ? 24 : 0, r % 2 ? 72 : 48]) g.lineBetween(x + 1, r * 24, x + 1, r * 24 + 24);
    }
  },
  // mudstone: broken dashes
  (g) => {
    for (let r = 0; r < 6; r++) for (const x of [6, 54]) g.lineBetween(x + (r % 2) * 20 - 4, r * 16 + 8, x + (r % 2) * 20 + 18, r * 16 + 8);
  },
  // coal seams: thick and thin
  (g) => {
    for (let r = 0; r < 3; r++) g.fillRect(0, r * 32 + 4, LITH, 9).fillRect(0, r * 32 + 21, LITH, 2);
  },
  // sandstone: dots
  (g) => {
    for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) g.fillCircle(c * 24 + (r % 2 ? 18 : 6), r * 16 + 8, 2.6);
  },
  // rock salt: crosses in a grid
  (g) => {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) g.lineBetween(c * 32 + 7, r * 32 + 16, c * 32 + 25, r * 32 + 16).lineBetween(c * 32 + 16, r * 32 + 7, c * 32 + 16, r * 32 + 25);
  },
  // geode: leaning bricks
  (g) => {
    for (let r = 0; r < 4; r++) {
      g.lineBetween(0, r * 24, LITH, r * 24);
      for (const x of [r % 2 ? 26 : 2, r % 2 ? 74 : 50]) g.lineBetween(x, r * 24 + 24, x + 14, r * 24);
    }
  },
  // lava: ticks
  (g) => SPOTS.forEach(([x, y], i) => (i % 2 ? g.lineBetween(x - 8, y - 6, x, y + 6).lineBetween(x, y + 6, x + 8, y - 6) : g.lineBetween(x - 8, y + 6, x, y - 6).lineBetween(x, y - 6, x + 8, y + 6))),
  // stromatolites: stacked waves
  (g) => {
    for (let r = 0; r < 4; r++) for (let k = 0; k < 24; k++) {
      const wave = (i: number): number => r * 24 + 12 + Math.sin((i / 24) * Math.PI * 6) * 5;
      g.lineBetween(k * 4, wave(k), k * 4 + 4, wave(k + 1));
    }
  },
  // deep clay: hairlines
  (g) => {
    for (let r = 0; r < 8; r++) g.fillRect(0, r * 12 + 5, LITH, r % 3 === 0 ? 3 : 1.5);
  },
  // impact breccia: shards
  (g) => SPOTS.forEach(([x, y], i) => g.fillTriangle(x - 9, y + (i % 2 ? 7 : -7), x + 9, y + (i % 3) * 3, x - 1, y + (i % 2 ? -9 : 9))),
  // basement granite: plus signs, turned
  (g) => SPOTS.forEach(([x, y]) => g.lineBetween(x - 6, y - 6, x + 6, y + 6).lineBetween(x - 6, y + 6, x + 6, y - 6)),
];

export const LITHOLOGY: readonly TextureRecipe[] = PATTERNS.map((draw, i) => ({
  key: lithKey(i),
  width: LITH,
  height: LITH,
  draw: (g) => draw(g.fillStyle(0x000000, 1).lineStyle(3, 0x000000, 1)),
}));
