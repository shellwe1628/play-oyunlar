/**
 * What the game's screens are made of: a fireworks maker's bench at night. Four materials, each
 * painted once per size into a texture (Canvas 2D), never per frame:
 *   hot     an ingot that glows from inside: the thing to press, and only that
 *   paper   rolled firework paper in powder-dark plum: buttons, cards and tags at rest
 *   label   a flat sheet with scooped corners and one printed rule: panels
 *   brass   the fittings: rims, caps, rivets
 * `sparkSkin` hands the same materials to core's widgets (theme `skin`).
 */
import { type Skin, type SkinPart } from '@oyun/core';
import type Phaser from 'phaser';
import { HEAT } from '../textures';
import { sparksOf } from './sparks';

export const rgba = (c: number, a = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

export function mixColor(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Texture px per layout px: phones are denser than the 720 px layout. */
const SCALE = 1.5;
/** Room around a piece for its shadow or glow. */
const PAD = 26;

/** Small repeatable noise source: the same grain on every start and in every screenshot. */
export function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let grainTile: HTMLCanvasElement | null = null;
/** Black-powder grain: fine dark and light flecks on a tile. */
export function grain(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha: number): void {
  if (!grainTile) {
    grainTile = document.createElement('canvas');
    grainTile.width = grainTile.height = 160;
    const g = grainTile.getContext('2d')!;
    const r = noise(71);
    for (let i = 0; i < 2600; i++) {
      const s = r() < 0.12 ? 2 : 1;
      g.fillStyle = r() < 0.58 ? `rgba(6,0,14,${0.35 + r() * 0.5})` : `rgba(255,226,200,${0.12 + r() * 0.35})`;
      g.fillRect(Math.floor(r() * 160), Math.floor(r() * 160), s, s);
    }
  }
  const p = c.createPattern(grainTile, 'repeat');
  if (!p) return;
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle = p;
  c.fillRect(x, y, w, h);
  c.restore();
}

export function rounded(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.roundRect(x, y, w, h, k);
}

/** A printed label: a rectangle whose corners are scooped out. */
export function scooped(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.arc(x + w, y, r, Math.PI, Math.PI / 2, true);
  c.lineTo(x + w, y + h - r);
  c.arc(x + w, y + h, r, -Math.PI / 2, Math.PI, true);
  c.lineTo(x + r, y + h);
  c.arc(x, y + h, r, 0, -Math.PI / 2, true);
  c.lineTo(x, y + r);
  c.arc(x, y, r, Math.PI / 2, 0, true);
  c.closePath();
}

type Stops = readonly (readonly [number, string])[];
function down(c: CanvasRenderingContext2D, y0: number, y1: number, stops: Stops): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [k, col] of stops) g.addColorStop(k, col);
  return g;
}

/** Is this the colour of something hot (gold, orange)? Hot fills glow, everything else is matte. */
export function isHot(fill: number): boolean {
  const r = (fill >> 16) & 255;
  const g = (fill >> 8) & 255;
  const b = fill & 255;
  return r > 200 && g > 90 && b < 130 && r - b > 110;
}

/** Light along a hot tube lying on its side: lit above the middle, dark where it turns under. */
const TUBE_LIGHT: Stops = [
  [0, rgba(0xffe9ae)],
  [0.1, rgba(0xffd062)],
  [0.42, rgba(0xffa22e)],
  [0.74, rgba(0xf46a1b)],
  [1, rgba(0xb2350f)],
];

/** The paper band wrapped round each end of a tube, printed with two gold rules. */
function collar(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ink: number, rule: number): void {
  c.fillStyle = down(c, y, y + h, [
    [0, rgba(mixColor(ink, 0xffffff, 0.34))],
    [0.14, rgba(mixColor(ink, 0xffffff, 0.16))],
    [0.55, rgba(ink)],
    [1, rgba(mixColor(ink, 0x000000, 0.5))],
  ]);
  rounded(c, x, y, w, h, 5);
  c.fill();
  c.fillStyle = down(c, y, y + h, [
    [0, rgba(mixColor(rule, 0xffffff, 0.45))],
    [0.5, rgba(rule)],
    [1, rgba(mixColor(rule, 0x000000, 0.55))],
  ]);
  c.fillRect(x + w * 0.24, y + 1, Math.max(1.5, w * 0.12), h - 2);
  c.fillRect(x + w * 0.62, y + 1, Math.max(1.5, w * 0.12), h - 2);
}

/** A tube on its side: hot (glowing ingot) or paper (matte), a wrapped collar at each end. */
function tube(c: CanvasRenderingContext2D, w: number, h: number, fill: number, hot: boolean): void {
  const cw = Math.min(20, Math.max(10, w * 0.055));
  const r = Math.min(9, h * 0.16);
  if (hot) {
    c.fillStyle = down(c, 1, h - 1, TUBE_LIGHT);
    rounded(c, 2, 2, w - 4, h - 4, r);
    c.fill();
    c.save();
    c.clip();
    // Hottest in the middle; forge scale darkens the ends.
    const g = c.createRadialGradient(w / 2, h * 0.42, 4, w / 2, h * 0.42, w * 0.55);
    g.addColorStop(0, 'rgba(255,240,170,0.75)');
    g.addColorStop(0.45, 'rgba(255,214,110,0.2)');
    g.addColorStop(1, 'rgba(150,30,6,0.42)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const rnd = noise(Math.round(w * 7 + h));
    for (let i = 0; i < w * 0.16; i++) {
      const side = rnd() < 0.5 ? rnd() * 0.3 : 1 - rnd() * 0.3;
      c.fillStyle = `rgba(96,18,8,${0.1 + rnd() * 0.22})`;
      c.beginPath();
      c.ellipse(side * w, rnd() * h, 1 + rnd() * 5, 0.8 + rnd() * 1.6, rnd() * 3, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = 'rgba(255,255,235,0.55)';
    c.fillRect(cw, 5, w - cw * 2, 2.5);
    c.restore();
  } else {
    c.fillStyle = down(c, 1, h - 1, [
      [0, rgba(mixColor(fill, 0xffe2c4, 0.36))],
      [0.09, rgba(mixColor(fill, 0xffd9c0, 0.17))],
      [0.4, rgba(mixColor(fill, 0xffd9c0, 0.06))],
      [0.72, rgba(mixColor(fill, 0x08000f, 0.2))],
      [1, rgba(mixColor(fill, 0x08000f, 0.58))],
    ]);
    rounded(c, 2, 2, w - 4, h - 4, r);
    c.fill();
    c.save();
    c.clip();
    grain(c, 0, 0, w, h, 0.3);
    // The seam of the rolled sheet, wound round the tube.
    c.strokeStyle = 'rgba(255,220,200,0.07)';
    c.lineWidth = 1.5;
    for (let x = -h; x < w + h; x += 46) {
      c.beginPath();
      c.moveTo(x, h);
      c.lineTo(x + h * 0.7, 0);
      c.stroke();
    }
    c.restore();
  }
  const ink = hot ? 0x4a1230 : mixColor(fill, 0x0c0216, 0.35);
  const rule = hot ? HEAT.gold : HEAT.brass;
  collar(c, 0, 0, cw, h, ink, rule);
  collar(c, w - cw, 0, cw, h, ink, rule);
}

/** Square fittings (icon buttons): a dark tin lid in a brass rim. */
function lid(c: CanvasRenderingContext2D, w: number, h: number, fill: number, hot: boolean): void {
  const r = Math.min(w, h) * 0.32;
  c.fillStyle = down(c, 0, h, [
    [0, rgba(HEAT.brassHi)],
    [0.3, rgba(HEAT.brass)],
    [1, rgba(HEAT.brassLo)],
  ]);
  rounded(c, 0, 0, w, h, r);
  c.fill();
  const t = 3.5;
  c.fillStyle = hot
    ? down(c, 0, h, TUBE_LIGHT)
    : down(c, 0, h, [
        [0, rgba(mixColor(fill, 0x08000f, 0.42))],
        [0.3, rgba(mixColor(fill, 0x08000f, 0.12))],
        [1, rgba(mixColor(fill, 0xffd9c0, 0.1))],
      ]);
  rounded(c, t, t, w - 2 * t, h - 2 * t, r - t);
  c.fill();
  c.save();
  c.clip();
  if (!hot) grain(c, 0, 0, w, h, 0.28);
  // the lid is dished: its top edge throws a shadow inside
  c.strokeStyle = 'rgba(6,0,14,0.5)';
  c.lineWidth = 6;
  rounded(c, t - 2, t - 1, w - 2 * t + 4, h - 2 * t + 8, r);
  c.stroke();
  c.restore();
}

/** A flat printed sheet: panels. */
function sheet(c: CanvasRenderingContext2D, w: number, h: number, fill: number): void {
  const r = Math.min(20, h * 0.18);
  c.save();
  c.shadowColor = 'rgba(8,0,16,0.75)';
  c.shadowBlur = 22 * SCALE;
  c.shadowOffsetY = 9 * SCALE;
  scooped(c, 0, 0, w, h, r);
  c.fillStyle = rgba(fill);
  c.fill();
  c.restore();
  c.save();
  scooped(c, 0, 0, w, h, r);
  c.clip();
  c.fillStyle = down(c, 0, h, [
    [0, 'rgba(255,206,170,0.13)'],
    [0.22, 'rgba(255,206,170,0.02)'],
    [0.7, 'rgba(8,0,16,0.04)'],
    [1, 'rgba(8,0,16,0.3)'],
  ]);
  c.fillRect(0, 0, w, h);
  grain(c, 0, 0, w, h, 0.22);
  c.fillStyle = 'rgba(255,226,196,0.3)';
  c.fillRect(0, 0, w, 1.5);
  c.restore();
  if (h > 90 && w > 90) {
    c.strokeStyle = rgba(HEAT.brass, 0.42);
    c.lineWidth = 1.5;
    scooped(c, 9, 9, w - 18, h - 18, r);
    c.stroke();
  }
}

/** A groove: progress tracks and wells. */
function groove(c: CanvasRenderingContext2D, w: number, h: number): void {
  const r = Math.min(h / 2, 14);
  c.fillStyle = 'rgba(8,1,18,0.72)';
  rounded(c, 0, 0, w, h, r);
  c.fill();
  c.save();
  c.clip();
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.lineWidth = 7;
  rounded(c, -2, -1, w + 4, h + 8, r);
  c.stroke();
  c.restore();
  c.fillStyle = 'rgba(255,214,180,0.16)';
  rounded(c, r, h - 1, w - 2 * r, 1.5, 0.7);
  c.fill();
}

const isLid = (w: number, h: number): boolean => w / h < 1.3 && w < 130;

function paint(c: CanvasRenderingContext2D, w: number, h: number, fill: number, part: SkinPart): void {
  const hot = isHot(fill);
  if (part === 'panel') sheet(c, w, h, fill);
  else if (part === 'track') groove(c, w, h);
  else if (part === 'side') {
    // Under the face: what the piece throws on the bench. Hot things light it, cold ones shade it.
    c.save();
    c.shadowColor = hot ? 'rgba(255,120,24,0.85)' : 'rgba(8,0,16,0.7)';
    c.shadowBlur = (hot ? 24 : 12) * SCALE;
    c.shadowOffsetY = hot ? 0 : 5 * SCALE;
    c.fillStyle = hot ? rgba(0x7c1f0c) : rgba(mixColor(fill, 0x08000f, 0.7));
    rounded(c, 1, 0, w - 2, h, isLid(w, h) ? Math.min(w, h) * 0.32 : Math.min(9, h * 0.16));
    c.fill();
    c.restore();
  } else if (isLid(w, h)) lid(c, w, h, fill, hot);
  else tube(c, w, h, fill, hot);
}

/** Core's widgets in the same materials; a press strikes sparks off the piece. */
export const sparkSkin: Skin = {
  pad: PAD,
  paint,
  press(scene, x, y, w, h, fill) {
    strike(scene, x, y, w, h, isHot(fill));
  },
};

/** Sparks off both ends of a pressed piece; more off a hot one. */
export function strike(scene: Phaser.Scene, x: number, y: number, w: number, h: number, hot: boolean): void {
  const s = sparksOf(scene);
  const n = hot ? 9 : 4;
  for (const side of [-1, 1]) s.burst(x + side * w * 0.46, y + h * 0.2, n, { speed: hot ? 460 : 300, angle: side > 0 ? -0.5 : Math.PI + 0.5, spread: 1.1 });
}

export type Piece = 'hot' | 'paper' | 'lid' | 'hotlid' | 'label' | 'groove';

/** Paint once, reuse: any canvas art by key, at the materials' texture scale. */
export function art(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, pad = PAD): string {
  if (scene.textures.exists(key)) return key;
  const t = scene.textures.createCanvas(key, Math.ceil((w + pad * 2) * SCALE), Math.ceil((h + pad * 2) * SCALE));
  if (!t) return '__WHITE';
  const c = t.context;
  c.scale(SCALE, SCALE);
  c.translate(pad, pad);
  draw(c);
  t.refresh();
  return key;
}

/** An image of `art`, centred on (x, y) at layout size. */
export function artImage(scene: Phaser.Scene, x: number, y: number, key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, pad = PAD): Phaser.GameObjects.Image {
  return scene.add.image(x, y, art(scene, key, w, h, draw, pad)).setScale(1 / SCALE);
}

/** Texture key of a piece with its shadow or glow. */
export function pieceKey(scene: Phaser.Scene, w: number, h: number, piece: Piece, fill: number = HEAT.paper): string {
  const W = Math.round(w);
  const H = Math.round(h);
  return art(scene, `piece:${piece}:${W}x${H}:${fill.toString(16)}`, W, H, (c) => {
    const f = piece === 'hot' || piece === 'hotlid' ? HEAT.ember : fill;
    if (piece === 'label') return sheet(c, W, H, f);
    if (piece === 'groove') return groove(c, W, H);
    paintShadow(c, W, H, piece);
    if (piece === 'lid' || piece === 'hotlid') lid(c, W, H, f, piece === 'hotlid');
    else tube(c, W, H, f, piece === 'hot');
  });
}

function paintShadow(c: CanvasRenderingContext2D, w: number, h: number, piece: Piece): void {
  const hot = piece === 'hot' || piece === 'hotlid';
  c.save();
  c.shadowColor = hot ? 'rgba(255,120,24,0.9)' : 'rgba(8,0,16,0.75)';
  c.shadowBlur = (hot ? 22 : 11) * SCALE;
  c.shadowOffsetY = hot ? 0 : 5 * SCALE;
  c.fillStyle = hot ? rgba(0x7c1f0c) : rgba(0x0c0216);
  rounded(c, 2, hot ? 1 : 5, w - 4, h - 3, piece === 'lid' || piece === 'hotlid' ? Math.min(w, h) * 0.32 : Math.min(9, h * 0.16));
  c.fill();
  c.restore();
}

export function piece(scene: Phaser.Scene, x: number, y: number, w: number, h: number, kind: Piece, fill: number = HEAT.paper): Phaser.GameObjects.Image {
  return scene.add.image(x, y, pieceKey(scene, w, h, kind, fill)).setScale(1 / SCALE);
}

/** Firework paper of the five worlds: one printed sheet each, two inks on a dyed ground. */
export const WORLD_PAPER: readonly { ground: number; print: number; ink: number }[] = [
  { ground: 0xb93a1c, print: 0xffbf4d, ink: 0xffe0a0 },
  { ground: 0x1d6f86, print: 0x8fe3e6, ink: 0xc8f6f2 },
  { ground: 0x4c7a2a, print: 0xd2e67a, ink: 0xe9f5b4 },
  { ground: 0x56339c, print: 0xc5a2ff, ink: 0xe2d2ff },
  { ground: 0xa3305f, print: 0xffa6bd, ink: 0xffd2dc },
];

/** A world's printed paper: rows of bursting shells on the dyed ground, a zigzag rule top and bottom. */
export function printedPaper(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, world: number, dim = false): void {
  const p = WORLD_PAPER[world - 1] ?? WORLD_PAPER[0]!;
  const ground = dim ? mixColor(mixColor(p.ground, 0x3a2a4a, 0.62), 0x0c0216, 0.32) : p.ground;
  const print = dim ? mixColor(p.print, 0x3a2a4a, 0.72) : p.print;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = down(c, y, y + h, [
    [0, rgba(mixColor(ground, 0xffffff, 0.2))],
    [0.2, rgba(ground)],
    [0.7, rgba(mixColor(ground, 0x08000f, 0.22))],
    [1, rgba(mixColor(ground, 0x08000f, 0.55))],
  ]);
  c.fillRect(x, y, w, h);
  const rnd = noise(world * 131 + 7);
  c.strokeStyle = rgba(print, dim ? 0.3 : 0.5);
  c.lineCap = 'round';
  const step = 46;
  for (let j = 0; j * step * 0.8 < h + step; j++) {
    for (let i = 0; i * step < w + step; i++) {
      const cx = x + i * step + (j % 2) * step * 0.5;
      const cy = y + j * step * 0.8;
      burst(c, cx, cy, 6 + rnd() * 9, world, rnd() * 0.6);
    }
  }
  grain(c, x, y, w, h, 0.24);
  c.restore();
}

/** One printed shell; every world has its own kind (peony, crossette, palm, ring, whirl). */
function burst(c: CanvasRenderingContext2D, x: number, y: number, r: number, world: number, rot: number): void {
  const n = world === 2 ? 4 : world === 3 ? 6 : 8;
  c.lineWidth = 2;
  if (world === 4) {
    c.beginPath();
    c.arc(x, y, r * 0.95, 0, Math.PI * 2);
    c.stroke();
  }
  for (let k = 0; k < n; k++) {
    const a = rot + (k * 2 * Math.PI) / n;
    const x1 = x + Math.cos(a) * r;
    const y1 = y + Math.sin(a) * r;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * r * (world === 4 ? 1.3 : 0.35), y + Math.sin(a) * r * (world === 4 ? 1.3 : 0.35));
    if (world === 5) c.quadraticCurveTo(x + Math.cos(a + 0.7) * r * 0.8, y + Math.sin(a + 0.7) * r * 0.8, x1, y1);
    else if (world === 3) c.quadraticCurveTo(x1, y1 - r * 0.5, x1, y1 + r * 0.35);
    else c.lineTo(x + Math.cos(a) * r * (world === 4 ? 1.6 : 1), y + Math.sin(a) * r * (world === 4 ? 1.6 : 1));
    c.stroke();
    if (world === 2) {
      c.beginPath();
      c.moveTo(x1 - Math.sin(a) * r * 0.3, y1 + Math.cos(a) * r * 0.3);
      c.lineTo(x1 + Math.sin(a) * r * 0.3, y1 - Math.cos(a) * r * 0.3);
      c.stroke();
    }
  }
}
