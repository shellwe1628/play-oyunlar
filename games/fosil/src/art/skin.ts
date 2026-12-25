import { platePoints, shade, type OyunScene, type Skin, type SkinPart } from '@oyun/core';
import type Phaser from 'phaser';
import { PALETTE, ROCK, SKY } from '../textures';

/**
 * The dig's materials, painted on canvases at run time: rock with real relief, polished amber,
 * basalt, bone. Everything is lit from above; every painted piece is kept as a texture.
 */

type Ctx = CanvasRenderingContext2D;

/** Texture px per layout px. */
const DENSITY = 1.5;
/** Side of the relief tile, px (it repeats seamlessly). */
export const RELIEF = 256;
export const RELIEF_KEY = 'relief';

export const rgba = (c: number, a = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

/** Small deterministic random: a piece looks the same every time it is painted. */
export function seeded(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let relief: HTMLCanvasElement | null = null;

/**
 * Bare rock seen in raking light: tiling noise read as heights, each px lit by its slope.
 * Only black and white with alpha, so it gives relief to whatever colour lies under it.
 */
export function reliefCanvas(): HTMLCanvasElement {
  if (relief) return relief;
  const n = RELIEF;
  const h = new Float32Array(n * n);
  const r = seeded(7);
  // cell counts along x and y: wider than tall, so the rock reads as bedded (but not as wood)
  for (const [cx, cy, amp] of [[4, 6, 1], [9, 13, 0.6], [20, 26, 0.36], [44, 54, 0.2], [96, 104, 0.1]] as const) {
    const grid = Float32Array.from({ length: cx * cy }, () => r());
    const at = (i: number, j: number): number => grid[(j % cy) * cx + (i % cx)]!;
    for (let y = 0; y < n; y++) {
      const gy = (y / n) * cy;
      const j = Math.floor(gy);
      const fy = (gy - j) ** 2 * (3 - 2 * (gy - j));
      for (let x = 0; x < n; x++) {
        const gx = (x / n) * cx;
        const i = Math.floor(gx);
        const fx = (gx - i) ** 2 * (3 - 2 * (gx - i));
        const a = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
        const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
        h[y * n + x]! += (a + (b - a) * fy) * amp;
      }
    }
  }
  // break the smooth hills into ledges
  for (let k = 0; k < h.length; k++) h[k] = h[k]! * 0.45 + (Math.floor(h[k]! * 7) / 7) * 0.55;
  relief = document.createElement('canvas');
  relief.width = relief.height = n;
  const ctx = relief.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      const up = h[((y + n - 1) % n) * n + x]!;
      const left = h[y * n + ((x + n - 1) % n)]!;
      const lit = (h[k]! - up) * 5 + (h[k]! - left) * 2.4;
      const v = lit > 0 ? 255 : 0;
      img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = v;
      img.data[k * 4 + 3] = Math.min(255, Math.abs(lit) * (lit > 0 ? 210 : 330));
    }
  }
  ctx.putImageData(img, 0, 0);
  return relief;
}

/** Register the relief tile (once per game). */
export function ensureRelief(scene: Phaser.Scene): string {
  if (!scene.textures.exists(RELIEF_KEY)) scene.textures.addCanvas(RELIEF_KEY, reliefCanvas());
  return RELIEF_KEY;
}

export function rough(ctx: Ctx, w: number, h: number, alpha: number, shift = 0): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(-shift, -shift * 0.7);
  ctx.fillStyle = ctx.createPattern(reliefCanvas(), 'repeat')!;
  ctx.fillRect(-40, -40, w + 80 + shift, h + 80 + shift);
  ctx.restore();
}

/** The slab outline of every plate, its corners eased a little so it looks worn, not vector-cut. */
function outline(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const p = platePoints(x, y, w, h, Math.min(r, h * 0.34));
  ctx.beginPath();
  const last = p[p.length - 1]!;
  ctx.moveTo((last.x + p[0]!.x) / 2, (last.y + p[0]!.y) / 2);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    ctx.arcTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2, 5);
  });
  ctx.closePath();
}

export function vertical(ctx: Ctx, y0: number, y1: number, stops: readonly (readonly [number, string])[]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}

/** Lit top edge and shaded bottom edge, just inside the outline (call while clipped to it). */
function bevel(ctx: Ctx, w: number, h: number, r: number, light: string, dark: string, size = 5): void {
  ctx.save();
  ctx.lineWidth = size;
  ctx.strokeStyle = vertical(ctx, 0, h, [[0, light], [0.3, light.replace(/[\d.]+\)$/, '0)')], [0.7, dark.replace(/[\d.]+\)$/, '0)')], [1, dark]]);
  outline(ctx, 0, 0, w, h, r);
  ctx.stroke();
  ctx.restore();
}

/** A coiled ammonite, as the dark shape caught inside the amber. */
function ammonite(ctx: Ctx, x: number, y: number, r: number, turn: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  let px = 0;
  let py = 0;
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 4.6;
    const d = r * (i / 60) ** 1.25;
    const nx = Math.cos(a) * d;
    const ny = Math.sin(a) * d;
    if (i > 2) {
      ctx.lineWidth = Math.max(1, r * 0.3 * (i / 60));
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(nx, ny);
      ctx.stroke();
    }
    px = nx;
    py = ny;
  }
  ctx.restore();
}

/** A fern frond, the other thing resin likes to keep. */
function frond(ctx: Ctx, x: number, y: number, len: number, turn: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -len * 0.12, len, 0);
  ctx.stroke();
  ctx.lineWidth = 2.6;
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const l = len * 0.26 * Math.sin(Math.PI * (0.15 + t * 0.8));
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(len * t, -len * 0.06 * Math.sin(Math.PI * t));
      ctx.lineTo(len * t + l * 0.5, s * l);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Polished resin: light falls through it and pools at the bottom; things are caught inside. */
function amber(ctx: Ctx, w: number, h: number, fill: number, r: number): void {
  const rnd = seeded(w * 31 + h);
  ctx.save();
  outline(ctx, 0, 0, w, h, r);
  ctx.clip();
  ctx.fillStyle = vertical(ctx, 0, h, [[0, rgba(shade(fill, 0.12))], [0.42, rgba(fill)], [1, rgba(shade(fill, -0.16))]]);
  ctx.fillRect(0, 0, w, h);
  // the thick sides are darker than the middle
  const side = ctx.createLinearGradient(0, 0, w, 0);
  const deep = Math.min(0.3, 46 / w);
  side.addColorStop(0, 'rgba(150,62,6,0.6)');
  side.addColorStop(deep, 'rgba(150,62,6,0)');
  side.addColorStop(1 - deep, 'rgba(150,62,6,0)');
  side.addColorStop(1, 'rgba(150,62,6,0.6)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, w, h);
  // light pooled at the bottom
  ctx.save();
  ctx.translate(w * 0.56, h * 1.02);
  ctx.scale(w * 0.5, h * 0.62);
  const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  pool.addColorStop(0, 'rgba(255,236,150,0.85)');
  pool.addColorStop(1, 'rgba(255,226,130,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  // what the resin caught, at the ends, where no word stands
  const dark = 'rgba(96,38,4,0.34)';
  if (w > 400) {
    ammonite(ctx, w - h * 0.4, h * 0.58, Math.min(34, h * 0.27), 0.7, dark);
    frond(ctx, h * 0.12, h * 0.8, Math.min(70, h * 0.62), -0.62, 'rgba(96,38,4,0.26)');
  } else if (w > 180) {
    // small plates: half cut off at the corner, clear of the words
    ammonite(ctx, w - 8, h - 6, h * 0.24, 2.4, dark);
    frond(ctx, 2, h * 0.92, h * 0.42, -0.5, 'rgba(96,38,4,0.26)');
  }
  // flow lines, sun spangles, bubbles
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = `rgba(255,240,180,${0.14 + 0.05 * i})`;
    ctx.beginPath();
    const y = h * (0.34 + 0.2 * i);
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.3, y - h * 0.2, w * 0.6, y + h * 0.24, w, y - h * 0.08);
    ctx.stroke();
  }
  for (let i = 0; i < Math.min(16, w / 26); i++) {
    const x = rnd() * w;
    const y = h * (0.25 + rnd() * 0.65);
    const s = 1.5 + rnd() * 3.5;
    ctx.strokeStyle = 'rgba(255,250,215,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(110,46,4,0.22)';
    ctx.beginPath();
    ctx.arc(x + 1, y + 1.5, s, 0, Math.PI);
    ctx.fill();
  }
  // the polish: a broad soft reflection and a hard bright line at the top edge
  ctx.fillStyle = vertical(ctx, 0, h * 0.46, [[0, 'rgba(255,255,240,0.62)'], [0.75, 'rgba(255,255,235,0.12)'], [1, 'rgba(255,255,235,0)']]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.26);
  ctx.quadraticCurveTo(w * 0.5, h * 0.52, 0, h * 0.34);
  ctx.closePath();
  ctx.fill();
  bevel(ctx, w, h, r, 'rgba(255,253,228,0.95)', 'rgba(140,58,4,0.75)', 6);
  ctx.restore();
}

/** Dark volcanic rock, its top edge knapped bright, with a few glassy crystals. */
function basalt(ctx: Ctx, w: number, h: number, fill: number, r: number): void {
  const rnd = seeded(w * 17 + h + fill);
  ctx.save();
  outline(ctx, 0, 0, w, h, r);
  ctx.clip();
  ctx.fillStyle = vertical(ctx, 0, h, [[0, rgba(shade(fill, 0.2))], [0.5, rgba(shade(fill, 0.04))], [1, rgba(shade(fill, -0.3))]]);
  ctx.fillRect(0, 0, w, h);
  rough(ctx, w, h, 0.5, (w * 7) % 90);
  for (let i = 0; i < (w * h) / 1500; i++) {
    ctx.fillStyle = `rgba(255,236,206,${0.12 + rnd() * 0.3})`;
    ctx.save();
    ctx.translate(rnd() * w, rnd() * h);
    ctx.rotate(rnd() * 3);
    ctx.fillRect(0, 0, 1.4, 2 + rnd() * 5);
    ctx.restore();
  }
  bevel(ctx, w, h, r, 'rgba(255,228,190,0.62)', 'rgba(0,0,0,0.6)', 5);
  ctx.restore();
}

/** Polished coloured stone (danger, success, locked looks): bands and a soft shine. */
function jasper(ctx: Ctx, w: number, h: number, fill: number, r: number): void {
  const rnd = seeded(w * 13 + h + fill);
  ctx.save();
  outline(ctx, 0, 0, w, h, r);
  ctx.clip();
  ctx.fillStyle = vertical(ctx, 0, h, [[0, rgba(shade(fill, 0.14))], [0.5, rgba(fill)], [1, rgba(shade(fill, -0.2))]]);
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 7; i++) {
    ctx.strokeStyle = rgba(shade(fill, i % 2 ? 0.3 : -0.35), 0.24);
    ctx.lineWidth = 2 + rnd() * 6;
    const y = (h * (i + 0.5)) / 7;
    ctx.beginPath();
    ctx.moveTo(-5, y);
    ctx.bezierCurveTo(w * 0.3, y - 14 * rnd(), w * 0.7, y + 16 * rnd(), w + 5, y - 8 * rnd());
    ctx.stroke();
  }
  rough(ctx, w, h, 0.16, (w * 3) % 70);
  ctx.fillStyle = vertical(ctx, 0, h * 0.4, [[0, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]);
  ctx.fillRect(0, 0, w, h * 0.4);
  bevel(ctx, w, h, r, 'rgba(255,255,255,0.7)', 'rgba(0,0,0,0.4)', 5);
  ctx.restore();
}

/** A sawn plate of bone: warm, pitted, darker where hands have worn its edges. */
function bone(ctx: Ctx, w: number, h: number, fill: number, r: number): void {
  const rnd = seeded(w * 11 + h * 3);
  ctx.save();
  outline(ctx, 0, 0, w, h, r);
  ctx.clip();
  ctx.fillStyle = vertical(ctx, 0, h, [[0, rgba(shade(fill, 0.3))], [0.2, rgba(fill)], [1, rgba(shade(fill, -0.07))]]);
  ctx.fillRect(0, 0, w, h);
  stain(ctx, w, h);
  rough(ctx, w, h, 0.17, (w * 5 + h) % 120);
  pits(ctx, w, h, rnd);
  crack(ctx, w, h, rnd);
  bevel(ctx, w, h, r, 'rgba(255,255,255,0.95)', 'rgba(96,66,34,0.5)', 6);
  ctx.restore();
}

/** Browned towards the edges. */
function stain(ctx: Ctx, w: number, h: number): void {
  const e = Math.min(w, h) * 0.24;
  for (const [x0, y0, x1, y1] of [[0, 0, e, 0], [w, 0, w - e, 0], [0, h, 0, h - e]] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(146,104,56,0.2)');
    g.addColorStop(1, 'rgba(146,104,56,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

/** The pores of bone: a dark hole with a lit lower rim. */
function pits(ctx: Ctx, w: number, h: number, rnd: () => number): void {
  for (let i = 0; i < Math.min(90, (w * h) / 2600); i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const s = 0.7 + rnd() ** 3 * 2.4;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(x, y + 1.1, s * 1.5, s, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(110,78,44,0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.5, s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** One or two hairlines running in from an edge. */
function crack(ctx: Ctx, w: number, h: number, rnd: () => number): void {
  if (h < 60) return;
  for (let k = 0; k < (w > 420 ? 2 : 1); k++) {
    let x = k ? w * (0.05 + rnd() * 0.1) : w * (0.82 + rnd() * 0.12);
    let y = k ? h : 0;
    const dir = k ? -1 : 1;
    const pts: [number, number][] = [[x, y]];
    for (let i = 0; i < 6; i++) {
      x += (rnd() - 0.5) * 26;
      y += dir * Math.min(h * 0.09, 6 + rnd() * 12);
      pts.push([x, y]);
    }
    for (const [dy, color] of [[1.6, 'rgba(255,255,255,0.8)'], [0, 'rgba(92,62,32,0.5)']] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py + dy) : ctx.moveTo(px, py + dy)));
      ctx.stroke();
    }
  }
}

/** The thick side under a plate, with the shadow it throws on the ground. */
function side(ctx: Ctx, w: number, h: number, fill: number, r: number): void {
  ctx.save();
  ctx.shadowColor = 'rgba(12,6,2,0.62)';
  ctx.shadowBlur = 16 * DENSITY;
  ctx.shadowOffsetY = 9 * DENSITY;
  ctx.fillStyle = rgba(shade(fill, -0.5));
  outline(ctx, 0, 0, w, h, r);
  ctx.fill();
  ctx.restore();
  ctx.save();
  outline(ctx, 0, 0, w, h, r);
  ctx.clip();
  ctx.fillStyle = vertical(ctx, h - 26, h, [[0, rgba(shade(fill, -0.34))], [1, rgba(shade(fill, -0.62))]]);
  ctx.fillRect(0, 0, w, h);
  rough(ctx, w, h, 0.4, 30);
  ctx.restore();
}

/** A trough cut into the rock: dark, its upper wall in shadow, its lower lip in the light. */
function trough(ctx: Ctx, w: number, h: number, fill: number, r: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255,226,186,0.32)';
  outline(ctx, 0, 2.5, w, h, r);
  ctx.fill();
  outline(ctx, 0, 0, w, h, r);
  ctx.clip();
  ctx.fillStyle = vertical(ctx, 0, h, [[0, rgba(shade(fill, -0.4))], [0.3, rgba(fill)], [1, rgba(shade(fill, 0.1))]]);
  ctx.fillRect(0, 0, w, h);
  rough(ctx, w, h, 0.3, 60);
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 9;
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  outline(ctx, -4, -6, w + 8, h + 14, r);
  ctx.stroke();
  ctx.restore();
}

const RADIUS = 26;
export const BAND_PAD = 44;

function face(ctx: Ctx, w: number, h: number, fill: number): void {
  if (fill === PALETTE.yellow) amber(ctx, w, h, fill, RADIUS);
  else if (fill === PALETTE.paper || fill === PALETTE.paperDark || fill === PALETTE.paperLine) bone(ctx, w, h, fill, RADIUS);
  else if (fill === PALETTE.deep || fill === PALETTE.teal || fill === PALETTE.night) basalt(ctx, w, h, fill, RADIUS);
  else jasper(ctx, w, h, fill, RADIUS);
}

/** Chips fly from under a pressed plate, in its own colour. */
function chips(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill: number): void {
  const bright = fill === PALETTE.yellow;
  for (let i = 0; i < (bright ? 12 : 7); i++) {
    const s = Math.random() < 0.5 ? -1 : 1;
    const px = x + s * w * (0.2 + Math.random() * 0.28);
    const p = scene.add
      .image(px, y + h * 0.4, bright && i % 3 === 0 ? 'spark' : 'chip')
      .setTint(shade(fill, Math.random() * 0.5 - 0.15))
      .setScale(0.3 + Math.random() * 0.45)
      .setDepth(1200);
    scene.tweens.add({ targets: p, x: px + s * (24 + Math.random() * 70), angle: s * 220, duration: 420, ease: 'Quad.easeOut' });
    scene.tweens.add({ targets: p, y: y + h * 0.4 - 26 - Math.random() * 34, duration: 150, ease: 'Quad.easeOut' });
    scene.tweens.add({ targets: p, y: y + h * 0.4 + 60 + Math.random() * 40, alpha: 0, delay: 150, duration: 290, ease: 'Quad.easeIn', onComplete: () => p.destroy() });
  }
}

/** Four ledges of rock that shut over the screen between pages, the upper ones on top. */
function ledges(scene: Phaser.Scene): Phaser.GameObjects.Image[] {
  const { width, height } = (scene as OyunScene).layout; // (the canvas itself is denser than the layout)
  const n = 4;
  const h = Math.ceil(height / n);
  return Array.from({ length: n }, (_, i) =>
    scene.add
      .image(-BAND_PAD, i * h - BAND_PAD, bandTexture(scene, Math.round(width), h, i % 2 ? 0x54392a : ROCK, 'bottom'))
      .setOrigin(0)
      .setScale(BAKED)
      .setScrollFactor(0)
      .setDepth(5000 - i),
  );
}

/** Core widgets in the dig's materials (theme `skin`). `calm` = no flying chips. */
export function digSkin(calm: () => boolean): Skin {
  return {
    pad: 30,
    paint(ctx, w, h, fill, part: SkinPart) {
      if (part === 'track') trough(ctx, w, h, fill, RADIUS);
      else if (part === 'side') side(ctx, w, h, fill, RADIUS);
      else if (part === 'face') face(ctx, w, h, fill);
      else {
        ctx.save();
        ctx.translate(0, 8);
        side(ctx, w, h, fill, RADIUS);
        ctx.restore();
        face(ctx, w, h, fill);
      }
    },
    press(scene, x, y, w, h, fill) {
      if (!calm()) chips(scene, x, y, w, h, fill);
    },
    leave(scene, covered) {
      const beds = ledges(scene);
      beds.forEach((b, i) => {
        b.x = (i % 2 ? 1 : -1) * (b.displayWidth + 40);
        scene.tweens.add({ targets: b, x: -BAND_PAD, delay: i * 20, duration: 170, ease: 'Cubic.easeOut', ...(i === beds.length - 1 ? { onComplete: covered } : {}) });
      });
    },
    arrive(scene) {
      ledges(scene).forEach((b, i) => {
        scene.tweens.add({ targets: b, x: (i % 2 ? -1 : 1) * (b.displayWidth + 40), delay: i * 20, duration: 200, ease: 'Quad.easeIn', onComplete: () => b.destroy() });
      });
    },
  };
}

/** Paint once, keep as a texture, return its key. (0, 0) of `draw` is `pad` px inside. */
export function baked(scene: Phaser.Scene, key: string, w: number, h: number, pad: number, draw: (ctx: Ctx) => void): string {
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, Math.ceil((w + pad * 2) * DENSITY), Math.ceil((h + pad * 2) * DENSITY));
  if (!tex) return '__WHITE';
  tex.context.scale(DENSITY, DENSITY);
  tex.context.translate(pad, pad);
  draw(tex.context);
  tex.refresh();
  return key;
}

/** Scale that shows a baked texture at layout size. */
export const BAKED = 1 / DENSITY;

/** How far a broken rock edge reaches at each step (fixed, so nothing flickers). */
const RAGGED = [7, 12, 9, 15, 10, 6, 13, 8, 14, 11, 5, 12, 16, 9] as const;

function brokenEdge(ctx: Ctx, w: number, y: number, reach: number, shift: number): void {
  const n = Math.round(w / 24);
  for (let i = n; i >= 0; i--) ctx.lineTo((w * i) / n, y + RAGGED[(i * 5 + shift) % RAGGED.length]! * reach);
}

/**
 * A bed of a list: a ledge of bone (or dark rock, or amber) across the page. Its broken lower edge
 * hangs over the next bed and throws a shadow on it, so paint order must be bottom to top.
 */
export function bedTexture(scene: Phaser.Scene, w: number, h: number, faceColor: number, variant: number): string {
  return baked(scene, `bed:${w}x${h}:${faceColor.toString(16)}:${variant}`, w, h, 26, (ctx) => {
    const rnd = seeded(h * 5 + variant * 77 + 3);
    const shape = (dy: number): void => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      brokenEdge(ctx, w, h - 5 + dy, 0.4, variant * 3);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = 'rgba(20,10,3,0.75)';
    ctx.shadowBlur = 11 * DENSITY;
    ctx.shadowOffsetY = 6 * DENSITY;
    ctx.fillStyle = rgba(shade(faceColor, -0.5));
    shape(5);
    ctx.fill();
    ctx.restore();
    ctx.save();
    shape(5);
    ctx.clip();
    rough(ctx, w, h + 20, 0.35, 20);
    ctx.restore();
    ctx.save();
    shape(-1);
    ctx.clip();
    const dark = faceColor !== PALETTE.yellow && ((faceColor >> 8) & 255) < 120;
    ctx.fillStyle = vertical(ctx, 0, h, [[0, rgba(shade(faceColor, dark ? 0.12 : 0.25))], [0.3, rgba(faceColor)], [1, rgba(shade(faceColor, dark ? -0.2 : -0.08))]]);
    ctx.fillRect(0, 0, w, h + 10);
    rough(ctx, w, h, dark ? 0.55 : 0.24, variant * 83 + (h % 50));
    if (!dark) pits(ctx, w, h, rnd);
    ctx.fillStyle = dark ? 'rgba(255,230,190,0.18)' : 'rgba(255,255,255,0.75)';
    ctx.fillRect(0, 0, w, 2.5);
    ctx.restore();
  });
}

/** The coloured column at a bed's left: that rock in section, sunk behind the bone. */
export function columnTexture(scene: Phaser.Scene, w: number, h: number, color: number): string {
  return baked(scene, `col:${w}x${h}:${color.toString(16)}`, w, h, 0, (ctx) => {
    ctx.fillStyle = vertical(ctx, 0, h, [[0, rgba(shade(color, 0.1))], [1, rgba(shade(color, -0.22))]]);
    ctx.fillRect(0, 0, w, h);
    rough(ctx, w, h, 0.62, (color % 97) + (h % 31));
    const g = ctx.createLinearGradient(w - 16, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(10,4,0,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(w - 16, 0, 16, h);
    ctx.fillStyle = vertical(ctx, 0, 14, [[0, 'rgba(10,4,0,0.45)'], [1, 'rgba(10,4,0,0)']]);
    ctx.fillRect(0, 0, w, 14);
  });
}

/** Header or footer: a thick slab with a broken edge and a deep shadow under it. */
export function bandTexture(scene: Phaser.Scene, w: number, h: number, color: number, seam: 'top' | 'bottom'): string {
  return baked(scene, `band:${w}x${h}:${color.toString(16)}:${seam}`, w, h, BAND_PAD, (ctx) => {
    if (seam === 'top') {
      ctx.translate(0, h);
      ctx.scale(1, -1);
    }
    const shape = (dy: number): void => {
      ctx.beginPath();
      ctx.moveTo(-BAND_PAD, -BAND_PAD);
      ctx.lineTo(w + BAND_PAD, -BAND_PAD);
      ctx.lineTo(w + BAND_PAD, h + 8 + dy);
      brokenEdge(ctx, w, h + dy, 0.8, 3);
      ctx.lineTo(-BAND_PAD, h + 8 + dy);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = 'rgba(8,3,0,0.85)';
    ctx.shadowBlur = 15 * DENSITY;
    ctx.shadowOffsetY = 7 * DENSITY;
    ctx.fillStyle = rgba(shade(color, -0.62));
    shape(10);
    ctx.fill();
    ctx.restore();
    ctx.save();
    shape(10);
    ctx.clip();
    rough(ctx, w, h + 40, 0.5, 45);
    ctx.restore();
    ctx.save();
    shape(0);
    ctx.clip();
    // (a footer is painted upside down: its light still comes from above)
    const lit: (readonly [number, string])[] = [[0, rgba(shade(color, 0.04))], [0.65, rgba(color)], [1, rgba(shade(color, seam === 'bottom' ? -0.22 : 0.16))]];
    ctx.fillStyle = vertical(ctx, 0, h + 16, lit);
    ctx.fillRect(-BAND_PAD, -BAND_PAD, w + BAND_PAD * 2, h + BAND_PAD * 2);
    rough(ctx, w, h + 20, 0.6, 10);
    ctx.lineWidth = 5;
    ctx.strokeStyle = seam === 'top' ? 'rgba(255,226,186,0.6)' : 'rgba(255,226,186,0.3)';
    ctx.beginPath();
    ctx.moveTo(w + 20, h + 6);
    brokenEdge(ctx, w, h - 1, 0.8, 3);
    ctx.stroke();
    ctx.restore();
  });
}

/**
 * The block as a hewn boulder: transparent relief, lit chamfers, dark lower edge. Laid over the
 * block's own colours, so every kind and layer keeps its look.
 */
export function boulderTexture(scene: Phaser.Scene, w: number, h: number): string {
  return baked(scene, `boulder:${w}x${h}`, w, h, 0, (ctx) => {
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 26);
    ctx.clip();
    rough(ctx, w, h, 0.75, 33);
    // big knapped facets
    const rnd = seeded(91);
    for (let i = 0; i < 9; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const s = 40 + rnd() * 70;
      const a = rnd() * 6.3;
      const pts = [0, 2, 4].map((k) => [x + Math.cos(a + k) * s, y + Math.sin(a + k) * s * 0.6] as const);
      const g = ctx.createLinearGradient(0, y - s * 0.6, 0, y + s * 0.6);
      g.addColorStop(0, 'rgba(255,240,215,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0.2)');
      ctx.fillStyle = g;
      ctx.beginPath();
      pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fill();
    }
    // round it: light on its shoulders, dark under its belly
    ctx.fillStyle = vertical(ctx, 0, h, [[0, 'rgba(255,238,210,0.42)'], [0.16, 'rgba(255,238,210,0.06)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(8,2,0,0.62)']]);
    ctx.fillRect(0, 0, w, h);
    for (const [x0, x1] of [[0, 54], [w, w - 54]] as const) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, 'rgba(8,2,0,0.5)');
      g.addColorStop(1, 'rgba(8,2,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.lineWidth = 9;
    ctx.strokeStyle = vertical(ctx, 0, h, [[0, 'rgba(255,240,214,0.8)'], [0.25, 'rgba(255,240,214,0)'], [0.75, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.6)']]);
    ctx.beginPath();
    ctx.roundRect(1, 1, w - 2, h - 2, 26);
    ctx.stroke();
  });
}

/** Soft shadow of something standing on the ground or against a wall. */
export function shadowTexture(scene: Phaser.Scene, w: number, h: number, r: number): string {
  return baked(scene, `shadow:${w}x${h}:${r}`, w, h, 60, (ctx) => {
    ctx.shadowColor = 'rgba(8,2,0,0.75)';
    ctx.shadowBlur = 30 * DENSITY;
    ctx.shadowOffsetY = 18 * DENSITY;
    ctx.fillStyle = 'rgba(8,2,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, r);
    ctx.fill();
  });
}
export const SHADOW_PAD = 60;

/**
 * The game's name as letters hewn from bone, standing up from the page: deep sides, pitted faces
 * with a lit upper edge, a shadow behind. Returns the texture key and its layout size.
 */
export function carvedText(scene: Phaser.Scene, text: string, size: number, family: string): { key: string; w: number; h: number } {
  const key = `carved:${text}:${size}`;
  const probe = document.createElement('canvas').getContext('2d')!;
  const font = `${size}px ${family}`;
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width);
  const h = Math.ceil(size * 1.45);
  const base = size * 1.02;
  const DEPTH = Math.round(size * 0.13);
  baked(scene, key, w, h, 26, (ctx) => {
    ctx.font = font;
    ctx.lineJoin = 'round';
    ctx.save();
    ctx.shadowColor = 'rgba(26,12,4,0.6)';
    ctx.shadowBlur = 16 * DENSITY;
    ctx.shadowOffsetY = 10 * DENSITY;
    ctx.lineWidth = 14;
    ctx.strokeStyle = rgba(PALETTE.ink);
    ctx.strokeText(text, 0, base + DEPTH);
    ctx.restore();
    ctx.lineWidth = 14;
    ctx.strokeStyle = rgba(PALETTE.ink);
    ctx.strokeText(text, 0, base);
    for (let i = DEPTH; i > 0; i--) {
      ctx.fillStyle = rgba(shade(0x8a5a2c, -0.45 + 0.35 * (1 - i / DEPTH)));
      ctx.fillText(text, 0, base + i);
    }
    // the faces, worked on their own sheet so the texture stays inside the letters
    const sheet = document.createElement('canvas');
    sheet.width = Math.ceil(w * DENSITY);
    sheet.height = Math.ceil(h * DENSITY);
    const f = sheet.getContext('2d')!;
    f.scale(DENSITY, DENSITY);
    f.font = font;
    f.fillStyle = '#fff';
    f.fillText(text, 0, base);
    f.globalCompositeOperation = 'source-in';
    f.fillStyle = vertical(f, base - size * 0.75, base, [[0, '#fff8e8'], [0.5, rgba(PALETTE.paper)], [1, '#d3b98d']]);
    f.fillRect(0, 0, w, h);
    f.globalCompositeOperation = 'source-atop';
    rough(f, w, h, 0.42, 12);
    pits(f, w, h, seeded(5));
    ctx.drawImage(sheet, 0, 0, w, h);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.strokeText(text, 0, base);
  });
  return { key, w, h };
}
export const CARVED_PAD = 26;

/** Morning over the dig, w × h: light spreading from the sun, haze, three ranges of hills. */
export function skyTexture(scene: Phaser.Scene, w: number, h: number): string {
  return baked(scene, `sky:${w}x${h}`, w, h, 0, (ctx) => {
    ctx.fillStyle = vertical(ctx, 0, h, [[0, '#8fb5b4'], [0.55, '#dcd6b2'], [0.85, '#f6dca2'], [1, '#f0c67c']]);
    ctx.fillRect(0, 0, w, h);
    const sx = w * 0.57;
    const sy = h - 80;
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI * (0.04 + (i / 13) * 0.92);
      const g = ctx.createRadialGradient(sx, sy, 20, sx, sy, h * 0.95);
      g.addColorStop(0, 'rgba(255,244,196,0.3)');
      g.addColorStop(1, 'rgba(255,244,196,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, h, a - 0.045 - (i % 3) * 0.012, a + 0.045);
      ctx.fill();
    }
    const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 190);
    halo.addColorStop(0, 'rgba(255,246,204,1)');
    halo.addColorStop(0.25, 'rgba(255,226,140,0.7)');
    halo.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = vertical(ctx, sy - 44, sy + 44, [[0, '#fff6d2'], [1, rgba(SKY.sun)]]);
    ctx.beginPath();
    ctx.arc(sx, sy, 44, 0, Math.PI * 2);
    ctx.fill();
    // hills: the far ones pale in the haze, each with its lit shoulder towards the sun
    const rnd = seeded(77);
    for (const [base, amp, freq, phase, top, foot] of [[34, 104, 0.33, 2.2, '#c9bd92', '#ecd9a6'], [18, 74, 0.45, 1.3, '#a19d6c', '#cfc08a'], [2, 46, 0.7, 4.1, '#6f7a45', '#97985a']] as const) {
      const y = (k: number): number => h - base - amp * (0.6 + 0.4 * Math.sin(k * freq + phase)) - amp * 0.3 * Math.sin(k * freq * 2.7 + phase);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let k = 0; k <= 48; k++) ctx.lineTo((w * k) / 48, y(k / 2));
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = vertical(ctx, h - amp * 1.3 - base, h, [[0, top], [1, foot]]);
      ctx.fillRect(0, 0, w, h);
      rough(ctx, w, h, 0.16, rnd() * 90);
      ctx.strokeStyle = 'rgba(255,244,200,0.7)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let k = 0; k <= 48; k++) ctx.lineTo((w * k) / 48, y(k / 2));
      ctx.stroke();
      ctx.restore();
    }
  });
}

/** A heap of cloud lit from below by the low sun. */
export function cloudTexture(scene: Phaser.Scene, i: number): string {
  return baked(scene, `cloud:${i}`, 220, 90, 12, (ctx) => {
    const rnd = seeded(40 + i * 9);
    const puffs = Array.from({ length: 11 }, (_, k) => ({ x: 24 + k * 17 + rnd() * 8, y: 56 - Math.sin((k / 10) * Math.PI) * (18 + rnd() * 18), r: 13 + Math.sin((k / 10) * Math.PI) * (12 + rnd() * 8) }));
    for (const [dy, color] of [[4, 'rgba(196,170,120,0.55)'], [0, 'rgba(255,250,232,1)']] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const p of puffs) {
        ctx.moveTo(p.x + p.r, p.y + dy);
        ctx.arc(p.x, p.y + dy, p.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = vertical(ctx, 20, 84, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(228,186,120,0.75)']]);
    ctx.fillRect(-12, -12, 260, 120);
  });
}

/** The whole dig in section: beds of rock with real relief, each in the shadow of the one above. */
export function strataTexture(scene: Phaser.Scene, w: number, h: number, colors: readonly number[]): string {
  return baked(scene, `strata:${w}x${h}:${colors.map((c) => c.toString(36)).join('')}`, w, h, 0, (ctx) => {
    const band = h / colors.length;
    const edge = (i: number, k: number): number => i * band + 8 + Math.sin(k * 0.8 + i * 1.7) * 7 + Math.sin(k * 2.3 + i) * 3.5;
    const path = (i: number, dy = 0): void => {
      ctx.beginPath();
      ctx.moveTo(-9, h + 40);
      for (let k = 0; k <= 48; k++) ctx.lineTo((w * k) / 48, edge(i, k / 3) + dy);
      ctx.lineTo(w + 9, h + 40);
      ctx.closePath();
    };
    colors.forEach((c, i) => {
      ctx.save();
      path(i);
      ctx.clip();
      const y = i * band;
      ctx.fillStyle = vertical(ctx, y, y + band * 1.2, [[0, rgba(shade(c, 0.12))], [1, rgba(shade(c, -0.22))]]);
      ctx.fillRect(0, y - 20, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y - 20, w, band + 50);
      ctx.clip();
      rough(ctx, w, h, 0.8, i * 61);
      ctx.restore();
      // the bed above overhangs: its shadow, then this one's lit lip
      ctx.lineWidth = 12;
      ctx.shadowColor = 'rgba(8,2,0,0.9)';
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 8;
      ctx.strokeStyle = 'rgba(8,2,0,0.75)';
      path(i, -5);
      ctx.stroke();
      ctx.restore();
    });
    // the lamp of the pit in the middle, dark towards the sides and the foot
    const g = ctx.createRadialGradient(w / 2, h * 0.25, w * 0.2, w / 2, h * 0.4, h * 0.85);
    g.addColorStop(0, 'rgba(8,2,0,0)');
    g.addColorStop(1, 'rgba(8,2,0,0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}
