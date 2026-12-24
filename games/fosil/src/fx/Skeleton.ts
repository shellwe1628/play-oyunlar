import type Phaser from 'phaser';
import { boxOf, carve, chalk, flat, type Box } from '../art/carve';
import type { Pt } from '../art/shape';
import { GIANTS, type Giant, type Leg, type Part } from '../art/giants';
import type { BoneId, SkeletonId } from '../sim/skeletons';
import { PALETTE } from '../textures';

/** Texture px per unit of a drawing. */
const K = 1.4;
const FAR = 0.5;

const partKey = (id: SkeletonId, part: Part, ghost: boolean): string => `giant:${id}:${part.id}${ghost ? ':chalk' : ''}`;
const boxes = new WeakMap<Part, Box>();
const partBox = (p: Part): Box => {
  let b = boxes.get(p);
  if (!b) boxes.set(p, (b = boxOf(p.shapes)));
  return b;
};

/** Paint one part (carved, or only its chalk outline). True when it had to be painted now. */
export function bakePart(scene: Phaser.Scene, id: SkeletonId, part: Part, ghost: boolean): boolean {
  const key = partKey(id, part, ghost);
  if (scene.textures.exists(key)) return false;
  const b = partBox(part);
  const tex = scene.textures.createCanvas(key, Math.ceil(b.w * K), Math.ceil(b.h * K));
  if (!tex) return false;
  if (ghost) chalk(tex.context, part.shapes, b, K, PALETTE.sand);
  else carve(tex.context, part.shapes, b, K, GIANTS[id].tone, part.far ? FAR : 1);
  tex.refresh();
  return true;
}

export const partsOf = (id: SkeletonId, bone: BoneId): Part[] => GIANTS[id].parts.filter((p) => p.bone === bone).sort((a, b) => a.z - b.z);

/** What a whole bone covers in the drawing, all its parts together. */
export function boneBox(id: SkeletonId, bone: BoneId): Box {
  const all = partsOf(id, bone).map(partBox);
  const x = Math.min(...all.map((b) => b.x));
  const y = Math.min(...all.map((b) => b.y));
  return { x, y, w: Math.max(...all.map((b) => b.x + b.w)) - x, h: Math.max(...all.map((b) => b.y + b.h)) - y };
}

/** One bone in the hand: all its parts on one texture. Show it at `scale` (layout px per unit × 1 / K). */
export function boneTexture(scene: Phaser.Scene, id: SkeletonId, bone: BoneId): { key: string; box: Box; unit: number } {
  const key = `bone:${id}:${bone}`;
  const box = boneBox(id, bone);
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, Math.ceil(box.w * K), Math.ceil(box.h * K));
    if (tex) {
      for (const p of partsOf(id, bone)) {
        bakePart(scene, id, p, false);
        const b = partBox(p);
        tex.context.drawImage(scene.textures.get(partKey(id, p, false)).getSourceImage() as HTMLCanvasElement, (b.x - box.x) * K, (b.y - box.y) * K);
      }
      tex.refresh();
    }
  }
  return { key, box, unit: 1 / K };
}

/** The whole creature small and flat: `lit` bones in bone colour, the rest a dark shape. */
export function giantThumb(scene: Phaser.Scene, id: SkeletonId, w: number, h: number, lit: readonly BoneId[]): string {
  const key = `thumb:${id}:${w}x${h}:${[...lit].sort().join('.')}`;
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, w * 2, h * 2);
  if (!tex) return '__WHITE';
  const g = GIANTS[id];
  const k = Math.min((w * 2) / (g.box.r - g.box.l + 20), (h * 2) / (20 - g.box.t));
  const c = tex.context;
  c.translate(w - ((g.box.l + g.box.r) / 2) * k, h * 2 - 6 * k);
  c.scale(k, k);
  const parts = [...g.parts].sort((a, b) => a.z - b.z);
  for (const p of parts) if (!lit.includes(p.bone)) flat(c, p.shapes, 0x9c8064, p.far ? 0.35 : 0.6);
  for (const p of parts) if (lit.includes(p.bone)) flat(c, p.shapes, p.far ? 0x8a7350 : 0xf1e2c2);
  tex.refresh();
  return key;
}

// ---------------------------------------------------------------- the rig

export interface Drives {
  /** 0..1 each: going somewhere, calling, sunk to the ground, shaking itself, alive at all. */
  walk: number;
  roar: number;
  crouch: number;
  shake: number;
  life: number;
}

/**
 * Where the middle joint of a leg goes when its ends are at `h` and `a`: bone lengths `l1`, `l2`, the knee on
 * side `s` of the line between them.
 */
export function knee(h: Pt, a: Pt, l1: number, l2: number, s: number): Pt {
  const dx = a[0] - h[0];
  const dy = a[1] - h[1];
  const d = Math.min(l1 + l2 - 0.01, Math.max(Math.abs(l1 - l2) + 0.01, Math.hypot(dx, dy)));
  const u = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const v = Math.sqrt(Math.max(0, l1 * l1 - u * u)) * s;
  const n = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / n, dy / n];
  return [h[0] + ux * u - uy * v, h[1] + uy * u + ux * v];
}

/** Share of a step cycle a foot stands on the ground. */
const STANCE = 0.62;

interface Bone2 {
  leg: Leg;
  hip: Pt;
  knee: Pt;
  ankle: Pt;
  l1: number;
  l2: number;
  side: number;
  down: boolean;
}

type Angles = Record<string, number>;

/** One skeleton standing in the hall: the bones put in place carved, the others chalk on the wall. */
export class Skeleton {
  readonly giant: Giant;
  /** Everything of it; its floor point (0, 0) stands on the plinth. */
  readonly root: Phaser.GameObjects.Container;
  private readonly wires: Phaser.GameObjects.Graphics;
  private readonly skin: Phaser.GameObjects.Graphics | null;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly eye: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image | null;
  private readonly order: Part[] = [];
  private readonly images = new Map<string, Phaser.GameObjects.Image>();
  private readonly ghosts = new Map<string, Phaser.GameObjects.Image>();
  private readonly world = new Map<string, { x: number; y: number; r: number }>();
  private readonly legs: Bone2[];
  private readonly jolts = new Map<string, number>();
  private placed = new Set<BoneId>();
  private todo: { part: Part; ghost: boolean }[] = [];
  private clock = Math.random() * 20;
  private stride = 0;
  readonly drive: Drives = { walk: 0, roar: 0, crouch: 0, shake: 0, life: 0 };
  /** Wires still hold it (0..1 of their strength shown). */
  wired = 1;
  /** Speed on the floor, px/s, while `walk` is on (to the left). */
  pace = 0;
  onStep: ((x: number) => void) | null = null;

  constructor(private readonly scene: Phaser.Scene, readonly id: SkeletonId, placed: readonly BoneId[], calm: boolean) {
    const g = GIANTS[id];
    this.giant = g;
    this.calm = calm;
    this.root = scene.add.container(0, 0);
    this.shadow = scene.add.image((g.box.l + g.box.r) / 2, 4, 'glow').setTint(0x000000).setAlpha(0);
    this.shadow.setDisplaySize((g.box.r - g.box.l) * 1.05, 70);
    this.wires = scene.add.graphics();
    this.root.add([this.shadow, this.wires]);
    this.skin = id === 'flyer' ? scene.add.graphics() : null;
    // parents before children, whatever order they are listed in
    const left = [...g.parts];
    while (left.length) {
      const i = left.findIndex((p) => p.parent === null || this.order.some((q) => q.id === p.parent));
      if (i < 0) throw new Error(`${id}: a part hangs from nothing`);
      this.order.push(...left.splice(i, 1));
    }
    const joint = (pid: string): Pt => this.part(pid).joint;
    this.legs = g.legs.map((leg) => {
      const [h, k, a] = [joint(leg.upper), joint(leg.lower), joint(leg.foot)];
      const cross = (a[0] - h[0]) * (k[1] - h[1]) - (a[1] - h[1]) * (k[0] - h[0]);
      return { leg, hip: h, knee: k, ankle: a, l1: Math.hypot(k[0] - h[0], k[1] - h[1]), l2: Math.hypot(a[0] - k[0], a[1] - k[1]), side: Math.sign(cross) || 1, down: true };
    });
    this.eye = scene.add.image(0, 0, 'glow').setTint(0xffb23a).setBlendMode('ADD').setAlpha(0);
    this.glow = id === 'serpent' ? scene.add.image(0, 0, 'glow').setTint(0xffa12a).setBlendMode('ADD').setAlpha(0) : null;
    this.root.setAlpha(0);
    this.setPlaced(placed);
  }

  private readonly calm: boolean;

  private part(id: string): Part {
    const p = this.giant.parts.find((q) => q.id === id);
    if (!p) throw new Error(`${this.id} has no part ${id}`);
    return p;
  }

  get done(): boolean {
    return this.giant.parts.every((p) => this.placed.has(p.bone));
  }
  /** Every picture it needs is painted. */
  get ready(): boolean {
    return this.todo.length === 0;
  }

  setPlaced(bones: readonly BoneId[]): void {
    this.still = false;
    this.placed = new Set(bones);
    this.todo = this.giant.parts
      .map((part) => ({ part, ghost: !this.placed.has(part.bone) }))
      .filter(({ part, ghost }) => !(ghost ? this.ghosts : this.images).has(part.id));
    // the bones in the hand as well, so that dropping one never waits
    for (const p of this.giant.parts) {
      this.images.get(p.id)?.setVisible(this.placed.has(p.bone));
      this.ghosts.get(p.id)?.setVisible(!this.placed.has(p.bone));
    }
  }

  /** Paint what is missing for at most `ms` milliseconds. */
  bake(ms: number): void {
    if (this.ready) return;
    const until = performance.now() + ms;
    while (this.todo.length && performance.now() < until) {
      const { part, ghost } = this.todo.shift()!;
      bakePart(this.scene, this.id, part, ghost);
      const b = partBox(part);
      const img = this.scene.add.image(0, 0, partKey(this.id, part, ghost)).setScale(1 / K);
      img.setOrigin((part.joint[0] - b.x) / (img.width / K), (part.joint[1] - b.y) / (img.height / K));
      (ghost ? this.ghosts : this.images).set(part.id, img);
      this.root.add(img);
    }
    if (!this.ready) return;
    // paint order: shadow, wires, chalk, hide, bones from far to near, lights
    const by = (m: Map<string, Phaser.GameObjects.Image>): Phaser.GameObjects.Image[] => [...this.giant.parts].sort((a, b) => a.z - b.z).flatMap((p) => m.get(p.id) ?? []);
    for (const o of [this.shadow, this.wires, ...by(this.ghosts), ...(this.skin ? [this.skin] : []), ...by(this.images), this.eye, ...(this.glow ? [this.glow] : [])]) this.root.add(o).bringToTop(o);
    this.pose();
    if (this.root.alpha === 0) this.scene.tweens.add({ targets: this.root, alpha: 1, duration: this.calm ? 1 : 260 });
  }

  /** The middle of a bone's place, in the root's own units. */
  middle(bone: BoneId): { x: number; y: number } {
    const b = boneBox(this.id, bone);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }

  /** Show where `bone` goes (null: nowhere). */
  aim(bone: BoneId | null): void {
    for (const p of this.giant.parts) this.ghosts.get(p.id)?.setTint(p.bone === bone ? PALETTE.yellow : 0xffffff).setAlpha(p.bone === bone ? 1 : bone ? 0.55 : 1);
  }

  /** A knock: the bones near `bone` shiver. */
  jolt(bone: BoneId | null, amount = 1): void {
    if (this.calm) return;
    const m = bone ? this.middle(bone) : { x: 0, y: -200 };
    for (const p of this.giant.parts) this.jolts.set(p.id, amount * Math.max(0.25, 1 - Math.hypot(p.joint[0] - m.x, p.joint[1] - m.y) / 500));
  }

  /** A random point on it, in the root's own units (dust falls from there). */
  anywhere(): { x: number; y: number } {
    const p = this.giant.parts[Math.floor(Math.random() * this.giant.parts.length)]!;
    const b = partBox(p);
    return { x: b.x + Math.random() * b.w, y: b.y + Math.random() * b.h };
  }

  update(dt: number): void {
    if (!this.ready) return;
    this.clock += dt;
    if (this.pace > 0) this.stride += (dt * this.pace) / this.stepLength;
    for (const [k, v] of this.jolts) {
      const n = v - dt * 2.6;
      if (n <= 0) this.jolts.delete(k);
      else this.jolts.set(k, n);
    }
    if (this.drive.life > 0 || this.drive.shake > 0 || this.drive.crouch > 0 || this.jolts.size > 0 || !this.still) this.pose();
  }
  private still = false;

  /** Ground covered in one full step cycle, px. */
  private get stepLength(): number {
    return (this.id === 'rex' ? 190 : 150) / STANCE;
  }

  // ---------------------------------------------------------------- pose

  private pose(): void {
    const d = this.drive;
    const t = this.clock;
    this.still = d.life === 0 && d.shake === 0 && d.crouch === 0 && this.jolts.size === 0;
    const a: Angles = {};
    const body = { x: 0, y: 0, r: 0 };
    const life = this.calm ? d.life * 0.35 : d.life;
    this.gesture(a, body, t, { ...d, life });
    if (d.shake > 0) {
      // the whole thing shivers, light bones more than heavy ones
      body.r += Math.sin(t * 47) * 0.012 * d.shake;
      body.x += Math.sin(t * 53) * 3 * d.shake;
    }
    for (const p of this.order) {
      const shiver = (this.jolts.get(p.id) ?? 0) * 0.05 + d.shake * 0.022;
      const own = (a[p.id] ?? 0) + (shiver ? Math.sin(t * 61 + p.joint[0]) * shiver : 0);
      const up = p.parent === null ? null : this.world.get(p.parent)!;
      if (!up) this.world.set(p.id, { x: p.joint[0] + body.x, y: p.joint[1] + body.y, r: body.r + own });
      else {
        const j = this.part(p.parent!).joint;
        const [dx, dy] = [p.joint[0] - j[0], p.joint[1] - j[1]];
        const [c, s] = [Math.cos(up.r), Math.sin(up.r)];
        this.world.set(p.id, { x: up.x + dx * c - dy * s, y: up.y + dx * s + dy * c, r: up.r + own });
      }
    }
    for (const l of this.legs) this.stand(l, d);
    for (const p of this.order) {
      const w = this.world.get(p.id)!;
      this.images.get(p.id)?.setPosition(w.x, w.y).setRotation(w.r);
      this.ghosts.get(p.id)?.setPosition(w.x, w.y).setRotation(w.r);
    }
    this.lights(t, d);
  }

  /** Put a leg between its hip and its foot: planted, or on its way in a step. */
  private stand(l: Bone2, d: Drives): void {
    const h = this.world.get(l.leg.upper)!;
    const p = (this.stride + l.leg.phase) % 1;
    const reach = this.stepLength * STANCE;
    let dx: number;
    let lift = 0;
    let roll = 0;
    if (p < STANCE) dx = -reach / 2 + (p / STANCE) * reach;
    else {
      const q = (p - STANCE) / (1 - STANCE);
      dx = reach / 2 - (q * q * (3 - 2 * q)) * reach;
      lift = Math.sin(q * Math.PI) * 44;
      roll = Math.sin(q * Math.PI) * -0.45;
    }
    const down = p < STANCE;
    if (down && !l.down && d.walk > 0.5) this.onStep?.(l.ankle[0]);
    l.down = down;
    const a: Pt = [l.ankle[0] + dx * d.walk, l.ankle[1] - lift * d.walk];
    const k = knee([h.x, h.y], a, l.l1, l.l2, l.side);
    const turn = (p0: Pt, p1: Pt, q0: Pt, q1: Pt): number => Math.atan2(q1[1] - q0[1], q1[0] - q0[0]) - Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const r1 = turn(l.hip, l.knee, [h.x, h.y], k);
    const r2 = turn(l.knee, l.ankle, k, a);
    this.world.set(l.leg.upper, { x: h.x, y: h.y, r: r1 });
    this.world.set(l.leg.lower, { x: k[0], y: k[1], r: r2 });
    // the ankle follows the shin, so the bones stay joined even when the leg is at full stretch
    const [c, s] = [Math.cos(r2), Math.sin(r2)];
    const [ex, ey] = [l.ankle[0] - l.knee[0], l.ankle[1] - l.knee[1]];
    this.world.set(l.leg.foot, { x: k[0] + ex * c - ey * s, y: k[1] + ex * s + ey * c, r: roll * d.walk });
  }

  /** How each of them holds and moves itself. Positive angles turn clockwise: a head on the left goes up. */
  private gesture(a: Angles, body: { x: number; y: number; r: number }, t: number, d: Drives): void {
    const wave = (speed: number, shift = 0): number => Math.sin(t * speed - shift) * d.life;
    const step = Math.sin(this.stride * Math.PI * 4) * d.walk;
    const chain = (name: string, n: number, f: (i: number) => number): void => {
      for (let i = 0; i < n; i++) a[`${name}${i}`] = f(i);
    };
    const wag = Math.sin(t * 31) * d.shake;
    switch (this.id) {
      case 'mammoth':
        body.y = d.crouch * 92 + 2 + wave(1.5) * 2 + Math.abs(step) * 5 * d.walk;
        body.r = d.crouch * -0.06 + step * 0.012;
        a['skull'] = wave(0.7) * 0.05 + d.roar * 0.42 - d.crouch * 0.34 + step * 0.05 + wag * 0.05;
        chain('tail', 3, (i) => wave(1.3, i * 0.7) * 0.13 + d.roar * -0.2 + d.crouch * 0.12);
        break;
      case 'rex':
        body.y = d.crouch * 96 + 3 + wave(1.7) * 3 + Math.abs(step) * 8 * d.walk;
        body.r = d.roar * 0.13 - d.crouch * 0.1 + step * 0.02;
        chain('neck', 2, (i) => wave(0.9, i) * 0.04 + d.roar * 0.1 - d.crouch * 0.12 - step * 0.03);
        a['skull'] = wave(0.9, 2) * 0.05 - d.roar * 0.02 - d.crouch * 0.1 + wag * 0.05;
        a['jaw'] = -0.03 - Math.max(0, wave(0.45)) ** 8 * 0.2 - d.roar * (0.44 + Math.sin(t * 40) * 0.02) - d.crouch * 0.02;
        chain('tail', 4, (i) => wave(1.1, i * 0.8) * 0.07 - d.roar * 0.05 + d.crouch * 0.1 + Math.sin(this.stride * Math.PI * 2 - i * 0.7) * 0.07 * d.walk);
        a['armN'] = wave(2.3) * 0.08 + d.roar * 0.3;
        a['armF'] = wave(2.1, 1) * 0.08 + d.roar * 0.25;
        break;
      case 'plesio': {
        const w = 1.3 + d.walk * 2.4;
        const s = (shift: number): number => Math.sin(t * w - shift) * d.life * (1 + d.walk * 0.9);
        body.y = wave(1.3) * 10 + d.crouch * 40;
        body.r = wave(0.65) * 0.02 + s(0.6) * 0.03 * d.walk;
        chain('neck', 6, (i) => wave(0.8, i * 0.6) * 0.045 + d.roar * 0.07 - d.crouch * 0.05 - d.walk * 0.05);
        a['skull'] = wave(0.8, 4) * 0.06 + d.roar * 0.12 + wag * 0.06;
        chain('tail', 4, (i) => s(i * 0.8) * 0.07);
        a['finFN'] = s(0) * 0.26 + d.crouch * 0.2;
        a['finFF'] = s(0.5) * 0.24;
        a['finBN'] = s(1.6) * 0.24 - d.crouch * 0.2;
        a['finBF'] = s(2.1) * 0.22;
        break;
      }
      case 'longneck':
        body.y = d.crouch * 74 + 2 + wave(1.3) * 2 + Math.abs(step) * 5 * d.walk;
        body.r = step * 0.01 + d.roar * 0.02;
        chain('neck', 6, (i) => wave(0.6, i * 0.45) * 0.035 + d.roar * 0.05 - d.crouch * 0.13 + step * 0.014 + wag * 0.012);
        a['skull'] = wave(0.6, 3.4) * 0.09 + d.roar * 0.16 - d.crouch * 0.05;
        chain('tail', 5, (i) => wave(1, i * 0.7) * 0.07 + d.crouch * 0.05 - d.roar * 0.05);
        break;
      case 'flyer': {
        const f = (shift: number): number => Math.sin(t * (1.9 + d.walk * 4.2) - shift) * d.life * (0.45 + d.walk * 0.75 + d.roar * 0.3);
        body.y = f(-0.4) * 15 + d.crouch * 36;
        body.r = d.walk * -0.1;
        for (const [id, s] of [['wingN', 1], ['wingF', -1]] as const) {
          a[`${id}Up`] = -s * (f(0) * 0.3 - d.crouch * 0.35);
          a[`${id}Low`] = -s * (f(0.7) * 0.2 - d.crouch * 0.1);
          a[`${id}Tip`] = -s * (f(1.4) * 0.26 + d.crouch * 0.2);
        }
        a['legN'] = -wave(1.4) * 0.08 - d.walk * 0.1;
        a['legF'] = wave(1.4, 0.4) * 0.08 + d.walk * 0.1;
        chain('neck', 2, (i) => wave(0.9, i) * 0.06 + d.roar * 0.1 - d.crouch * 0.1);
        a['skull'] = wave(0.9, 2) * 0.07 + d.roar * 0.16 + wag * 0.05;
        break;
      }
      case 'serpent':
        chain('rise', 6, (i) => wave(0.9, i * 0.75) * 0.05 + (i < 3 ? 1 : -1) * d.roar * 0.05 + (i < 3 ? -1 : 1) * d.crouch * 0.2 + wag * 0.02 + Math.sin(t * 2.6 - i * 0.8) * 0.06 * d.walk);
        a['skull'] = wave(0.9, 4) * 0.07 + d.roar * 0.2 - d.crouch * 0.1;
        a['jaw'] = -0.04 - Math.max(0, wave(0.5)) ** 8 * 0.15 - d.roar * 0.4;
        chain('tail', 3, (i) => wave(1.5, i * 0.9) * 0.14 + Math.sin(t * 9) * 0.06 * d.roar);
        a['armN'] = wave(1.1, 1) * 0.09 + d.roar * 0.35;
        a['armF'] = -wave(1.1, 2) * 0.09 - d.roar * 0.35;
        break;
    }
  }

  private lights(t: number, d: Drives): void {
    const g = this.giant;
    const at = (part: string, x: number, y: number): { x: number; y: number } => {
      const w = this.world.get(part)!;
      const j = this.part(part).joint;
      const [c, s] = [Math.cos(w.r), Math.sin(w.r)];
      return { x: w.x + (x - j[0]) * c - (y - j[1]) * s, y: w.y + (x - j[0]) * s + (y - j[1]) * c };
    };
    const [ex, ey, er] = g.eye;
    const e = at('skull', ex, ey);
    // it blinks now and then
    const blink = Math.sin(t * 0.83) > 0.985 ? 0.1 : 1;
    this.eye.setPosition(e.x, e.y).setAlpha(d.life * blink * (0.9 + d.roar * 0.1)).setScale((er * (1.5 + d.roar * 0.8)) / 56);
    if (this.glow) {
      const c = at('core', -82, -298);
      this.glow.setPosition(c.x, c.y).setAlpha((this.placed.has('core') ? 0.18 : 0) + d.life * (0.45 + Math.sin(t * 2.2) * 0.12 + d.roar * 0.3)).setScale(1.5 + d.life * 0.5 + d.roar);
    }
    const hung = g.wires !== undefined;
    this.shadow.setAlpha(this.placed.size === 0 ? 0 : hung ? 0.4 : 0.35 + 0.5 * (this.placed.size > 3 ? 1 : 0.4));
    this.wires.clear();
    if (g.wires && this.wired > 0 && this.placed.size > 0) {
      this.wires.lineStyle(2, 0xcdb894, 0.55 * this.wired);
      for (const [x, y] of g.wires) this.wires.lineBetween(x, y, x, -1400);
      this.wires.fillStyle(0xe9d2a8, 0.8 * this.wired);
      for (const [x, y] of g.wires) this.wires.fillCircle(x, y, 4);
    }
    if (this.skin) this.hide(at, d);
  }

  /** The thin hide of the flyer's wings, stretched between its bones wherever they are. */
  private hide(at: (part: string, x: number, y: number) => { x: number; y: number }, d: Drives): void {
    const g = this.skin!;
    g.clear();
    for (const [id, bone, s] of [['wingF', 'wingFar', -1], ['wingN', 'wing', 1]] as const) {
      if (!this.placed.has(bone) || !this.placed.has('chest')) continue;
      const X = (x: number): number => 20 + s * x;
      const p = [at(`${id}Up`, X(24), -378), at(`${id}Up`, X(75), -424), at(`${id}Low`, X(142), -468), at(`${id}Low`, X(202), -446), at(`${id}Tip`, X(268), -382), at(`${id}Tip`, X(313), -298), at(`${id}Tip`, X(333), -206), at(`${id}Tip`, X(318), -72)];
      const hip = at('chest', X(20), -236);
      const tip = p[p.length - 1]!;
      // the trailing edge hangs in two bows from the wing tip to the hip
      const knob = { x: (tip.x + hip.x) / 2 + s * 10, y: Math.min(tip.y, hip.y) - 26 };
      const bow = (m: { x: number; y: number }, n: { x: number; y: number }, lift: number): { x: number; y: number }[] =>
        Array.from({ length: 8 }, (_, i) => {
          const q = (i + 1) / 8;
          return { x: m.x + (n.x - m.x) * q, y: m.y + (n.y - m.y) * q - Math.sin(q * Math.PI) * lift };
        });
      const edge = [...bow(tip, knob, 40), ...bow(knob, hip, 34)];
      const a = 0.2 + d.life * 0.06;
      g.fillStyle(0xe2a878, a).fillPoints([...p, ...edge] as Phaser.Math.Vector2[], true);
      g.lineStyle(2.5, 0xf6d9b8, 0.45).strokePoints([tip, ...edge] as Phaser.Math.Vector2[], false);
      g.lineStyle(1.5, 0xf6d9b8, 0.2);
      for (const [i, j] of [[3, 7], [4, 4], [5, 2], [2, 11]] as const) g.lineBetween(p[i]!.x, p[i]!.y, edge[j]!.x, edge[j]!.y);
    }
  }

  destroy(): void {
    this.root.destroy();
  }
}
