import { type TextureRecipe } from '@oyun/core';
import type Phaser from 'phaser';

/** One visual identity per level: two-colour gradients that shift with progress, dark walls, neon edges. */
export interface Palette {
  /** Gradient top/bottom at the start of the level ... */
  top: number;
  bottom: number;
  /** ... and at the finish. */
  top2: number;
  bottom2: number;
  wall: number;
  wallDeep: number;
  edge: number;
}

export const PALETTES: readonly Palette[] = [
  { top: 0xff2d95, bottom: 0xffa53b, top2: 0x9b2dff, bottom2: 0xff4f6d, wall: 0x3a0a5e, wallDeep: 0x16032b, edge: 0x3ff6ff },
  { top: 0x00b4ff, bottom: 0x6dff8a, top2: 0x3d4bff, bottom2: 0x00e6b8, wall: 0x0c2470, wallDeep: 0x050c33, edge: 0xfff35c },
  { top: 0x8a3bff, bottom: 0xff6ad5, top2: 0x2e2aff, bottom2: 0xff3d7f, wall: 0x22075a, wallDeep: 0x0d0226, edge: 0x6bffb8 },
  { top: 0xff5a1f, bottom: 0xffd93d, top2: 0xff1f66, bottom2: 0xffa000, wall: 0x5a0d22, wallDeep: 0x26040e, edge: 0x4dffea },
  { top: 0x00d9c0, bottom: 0x2a7bff, top2: 0x00ff9c, bottom2: 0x7a3dff, wall: 0x062a4d, wallDeep: 0x020f1f, edge: 0xff6be1 },
  { top: 0xff3355, bottom: 0xff7ae0, top2: 0xc0179e, bottom2: 0xff9a3d, wall: 0x45042f, wallDeep: 0x1d0114, edge: 0x9dff3a },
  { top: 0x9cff2e, bottom: 0x00cdb0, top2: 0x2affc8, bottom2: 0x0074ff, wall: 0x0a3a35, wallDeep: 0x031614, edge: 0xff4fa3 },
  { top: 0x3a6bff, bottom: 0xc84dff, top2: 0x00c8ff, bottom2: 0xff4fd8, wall: 0x170e5c, wallDeep: 0x070426, edge: 0xffd23d },
  { top: 0xff4fd8, bottom: 0x3de8ff, top2: 0xff7a3d, bottom2: 0x7a5cff, wall: 0x3d0a5a, wallDeep: 0x170224, edge: 0xfffb7a },
  { top: 0xffc531, bottom: 0xff2e4d, top2: 0xff6b00, bottom2: 0xc2005b, wall: 0x4a0716, wallDeep: 0x1f0208, edge: 0x58f7ff },
  // World 5 · Vortex (10-19): deep water and storm light: teal, indigo and magenta, hot edges.
  { top: 0x12c7d6, bottom: 0x3a2bd9, top2: 0x18e0a6, bottom2: 0x8a2bd9, wall: 0x06284a, wallDeep: 0x020d1c, edge: 0xff5fa8 },
  { top: 0x5a3dff, bottom: 0x14b8e6, top2: 0xb03dff, bottom2: 0x1ee6c0, wall: 0x1a0c5c, wallDeep: 0x080326, edge: 0xffd84d },
  { top: 0x0fd1b0, bottom: 0x1763ff, top2: 0x7dff5a, bottom2: 0x0fa3d1, wall: 0x05323a, wallDeep: 0x021418, edge: 0xff7a3d },
  { top: 0xe0389a, bottom: 0x3b2fd0, top2: 0xff6a5a, bottom2: 0x6a2fd0, wall: 0x3a0a4c, wallDeep: 0x16031f, edge: 0x5ff9ff },
  { top: 0x2a8cff, bottom: 0x16d6c2, top2: 0x6a4dff, bottom2: 0x2aff9c, wall: 0x0a2260, wallDeep: 0x040b2a, edge: 0xffe14d },
  { top: 0x7a2bff, bottom: 0xff4f9a, top2: 0x2b5cff, bottom2: 0xff8a4d, wall: 0x2a0a5e, wallDeep: 0x100328, edge: 0x7dffb0 },
  { top: 0x00b3a4, bottom: 0x5b2bd6, top2: 0x00d8ff, bottom2: 0xc22bd6, wall: 0x052e3c, wallDeep: 0x02121a, edge: 0xffa53b },
  { top: 0x3d5cff, bottom: 0xff3d8b, top2: 0x12c7d6, bottom2: 0xff7a3d, wall: 0x140f5a, wallDeep: 0x070526, edge: 0xb4ff4d },
  { top: 0xc23dff, bottom: 0x0fb8d1, top2: 0xff3d6e, bottom2: 0x3d6eff, wall: 0x360a52, wallDeep: 0x150322, edge: 0xfff35c },
  { top: 0xff3d6e, bottom: 0x2b1fb0, top2: 0xffb03b, bottom2: 0x7a1fb0, wall: 0x40062a, wallDeep: 0x190210, edge: 0x3ff6ff },
];

/** Endless and daily palettes cycle through these as the height grows. */
export const ENDLESS_THEMES = [4, 0, 7, 3, 8, 1, 5, 9, 2, 6] as const;

/** Fixed colours used across scenes. */
export const PALETTE = {
  ink: 0x14062b,
  white: 0xffffff,
  gem: 0x5ff9ff,
  gemDeep: 0x1a7fe0,
  gold: 0xffd257,
  danger: 0xff3d5a,
} as const;

/**
 * The menus' colours: a plum night, and one family of heat from dull red to white. The only cool
 * accent is the gem (PALETTE.gem). World colours live in the shaft and on each world's paper.
 */
export const HEAT = {
  /** Also the page background in index.html. */
  night: 0x1a0838,
  /** Panels and paper at rest. */
  paper: 0x321a4c,
  sheet: 0x2a1440,
  coal: 0x8a2a14,
  red: 0xd8431a,
  ember: 0xff8a24,
  gold: 0xffd257,
  brass: 0xc9964a,
  brassHi: 0xf6dc9c,
  brassLo: 0x5c3a1b,
  /** Text: warm white, and ash for the second line. */
  text: 0xfff3e0,
  ash: 0xcfb9d4,
  /** Dark words on hot metal. */
  char: 0x34100f,
} as const;

/** Gate colours by kind. */
export const GATE_COLORS = {
  fast: 0xff7a1a,
  slow: 0x2ea8ff,
  normal: 0xffffff,
  mini: 0x3dff8b,
  big: 0x3dff8b,
  flip: 0xc35bff,
  unflip: 0x7dffb0,
} as const;

type G = Phaser.GameObjects.Graphics;

function poly(g: G, pts: number[][]): void {
  g.beginPath();
  g.moveTo(pts[0]![0]!, pts[0]![1]!);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i]![0]!, pts[i]![1]!);
  g.closePath();
}

function star(cx: number, cy: number, r: number, inner: number, n: number, rot = -Math.PI / 2): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i < n * 2; i++) {
    const rr = i % 2 === 0 ? r : r * inner;
    const a = rot + (i * Math.PI) / n;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

function ngon(cx: number, cy: number, r: number, n: number, rot = -Math.PI / 2): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i * 2 * Math.PI) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

/** Spark shapes: drawn white with a dark rim so they read on bright gradients. 80×80, centre 40. */
const SHAPE_DRAW: ((g: G, fill: boolean) => void)[] = [
  (g, f) => (f ? g.fillCircle(40, 40, 21) : g.strokeCircle(40, 40, 21)),
  (g, f) => {
    poly(g, [[40, 13], [66, 40], [40, 67], [14, 40]]);
    if (f) g.fillPath();
    else g.strokePath();
  },
  (g, f) => {
    poly(g, star(40, 42, 28, 0.48, 5));
    if (f) g.fillPath();
    else g.strokePath();
  },
  (g, f) => {
    poly(g, [[40, 10], [64, 64], [40, 52], [16, 64]]);
    if (f) g.fillPath();
    else g.strokePath();
  },
  (g, f) => {
    poly(g, ngon(40, 40, 24, 6, 0));
    if (f) g.fillPath();
    else g.strokePath();
  },
  (g, f) => {
    poly(g, [[33, 12], [47, 12], [47, 33], [68, 33], [68, 47], [47, 47], [47, 68], [33, 68], [33, 47], [12, 47], [12, 33], [33, 33]]);
    if (f) g.fillPath();
    else g.strokePath();
  },
  (g, f) => {
    if (f) {
      g.fillCircle(40, 40, 24);
    } else g.strokeCircle(40, 40, 24);
  },
  (g, f) => {
    poly(g, [[40, 12], [58, 38], [52, 60], [40, 68], [28, 60], [22, 38]]);
    if (f) g.fillPath();
    else g.strokePath();
  },
];

function sparkRecipe(i: number): TextureRecipe {
  return {
    key: `spark-${i}`,
    width: 80,
    height: 80,
    draw(g) {
      g.lineStyle(10, PALETTE.ink, 0.85);
      SHAPE_DRAW[i]!(g, false);
      g.fillStyle(0xffffff, 1);
      SHAPE_DRAW[i]!(g, true);
      if (i === 6) {
        // ring: punch a dark core
        g.fillStyle(PALETTE.ink, 0.9).fillCircle(40, 40, 11);
        g.fillStyle(0xffffff, 1).fillCircle(40, 40, 6);
      }
      g.fillStyle(0xffffff, 0.0);
    },
  };
}

function ghostIcon(g: G): void {
  g.fillStyle(0xffffff, 1).fillCircle(36, 31, 24).fillRect(12, 31, 48, 20);
  g.fillTriangle(12, 50, 28, 50, 16, 65).fillTriangle(26, 50, 46, 50, 36, 65).fillTriangle(44, 50, 60, 50, 56, 65);
  g.fillStyle(PALETTE.ink, 1).fillEllipse(27, 32, 9, 13).fillEllipse(45, 32, 9, 13);
}

export const TEXTURES: readonly TextureRecipe[] = [
  ...Array.from({ length: 8 }, (_, i) => sparkRecipe(i)),
  {
    key: 'shard',
    width: 28,
    height: 20,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillTriangle(0, 20, 28, 12, 9, 0);
    },
  },
  {
    key: 'gem',
    width: 64,
    height: 64,
    draw(g) {
      const pts = [[32, 4], [56, 24], [32, 60], [8, 24]];
      g.lineStyle(8, PALETTE.ink, 0.9);
      poly(g, pts);
      g.strokePath();
      g.fillStyle(PALETTE.gemDeep, 1);
      poly(g, pts);
      g.fillPath();
      g.fillStyle(PALETTE.gem, 1);
      poly(g, [[32, 4], [56, 24], [32, 30], [8, 24]]);
      g.fillPath();
      g.fillStyle(0xffffff, 0.85);
      poly(g, [[32, 4], [44, 14], [32, 24], [20, 14]]);
      g.fillPath();
      g.fillStyle(0xffffff, 0.35);
      poly(g, [[32, 30], [56, 24], [32, 60]]);
      g.fillPath();
    },
  },
  {
    key: 'gem-empty',
    width: 64,
    height: 64,
    draw(g) {
      const pts = [[32, 6], [54, 24], [32, 58], [10, 24]];
      g.fillStyle(PALETTE.ink, 0.45);
      poly(g, pts);
      g.fillPath();
      g.lineStyle(5, 0xffffff, 0.7);
      poly(g, pts);
      g.strokePath();
    },
  },
  {
    // Gate band: white chevrons on a translucent strip, tinted per gate kind.
    key: 'gate-band',
    width: 256,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 0.28).fillRect(0, 10, 256, 52);
      g.fillStyle(0xffffff, 1).fillRect(0, 8, 256, 6).fillRect(0, 58, 256, 6);
      for (let x = 0; x < 256; x += 64) {
        g.fillStyle(0xffffff, 0.8);
        poly(g, [[x + 14, 50], [x + 32, 22], [x + 50, 50], [x + 40, 50], [x + 32, 36], [x + 24, 50]]);
        g.fillPath();
      }
    },
  },
  {
    // Flip: chevrons both ways (controls swapped).
    key: 'gate-band-flip',
    width: 256,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 0.3).fillRect(0, 10, 256, 52);
      g.fillStyle(0xffffff, 1).fillRect(0, 8, 256, 6).fillRect(0, 58, 256, 6);
      for (let x = 0; x < 256; x += 64) {
        g.fillStyle(0xffffff, 0.85);
        poly(g, [[x + 8, 36], [x + 22, 22], [x + 22, 50]]);
        g.fillPath();
        poly(g, [[x + 56, 36], [x + 42, 22], [x + 42, 50]]);
        g.fillPath();
      }
    },
  },
  {
    // Back to normal controls: plain, calm bars (no arrows).
    key: 'gate-band-plain',
    width: 256,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 0.22).fillRect(0, 10, 256, 52);
      g.fillStyle(0xffffff, 1).fillRect(0, 8, 256, 6).fillRect(0, 58, 256, 6);
      for (let x = 0; x < 256; x += 32) g.fillStyle(0xffffff, 0.85).fillRect(x + 8, 28, 16, 16);
    },
  },
  {
    key: 'finish-band',
    width: 128,
    height: 64,
    draw(g) {
      for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) g.fillStyle((x + y) % 2 ? 0xffffff : PALETTE.ink, 1).fillRect(x * 16, 16 + y * 16, 16, 16);
      g.fillStyle(0xffffff, 1).fillRect(0, 8, 128, 6).fillRect(0, 50, 128, 6);
    },
  },
  {
    key: 'bar-cap',
    width: 40,
    height: 40,
    draw(g) {
      g.fillStyle(PALETTE.ink, 1).fillCircle(20, 20, 18);
      g.lineStyle(5, 0xffffff, 1).strokeCircle(20, 20, 14);
    },
  },
  {
    key: 'bar-mid',
    width: 8,
    height: 40,
    draw(g) {
      g.fillStyle(PALETTE.ink, 1).fillRect(0, 2, 8, 36);
      g.fillStyle(0xffffff, 1).fillRect(0, 3.5, 8, 5).fillRect(0, 31.5, 8, 5);
    },
  },
  {
    key: 'bg-diamond',
    width: 300,
    height: 300,
    draw(g) {
      g.lineStyle(14, 0xffffff, 1);
      poly(g, [[150, 10], [290, 150], [150, 290], [10, 150]]);
      g.strokePath();
    },
  },
  {
    key: 'bg-ring',
    width: 300,
    height: 300,
    draw(g) {
      g.lineStyle(12, 0xffffff, 1).strokeCircle(150, 150, 138);
      g.lineStyle(5, 0xffffff, 1).strokeCircle(150, 150, 104);
    },
  },
  {
    key: 'ring-burst',
    width: 256,
    height: 256,
    draw(g) {
      g.lineStyle(18, 0xffffff, 1).strokeCircle(128, 128, 116);
    },
  },
  {
    key: 'confetti',
    width: 16,
    height: 10,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRect(0, 0, 16, 10);
    },
  },
  // Menu icons, 72×72, white (tinted by the button).
  {
    key: 'ic-levels',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) g.fillRoundedRect(8 + c * 20, 8 + r * 20, 16, 16, 4);
    },
  },
  {
    key: 'ic-endless',
    width: 72,
    height: 72,
    draw(g) {
      g.lineStyle(9, 0xffffff, 1);
      g.strokeCircle(22, 36, 13);
      g.strokeCircle(50, 36, 13);
    },
  },
  {
    key: 'ic-dive',
    width: 72,
    height: 72,
    draw(g) {
      // A spark above two chevrons pointing down.
      g.fillStyle(0xffffff, 1).fillCircle(36, 13, 8);
      g.lineStyle(9, 0xffffff, 1);
      g.lineBetween(14, 28, 36, 46).lineBetween(36, 46, 58, 28);
      g.lineBetween(14, 46, 36, 64).lineBetween(36, 64, 58, 46);
    },
  },
  {
    key: 'ic-daily',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRoundedRect(8, 14, 56, 50, 8);
      g.fillStyle(PALETTE.ink, 1).fillRect(14, 28, 44, 30);
      g.fillStyle(0xffffff, 1).fillRect(18, 6, 8, 16).fillRect(46, 6, 8, 16);
      poly(g, star(36, 44, 12, 0.45, 5));
      g.fillPath();
    },
  },
  {
    key: 'ic-skins',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1);
      poly(g, star(36, 38, 30, 0.45, 4, -Math.PI / 2));
      g.fillPath();
      g.fillCircle(60, 12, 6).fillCircle(12, 60, 5);
    },
  },
  {
    // A clipboard with a tick (daily quests).
    key: 'ic-quests',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRoundedRect(12, 10, 48, 58, 8);
      g.fillStyle(PALETTE.ink, 1).fillRoundedRect(18, 18, 36, 44, 4);
      g.fillStyle(0xffffff, 1).fillRoundedRect(24, 4, 24, 12, 4);
      g.lineStyle(7, 0xffffff, 1);
      g.lineBetween(24, 40, 33, 49).lineBetween(33, 49, 49, 29);
    },
  },
  {
    key: 'ic-rank',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1);
      poly(g, [[10, 30], [36, 12], [62, 30], [62, 42], [36, 24], [10, 42]]);
      g.fillPath();
      poly(g, [[10, 52], [36, 34], [62, 52], [62, 64], [36, 46], [10, 64]]);
      g.fillPath();
    },
  },
  {
    key: 'ic-crown',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1);
      poly(g, [[8, 58], [8, 22], [24, 38], [36, 12], [48, 38], [64, 22], [64, 58]]);
      g.fillPath();
    },
  },
  {
    // A struck gold star: every point is folded, one side lit and one in shade.
    key: 'star-on',
    width: 96,
    height: 96,
    draw(g) {
      g.fillStyle(PALETTE.ink, 0.9);
      poly(g, star(48, 53, 46, 0.5, 5));
      g.fillPath();
      const pts = star(48, 49, 40, 0.48, 5);
      for (let i = 0; i < 10; i++) {
        const p = pts[i]!;
        const q = pts[(i + 1) % 10]!;
        g.fillStyle(i % 2 ? 0xffe48f : 0xf59a28, 1).fillTriangle(48, 49, p[0]!, p[1]!, q[0]!, q[1]!);
      }
      g.fillStyle(0xfff6d0, 1).fillTriangle(48, 49, pts[9]![0]!, pts[9]![1]!, pts[0]![0]!, pts[0]![1]!);
    },
  },
  {
    key: 'star-off',
    width: 96,
    height: 96,
    draw(g) {
      g.fillStyle(0xf2cdb0, 0.2);
      poly(g, star(48, 53, 41, 0.5, 5));
      g.fillPath();
      g.fillStyle(0x120420, 0.78);
      poly(g, star(48, 49, 41, 0.5, 5));
      g.fillPath();
    },
  },
  // Power-ups, 96×96, white with cut-outs (tinted where they are used).
  {
    key: 'pw-shield',
    width: 96,
    height: 96,
    draw(g) {
      const half = [[48, 10], [80, 22], [78, 52], [66, 74], [48, 88], [30, 74], [18, 52], [16, 22]];
      g.fillStyle(0xffffff, 1);
      poly(g, half);
      g.fillPath();
      g.fillStyle(PALETTE.ink, 1);
      poly(g, half.map(([x, y]) => [48 + (x! - 48) * 0.72, 47 + (y! - 47) * 0.72]));
      g.fillPath();
      g.fillStyle(0xffffff, 1);
      poly(g, star(48, 47, 19, 0.4, 4));
      g.fillPath();
    },
  },
  {
    key: 'pw-magnet',
    width: 96,
    height: 96,
    draw(g) {
      g.lineStyle(22, 0xffffff, 1);
      g.beginPath();
      g.arc(48, 46, 25, Math.PI, 0, false);
      g.strokePath();
      g.fillStyle(0xffffff, 1).fillRect(12, 44, 22, 18).fillRect(62, 44, 22, 18);
      g.fillStyle(0xffffff, 1).fillRect(12, 68, 22, 16).fillRect(62, 68, 22, 16);
    },
  },
  {
    key: 'pw-slow',
    width: 96,
    height: 96,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRoundedRect(18, 8, 60, 11, 4).fillRoundedRect(18, 77, 60, 11, 4);
      poly(g, [[26, 22], [70, 22], [68, 34], [52, 48], [68, 62], [70, 74], [26, 74], [28, 62], [44, 48], [28, 34]]);
      g.fillPath();
      g.fillStyle(PALETTE.ink, 1);
      poly(g, [[34, 27], [62, 27], [60, 32], [36, 32]]);
      g.fillPath();
      poly(g, [[48, 53], [60, 65], [48, 61], [36, 65]]);
      g.fillPath();
    },
  },
  {
    // Weekly gifts: a tied box.
    key: 'ic-gift',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRect(12, 36, 48, 28).fillRect(8, 22, 56, 12);
      g.lineStyle(6, 0xffffff, 1).strokeEllipse(26, 15, 18, 12).strokeEllipse(46, 15, 18, 12);
      g.fillStyle(PALETTE.ink, 1).fillRect(32, 36, 8, 28).fillRect(32, 24, 8, 9);
    },
  },
  {
    // The ghost: a hooded wisp with a torn hem (render/GhostView.ts draws it in the shaft).
    key: 'ic-ghost',
    width: 72,
    height: 72,
    draw(g) {
      ghostIcon(g);
    },
  },
  {
    key: 'ic-ghost-off',
    width: 72,
    height: 72,
    draw(g) {
      ghostIcon(g);
      g.lineStyle(15, PALETTE.ink, 1).lineBetween(12, 62, 60, 10);
      g.lineStyle(7, 0xffffff, 1).lineBetween(12, 62, 60, 10);
    },
  },
  {
    // A dare: two paper flags on a string.
    key: 'ic-flag',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRect(4, 14, 64, 6);
      g.fillTriangle(8, 20, 34, 20, 21, 58).fillTriangle(38, 20, 64, 20, 51, 58);
    },
  },
  {
    key: 'ic-tick',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1);
      poly(g, [[8, 38], [20, 26], [31, 38], [54, 12], [66, 22], [32, 60]]);
      g.fillPath();
    },
  },
  {
    key: 'ic-lock',
    width: 72,
    height: 72,
    draw(g) {
      g.lineStyle(9, 0xffffff, 1);
      g.beginPath();
      g.arc(36, 30, 14, Math.PI, 0, false);
      g.strokePath();
      g.fillStyle(0xffffff, 1).fillRoundedRect(14, 30, 44, 34, 8);
      g.fillStyle(PALETTE.ink, 1).fillCircle(36, 46, 5);
    },
  },
  {
    key: 'ic-ad',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRoundedRect(4, 14, 64, 44, 10);
      g.fillStyle(PALETTE.ink, 1).fillTriangle(28, 24, 28, 48, 48, 36);
    },
  },
  {
    key: 'ic-back',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1);
      poly(g, [[12, 36], [38, 12], [38, 26], [62, 26], [62, 46], [38, 46], [38, 60]]);
      g.fillPath();
    },
  },
  {
    // online ranking: a globe
    key: 'ic-globe',
    width: 72,
    height: 72,
    draw(g) {
      g.lineStyle(6, 0xffffff, 1);
      g.strokeCircle(36, 36, 26);
      g.strokeEllipse(36, 36, 24, 52);
      g.lineBetween(10, 36, 62, 36);
      g.lineStyle(5, 0xffffff, 1);
      g.lineBetween(15, 22, 57, 22);
      g.lineBetween(15, 50, 57, 50);
    },
  },
  {
    // The live race: two sparks climbing side by side.
    key: 'ic-versus',
    width: 72,
    height: 72,
    draw(g) {
      g.lineStyle(7, 0xffffff, 1);
      for (const s of [-1, 1]) {
        const x = 36 + s * 17;
        g.beginPath();
        g.moveTo(x, 66);
        g.lineTo(x - s * 9, 54);
        g.lineTo(x + s * 5, 41);
        g.lineTo(x, 32);
        g.strokePath();
      }
      g.fillStyle(0xffffff, 1);
      poly(g, star(19, 19, 15, 0.45, 4));
      g.fillPath();
      poly(g, star(53, 19, 15, 0.45, 4));
      g.fillPath();
    },
  },
  {
    // Another name: a die.
    key: 'ic-dice',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRoundedRect(10, 10, 52, 52, 12);
      g.fillStyle(PALETTE.ink, 1);
      for (const [x, y] of [[24, 24], [48, 24], [36, 36], [24, 48], [48, 48]] as const) g.fillCircle(x, y, 5.5);
    },
  },
  {
    // The computer: a tin head with two eyes and an aerial.
    key: 'ic-cpu',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillRoundedRect(10, 24, 52, 38, 10).fillRect(33, 10, 6, 16).fillCircle(36, 10, 7);
      g.fillRect(3, 36, 5, 14).fillRect(64, 36, 5, 14);
      g.fillStyle(PALETTE.ink, 1).fillCircle(25, 40, 6).fillCircle(47, 40, 6).fillRect(26, 51, 20, 5);
    },
  },
  {
    // A friend's room: two people.
    key: 'ic-friends',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1).fillCircle(24, 24, 12).fillCircle(50, 28, 10);
      g.fillRoundedRect(6, 40, 36, 22, { tl: 16, tr: 16, bl: 4, br: 4 }).fillRoundedRect(46, 42, 22, 20, { tl: 6, tr: 12, bl: 2, br: 4 });
    },
  },
  {
    // A room's key.
    key: 'ic-key',
    width: 72,
    height: 72,
    draw(g) {
      g.lineStyle(9, 0xffffff, 1).strokeCircle(22, 26, 13);
      g.lineBetween(31, 35, 62, 62).lineBetween(50, 52, 58, 43).lineBetween(41, 44, 47, 37);
    },
  },
  {
    // The code pad's delete key.
    key: 'ic-del',
    width: 72,
    height: 72,
    draw(g) {
      g.fillStyle(0xffffff, 1);
      poly(g, [[4, 36], [24, 14], [68, 14], [68, 58], [24, 58]]);
      g.fillPath();
      g.lineStyle(7, PALETTE.ink, 1).lineBetween(34, 26, 54, 46).lineBetween(54, 26, 34, 46);
    },
  },
  {
    key: 'finger',
    width: 120,
    height: 120,
    draw(g) {
      g.lineStyle(6, 0xffffff, 0.6).strokeCircle(60, 60, 54);
      g.fillStyle(0xffffff, 0.95).fillCircle(60, 60, 30);
      g.fillStyle(PALETTE.ink, 0.25).fillCircle(60, 60, 18);
    },
  },
];
