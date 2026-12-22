import { starTexture, type TextureRecipe } from '@oyun/core';
import Phaser from 'phaser';
import { drawFossil, FOSSIL_SIZE } from './art/fossils';
import { FX_TEXTURES } from './art/fxTextures';
import { MAP_TEXTURES } from './art/mapTextures';
import { FOSSILS } from './sim/data';

/**
 * Game palette: a dig in daylight. Bone-white paper for cards, a petrol-teal frame around the site,
 * coral for the one main button, mint for luck. Saturated colours beyond these belong to the
 * rarity frames (TIERS in sim/data.ts); on paper they go through `onPaper` (scenes/ui.ts).
 */
export const PALETTE = {
  /** the frame: header, footer, page backgrounds */
  night: 0x0c333a,
  deep: 0x13505a,
  teal: 0x1f7280,
  tealLight: 0x63b3b8,
  /** cards */
  paper: 0xfff8ea,
  paperDark: 0xf1e6cf,
  paperLine: 0xdccca8,
  /** text on paper */
  ink: 0x17323a,
  inkSoft: 0x546d75,
  /** quiet text on the frame */
  mist: 0xcfe5e2,
  coral: 0xeb5534,
  gold: 0xffc94d,
  glint: 0xfff3b0,
  /** luck, dust and dig power: bright on the frame, deep on paper */
  luck: 0x5fe0ae,
  luckInk: 0x0d7a58,
  dust: 0xffbf47,
  dustInk: 0xa85c00,
  power: 0xff8a5c,
  powerInk: 0xbd4020,
  mint: 0x24a47c,
  silhouette: 0x7d8f8f,
  /** dust in the air */
  sand: 0xe9d2a8,
  shadow: 0x06191d,
} as const;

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
