/**
 * Bone, carved. A shape is an outline with a height: every px is lit by the slope of a real relief
 * (rounded edges, pores, cracks), each piece throws its shadow on the one below it. No Phaser here.
 */
import { smooth, type Shape, type Tone } from './shape';
import { reliefCanvas, RELIEF, rgba, seeded } from './skin';

const IVORY: Tone['ramp'] = [0x5a3a18, 0xc49a5c, 0xf3e2bb, 0xfffbec];
const CORE: Tone['ramp'] = [0x7a2c04, 0xe0851a, 0xffcf62, 0xfffbdc];

type Ctx = CanvasRenderingContext2D;

/** Trace a shape's outline(s) into the current path, one after another, and fill each. */
function fillShape(ctx: Ctx, s: Shape): void {
  for (const l of s.loops ?? []) {
    ctx.beginPath();
    smooth(l, 6, true).forEach(([x, y], i) => (i ? ctx.lineTo(x!, y!) : ctx.moveTo(x!, y!)));
    ctx.closePath();
    ctx.fill();
  }
  for (const t of s.tubes ?? []) {
    const p = smooth(t, 6);
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    p.forEach(([x, y, w], i) => {
      const a = p[Math.max(0, i - 1)]!;
      const b = p[Math.min(p.length - 1, i + 1)]!;
      const len = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) || 1;
      const nx = (-(b[1]! - a[1]!) / len) * (w! / 2);
      const ny = ((b[0]! - a[0]!) / len) * (w! / 2);
      left.push([x! + nx, y! + ny]);
      right.push([x! - nx, y! - ny]);
    });
    ctx.beginPath();
    [...left, ...right.reverse()].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    for (const e of [p[0]!, p[p.length - 1]!]) {
      ctx.beginPath();
      ctx.arc(e[0]!, e[1]!, Math.max(0.3, e[2]! / 2), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxOf(shapes: readonly Shape[], pad = 4): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x: number, y: number, r: number): void => {
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
  };
  for (const s of shapes) {
    for (const l of s.loops ?? []) for (const [x, y] of smooth(l, 6, true)) add(x!, y!, 0);
    for (const t of s.tubes ?? []) for (const [x, y, w] of smooth(t, 6)) add(x!, y!, Math.max(0, w!) / 2);
  }
  return { x: Math.floor(x0 - pad), y: Math.floor(y0 - pad), w: Math.ceil(x1 - x0 + pad * 2), h: Math.ceil(y1 - y0 + pad * 2) };
}

let scratch: { mask: HTMLCanvasElement; m: Ctx; lit: HTMLCanvasElement; l: Ctx } | null = null;
function pads(w: number, h: number): NonNullable<typeof scratch> {
  if (!scratch) {
    const mask = document.createElement('canvas');
    const lit = document.createElement('canvas');
    scratch = { mask, m: mask.getContext('2d', { willReadFrequently: true })!, lit, l: lit.getContext('2d')! };
  }
  for (const c of [scratch.mask, scratch.lit]) {
    // (setting the size also clears it)
    c.width = w;
    c.height = h;
  }
  return scratch;
}

/** The rock's own noise, 0..1, read once. */
let grain: Float32Array | null = null;
function grainMap(): Float32Array {
  if (grain) return grain;
  const c = document.createElement('canvas');
  c.width = c.height = RELIEF;
  const x = c.getContext('2d')!;
  x.fillStyle = '#808080';
  x.fillRect(0, 0, RELIEF, RELIEF);
  x.drawImage(reliefCanvas(), 0, 0);
  const d = x.getImageData(0, 0, RELIEF, RELIEF).data;
  grain = new Float32Array(RELIEF * RELIEF);
  for (let i = 0; i < grain.length; i++) grain[i] = d[i * 4]! / 255 - 0.5;
  return grain;
}

/** Distance to the edge of the mask, px (chamfer, two passes). */
function depth(a: Uint8ClampedArray, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = a[i * 4 + 3]! > 127 ? 1e4 : 0;
  const D = 1.4142;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      const up = y ? d[i - w]! + 1 : 1;
      const lf = x ? d[i - 1]! + 1 : 1;
      const ul = y && x ? d[i - w - 1]! + D : 1;
      const ur = y && x < w - 1 ? d[i - w + 1]! + D : 1;
      d[i] = Math.min(d[i], up, lf, ul, ur);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!d[i]) continue;
      const dn = y < h - 1 ? d[i + w]! + 1 : 1;
      const rt = x < w - 1 ? d[i + 1]! + 1 : 1;
      const dl = y < h - 1 && x ? d[i + w - 1]! + D : 1;
      const dr = y < h - 1 && x < w - 1 ? d[i + w + 1]! + D : 1;
      d[i] = Math.min(d[i], dn, rt, dl, dr);
    }
  return d;
}

function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const n = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -r; x < w; x++) {
      sum += x + r < w ? src[y * w + x + r]! : 0;
      if (x - r - 1 >= 0) sum -= src[y * w + x - r - 1]!;
      if (x >= 0) tmp[y * w + x] = sum / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y < h; y++) {
      sum += y + r < h ? tmp[(y + r) * w + x]! : 0;
      if (y - r - 1 >= 0) sum -= tmp[(y - r - 1) * w + x]!;
      if (y >= 0) out[y * w + x] = sum / n;
    }
  }
  return out;
}

const channel = (c: number, k: 0 | 1 | 2): number => (c >> (16 - k * 8)) & 255;

/** Draw one shape, lit, into `out` (whose transform puts skeleton units at `box`). */
function carveShape(out: Ctx, s: Shape, box: Box, k: number, tone: Tone, dim: number, seed: number): void {
  const own = boxOf([s], 3);
  const w = Math.max(2, Math.ceil(own.w * k));
  const h = Math.max(2, Math.ceil(own.h * k));
  const { mask, m, lit, l } = pads(w, h);
  m.setTransform(k, 0, 0, k, -own.x * k, -own.y * k);
  m.fillStyle = '#fff';
  fillShape(m, s);
  const px = m.getImageData(0, 0, w, h);
  const put = (): void => {
    out.save();
    out.setTransform(1, 0, 0, 1, 0, 0);
    out.drawImage(lit, Math.round((own.x - box.x) * k), Math.round((own.y - box.y) * k));
    out.restore();
  };
  if (s.cut) {
    // a hollow: deep brown, darkest under its upper lip, with light caught on the lower one
    const at = (dx: number, dy: number): void => {
      out.save();
      out.globalCompositeOperation = 'source-atop';
      out.setTransform(1, 0, 0, 1, 0, 0);
      out.drawImage(lit, Math.round((own.x - box.x) * k + dx), Math.round((own.y - box.y) * k + dy));
      out.restore();
    };
    const flood = (c: string | CanvasGradient): void => {
      l.globalCompositeOperation = 'copy';
      l.drawImage(mask, 0, 0);
      l.globalCompositeOperation = 'source-in';
      l.fillStyle = c;
      l.fillRect(0, 0, w, h);
    };
    flood(rgba(tone.ramp[3], 0.75 * dim));
    at(0, 1.6 * k);
    flood(rgba(0x2a1608, 0.55));
    at(0, -1 * k);
    const g = l.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0d0603');
    g.addColorStop(0.7, '#2a160a');
    g.addColorStop(1, '#4e2f18');
    flood(g);
    at(0, 0);
    return;
  }
  const ramp = s.stuff === 'ivory' ? IVORY : s.stuff === 'core' ? CORE : tone.ramp;
  const R = Math.max(1.5, s.round * k);
  const d = depth(px.data, w, h);
  const hgt = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) {
    const t = 1 - Math.min(d[i]!, R) / R;
    hgt[i] = R * Math.sqrt(1 - t * t);
  }
  const r = Math.max(1, Math.round(R * 0.22));
  let relief = blur(blur(hgt, w, h, r), w, h, r);
  const rnd = seeded(seed);
  const rough = s.stuff ? 0.12 : 0.62;
  const tile = grainMap();
  const ox = Math.floor(rnd() * RELIEF);
  const oy = Math.floor(rnd() * RELIEF);
  // pores and carved lines are lower than the surface around them
  m.setTransform(1, 0, 0, 1, 0, 0);
  m.clearRect(0, 0, w, h);
  if (!s.stuff)
    for (let i = 0; i < (own.w * own.h) / 110; i++) {
      m.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.65})`;
      m.beginPath();
      m.ellipse(rnd() * w, rnd() * h, (0.5 + rnd() ** 3 * 1.7) * k, (0.4 + rnd() ** 3 * 1.1) * k, rnd() * 3, 0, 7);
      m.fill();
    }
  if (s.lines) {
    m.setTransform(k, 0, 0, k, -own.x * k, -own.y * k);
    m.strokeStyle = '#fff';
    m.lineCap = m.lineJoin = 'round';
    for (const line of s.lines) {
      m.beginPath();
      line.forEach(([x, y], i) => {
        const j = i && i < line.length - 1 ? 1.6 : 0;
        const [a, b] = [x + (rnd() - 0.5) * j, y + (rnd() - 0.5) * j];
        if (i) m.lineTo(a, b);
        else m.moveTo(a, b);
      });
      m.lineWidth = 1.5;
      m.stroke();
    }
  }
  const cuts = m.getImageData(0, 0, w, h).data;
  relief = relief.map((v, i) => v - (cuts[i * 4 + 3]! / 255) * 1.5 * k);
  const img = l.createImageData(w, h);
  const [lx, ly, lz] = [-0.42, -0.72, 0.55];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const al = px.data[i * 4 + 3]!;
      if (!al) continue;
      const gx = (relief[Math.min(w * h - 1, x < w - 1 ? i + 1 : i)]! - relief[x ? i - 1 : i]!) * 0.5;
      const gy = (relief[y < h - 1 ? i + w : i]! - relief[y ? i - w : i]!) * 0.5;
      const g = tile[((Math.floor(y / k) * 2 + oy) % RELIEF) * RELIEF + ((Math.floor(x / k) * 2 + ox) % RELIEF)]!;
      const n = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      let v = (-gx * lx - gy * ly + lz) * n;
      // light bounced off the floor, so the undersides are not dead
      const under = Math.max(0, gy * n) * 0.16;
      v = Math.max(0, v) * 0.92 + under + g * 0.09 * rough;
      // the rim of the outline falls away into shade
      v -= Math.max(0, 1 - d[i]! / (1.6 * k)) * 0.16;
      const c = (cuts[i * 4 + 3]! / 255) * (s.stuff ? 0 : 0.2);
      v = Math.min(1, Math.max(0, v - c)) * 3;
      const a = Math.min(2, Math.floor(v));
      const f = v - a;
      const [c0, c1] = [ramp[a]!, ramp[a + 1]!];
      for (const q of [0, 1, 2] as const) img.data[i * 4 + q] = (channel(c0, q) + (channel(c1, q) - channel(c0, q)) * f) * dim;
      img.data[i * 4 + 3] = al;
    }
  // its shadow on what is already there
  l.putImageData(img, 0, 0);
  out.save();
  out.globalCompositeOperation = 'source-atop';
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.shadowColor = 'rgba(20,8,0,0.8)';
  out.shadowBlur = 5 * k;
  out.shadowOffsetX = 1.5 * k;
  out.shadowOffsetY = 4 * k;
  out.drawImage(lit, Math.round((own.x - box.x) * k), Math.round((own.y - box.y) * k));
  out.restore();
  put();
  if (tone.vein !== undefined && s.lines && !s.stuff) {
    out.save();
    out.globalCompositeOperation = 'source-atop';
    out.strokeStyle = rgba(tone.vein, 0.95 * dim);
    out.shadowColor = rgba(tone.vein, dim);
    out.shadowBlur = 7 * k;
    out.lineWidth = 1.5;
    out.lineCap = 'round';
    for (const line of s.lines) {
      out.beginPath();
      line.forEach(([x, y], i) => (i ? out.lineTo(x, y) : out.moveTo(x, y)));
      out.stroke();
    }
    out.restore();
  }
}

/** Paint `shapes` into a canvas context that covers `box` at `k` px per unit. `dim` < 1: the far side. */
export function carve(out: Ctx, shapes: readonly Shape[], box: Box, k: number, tone: Tone, dim = 1): void {
  out.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
  shapes.forEach((s, i) => carveShape(out, s, box, k, tone, dim, i * 71 + shapes.length * 13 + Math.round(box.x)));
}

/** The chalk outline of `shapes`: where a bone belongs before it is there. */
export function chalk(out: Ctx, shapes: readonly Shape[], box: Box, k: number, color: number): void {
  const w = Math.ceil(box.w * k);
  const h = Math.ceil(box.h * k);
  const { m } = pads(w, h);
  m.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
  m.fillStyle = '#fff';
  for (const s of shapes) if (!s.cut) fillShape(m, s);
  const px = m.getImageData(0, 0, w, h);
  const d = depth(px.data, w, h);
  const tile = grainMap();
  const img = m.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!px.data[i * 4 + 3]) continue;
      const g = tile[((y * 2) % RELIEF) * RELIEF + ((x * 2) % RELIEF)]!;
      const line = Math.max(0, 1 - Math.abs(d[i]! - 1.4 * k) / (1.3 * k));
      const a = 0.13 + g * 0.05 + line * (0.72 + g * 0.5);
      for (const q of [0, 1, 2] as const) img.data[i * 4 + q] = channel(color, q);
      img.data[i * 4 + 3] = Math.max(0, Math.min(1, a)) * px.data[i * 4 + 3]!;
    }
  m.setTransform(1, 0, 0, 1, 0, 0);
  m.putImageData(img, 0, 0);
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.drawImage(m.canvas, 0, 0);
}

/** `shapes` as one flat colour (small pictures of a whole skeleton). */
export function flat(out: Ctx, shapes: readonly Shape[], color: number, a = 1): void {
  out.fillStyle = rgba(color, a);
  for (const s of shapes) if (!s.cut) fillShape(out, s);
}
