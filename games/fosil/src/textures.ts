import { starTexture, type TextureRecipe } from '@oyun/core';
import Phaser from 'phaser';
import { drawFossil, FOSSIL_SIZE } from './art/fossils';
import { FX_TEXTURES } from './art/fxTextures';
import { LITHOLOGY } from './art/lithology';
import { MAP_TEXTURES } from './art/mapTextures';
import { FOSSILS } from './sim/data';

/**
 * Game palette: a geological map. Every layer has its own map colour (`FRAME`) and rock pattern
 * (art/lithology.ts); lists are beds lying on each other. Fixed colours are few: bone for what is
 * read, umber ink on it, amber for the one main button. Saturated colours beyond these
 * belong to the rarity frames (TIERS in sim/data.ts); on bone they go through `onPaper`.
 */
export const PALETTE = {
  /** behind everything, and buttons that are not the main one */
  night: 0x1d1510,
  deep: 0x3a291d,
  teal: 0x533c2b,
  tealLight: 0x9c8064,
  /** bone: beds, slabs, panels */
  paper: 0xf1eadb,
  paperDark: 0xe3d8c3,
  paperLine: 0xc4b598,
  /** text on bone */
  ink: 0x2a1d14,
  inkSoft: 0x5a493a,
  /** quiet text on the map colours */
  mist: 0xe6d9c2,
  /** amber: the main button, "you are here", today */
  yellow: 0xf2ae2e,
  /** marker red: the pin, "new" */
  coral: 0xb8452a,
  gold: 0xf0bf5a,
  glint: 0xffeab0,
  /** luck, dust and dig power: bright on the map colours, deep on bone */
  luck: 0xa9cf8c,
  luckInk: 0x3f6b2c,
  dust: 0xf0c15a,
  dustInk: 0x8a5512,
  power: 0xe39a63,
  powerInk: 0x9c4420,
  mint: 0x5f8040,
  silhouette: 0x9a8b76,
  /** dust in the air */
  sand: 0xe9d2a8,
  shadow: 0x150e09,
} as const;

/** The daytime sky over the dig: flat, like the rest of the map. */
export const SKY = { high: 0xb9cfc6, low: 0xeedfbd, sun: 0xf2ae2e, hill: 0xa8a878, hillNear: 0x7d8650 } as const;

/**
 * Map colour of each layer, in LAYERS order: earth pigments (moss, slate, fired clay, umber, ochre),
 * dark enough for white text. They mark a layer; the pages themselves all stand on `ROCK`.
 */
export const FRAME = [
  0x55632f, // topsoil: moss
  0x4d6570, // ice age: slate
  0x8a4b2c, // cretaceous: fired clay
  0x3d5a5e, // deep sea: wet shale
  0x424629, // coal swamp: bog
  0x8c5a1c, // amber forest: ochre
  0x8a5a55, // salt caves: rose salt
  0x64506b, // geode: smoky amethyst
  0x7c3524, // magma: burnt sienna
  0x47695a, // first seas: verdigris
  0x3a4657, // abyss trench: slate blue
  0x5a4f4c, // star crater: ash
  0x5c3a4a, // time rift: garnet
] as const;

/** The rock every page is cut from: warm umber. */
export const ROCK = 0x6b4a30;

export const fossilKey = (id: string): string => `fossil-${id}`;

const fossilTextures: TextureRecipe[] = FOSSILS.map((f) => ({
  key: fossilKey(f.id),
  width: FOSSIL_SIZE,
  height: FOSSIL_SIZE,
  draw: (g) => drawFossil(g, f.art),
}));

/** Textures are drawn with code at boot. Draw at the size you display (logical px). */
export const TEXTURES: readonly TextureRecipe[] = [
  ...fossilTextures,
  ...FX_TEXTURES,
  ...MAP_TEXTURES,
  ...LITHOLOGY,
  starTexture('spark', 18, 4, 0xffffff, 0.28),
  {
    // rock chip debris
    key: 'chip',
    width: 22,
    height: 18,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillPoints(
        [
          new Phaser.Math.Vector2(2, 8),
          new Phaser.Math.Vector2(9, 1),
          new Phaser.Math.Vector2(20, 5),
          new Phaser.Math.Vector2(17, 16),
          new Phaser.Math.Vector2(6, 17),
        ],
        true,
      );
    },
  },
  {
    // soft light ray for rare reveals (white, tinted at runtime)
    key: 'ray',
    width: 60,
    height: 360,
    draw(g) {
      for (let i = 0; i < 6; i++) {
        g.fillStyle(0xffffff, 0.05 + i * 0.03).fillTriangle(30 - (30 - i * 5), 0, 30 + (30 - i * 5), 0, 30, 360);
      }
    },
  },
  {
    key: 'ico-power',
    width: 44,
    height: 44,
    draw(g) {
      // pick head + handle
      g.lineStyle(7, 0x8a5a35, 1).lineBetween(10, 38, 32, 12);
      g.fillStyle(PALETTE.power, 1).fillTriangle(18, 6, 40, 4, 38, 26);
      g.fillStyle(0xffffff, 0.4).fillTriangle(22, 7, 36, 6, 35, 14);
    },
  },
  {
    key: 'ico-dust',
    width: 44,
    height: 44,
    draw(g) {
      g.fillStyle(PALETTE.dust, 1).fillPoints(
        [
          new Phaser.Math.Vector2(22, 3),
          new Phaser.Math.Vector2(38, 18),
          new Phaser.Math.Vector2(22, 41),
          new Phaser.Math.Vector2(6, 18),
        ],
        true,
      );
      g.fillStyle(0xffffff, 0.45).fillTriangle(22, 3, 30, 11, 14, 11);
    },
  },
  {
    key: 'ico-luck',
    width: 44,
    height: 44,
    draw(g) {
      g.fillStyle(0x33b98a, 1);
      for (const [x, y] of [
        [22, 12],
        [32, 22],
        [22, 32],
        [12, 22],
      ] as const)
        g.fillCircle(x, y, 9);
      g.fillStyle(PALETTE.luckInk, 1).fillCircle(22, 22, 5);
    },
  },
  {
    // fossil core: a small ammonite in mint, the currency of the skill tree
    key: 'ico-core',
    width: 44,
    height: 44,
    draw(g) {
      g.fillStyle(0x0d7a58, 1).fillCircle(22, 22, 20);
      g.fillStyle(0x37c491, 1).fillCircle(22, 22, 17);
      g.lineStyle(4, 0xd9fff0, 1).beginPath();
      for (let i = 0; i <= 28; i++) {
        const a = i * 0.36;
        const r = 2 + i * 0.44;
        if (i === 0) g.moveTo(22 + r, 22);
        else g.lineTo(22 + Math.cos(a) * r, 22 + Math.sin(a) * r);
      }
      g.strokePath();
    },
  },
  {
    key: 'lock',
    width: 48,
    height: 56,
    draw(g) {
      g.lineStyle(8, 0xe8dcc0, 1).strokeCircle(24, 22, 13);
      g.fillStyle(0xe8dcc0, 1).fillRoundedRect(6, 24, 36, 28, 6);
      g.fillStyle(PALETTE.inkSoft, 1).fillCircle(24, 36, 5);
    },
  },
];
