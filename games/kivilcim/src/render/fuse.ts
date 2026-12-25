/**
 * Fuse cord. Progress bars are fuses: the burnt stretch glows, a live spark sits where the fire
 * has got to, the rest is cold cord. Dividers are plain cord, and a spark can run round a closed
 * path (the PLAY tube). The cord is one baked texture shown through crops; nothing is redrawn.
 */
import Phaser from 'phaser';
import { ensureCanvasArt } from './canvasArt';
import { isCalm } from './calm';
import { rgba } from './material';
import { sparksOf } from './sparks';

const LEN = 800;
const TH = 44;
const K = 1.5;
const scratch = new Phaser.GameObjects.Components.TransformMatrix();

/** Twisted strands along a straight cord of half-thickness r, centred on y. */
function cord(c: CanvasRenderingContext2D, len: number, y: number, r: number, hot: boolean): void {
  const g = c.createLinearGradient(0, y - r, 0, y + r);
  if (hot) {
    g.addColorStop(0, '#ff9a34');
    g.addColorStop(0.4, '#ffe7a0');
    g.addColorStop(1, '#e2480f');
  } else {
    g.addColorStop(0, '#b08a7a');
    g.addColorStop(0.35, '#7d5a62');
    g.addColorStop(1, '#2e1a34');
  }
  c.save();
  c.beginPath();
  c.roundRect(0, y - r, len, r * 2, r * 0.7);
  c.fillStyle = g;
  c.fill();
  c.clip();
  c.strokeStyle = hot ? 'rgba(168,44,8,0.62)' : 'rgba(18,6,28,0.6)';
  c.lineWidth = r * 0.42;
  const step = r * 1.5;
  for (let x = -r * 2; x < len + r * 2; x += step) {
    c.beginPath();
    c.moveTo(x, y + r + 1);
    c.quadraticCurveTo(x + r * 0.9, y, x + r * 1.7, y - r - 1);
    c.stroke();
  }
  c.restore();
}

function ensureFuse(scene: Phaser.Scene): void {
  ensureCanvasArt(scene);
  if (scene.textures.exists('fuse-cold')) return;
  for (const hot of [false, true]) {
    const t = scene.textures.createCanvas(hot ? 'fuse-hot' : 'fuse-cold', LEN * K, TH * K);
    if (!t) continue;
    const c = t.context;
    c.scale(K, K);
    if (hot) {
      const g = c.createLinearGradient(0, 0, 0, TH);
      g.addColorStop(0, 'rgba(255,110,20,0)');
      g.addColorStop(0.5, 'rgba(255,130,30,0.55)');
      g.addColorStop(1, 'rgba(255,110,20,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, LEN, TH);
    } else {
      c.fillStyle = 'rgba(8,0,16,0.55)';
      c.beginPath();
      c.roundRect(0, TH / 2 - 5, LEN, 17, 8);
      c.fill();
    }
    cord(c, LEN, TH / 2, 8, hot);
    t.refresh();
  }
  const cap = scene.textures.createCanvas('fuse-cap', 18 * K, 36 * K);
  if (cap) {
    const c = cap.context;
    c.scale(K, K);
    const g = c.createLinearGradient(0, 4, 0, 32);
    g.addColorStop(0, rgba(0xf6dc9c));
    g.addColorStop(0.4, rgba(0xc9964a));
    g.addColorStop(1, rgba(0x5c3a1b));
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(2, 5, 14, 26, 4);
    c.fill();
    c.fillStyle = 'rgba(20,4,20,0.45)';
    c.fillRect(6, 6, 1.8, 24);
    c.fillRect(10.5, 6, 1.8, 24);
    cap.refresh();
  }
}

/** The live end of a fuse: a flickering glow and a small white star that sheds sparks. */
class Head {
  readonly glow: Phaser.GameObjects.Image;
  readonly core: Phaser.GameObjects.Image;
  private drip = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly size: number,
  ) {
    this.glow = scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff8a2a);
    this.core = scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff3c4);
  }

  set(x: number, y: number, on: boolean): void {
    this.glow.setPosition(x, y).setVisible(on);
    this.core.setPosition(x, y).setVisible(on);
  }

  tick(now: number, dt: number, rate: number, calm: boolean): void {
    const f = calm ? 1 : 0.82 + 0.18 * Math.sin(now / 31) + 0.1 * Math.sin(now / 13);
    this.glow.setScale(this.size * 0.62 * f).setAlpha(0.95);
    this.core.setScale(this.size * 0.26 * f);
    if (calm || rate <= 0 || !this.glow.visible) return;
    this.drip += dt * rate;
    if (this.drip < 1) return;
    this.drip = 0;
    this.glow.getWorldTransformMatrix(scratch);
    sparksOf(this.scene).burst(scratch.tx, scratch.ty, 1, HEAD_SPARK);
  }
}
const HEAD_SPARK = { speed: 170, life: 0.38, gravity: 420, size: 0.7 };

/** Is everything up the chain shown? A fuse on a hidden card must not shed sparks. */
function shown(o: Phaser.GameObjects.GameObject & { visible: boolean; alpha: number; parentContainer: Phaser.GameObjects.Container | null }): boolean {
  if (!o.visible || o.alpha < 0.5) return false;
  for (let p = o.parentContainer; p; p = p.parentContainer) if (!p.visible || p.alpha < 0.5) return false;
  return true;
}

export class Fuse extends Phaser.GameObjects.Container {
  private readonly cold: Phaser.GameObjects.Image;
  private readonly hot: Phaser.GameObjects.Image;
  private readonly head: Head;
  private readonly calm: boolean;
  private k = 0;
  /** Sparks per second off the live end (0 = none: the HUD, so nothing falls into the path). */
  rate = 9;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    /** Length of cord between the caps. */
    readonly len: number,
    thick = 1,
    caps = true,
  ) {
    super(scene, x, y);
    ensureFuse(scene);
    this.calm = isCalm(scene);
    const s = 1 / K;
    this.cold = scene.add.image(0, 0, 'fuse-cold').setOrigin(0, 0.5).setScale(s, s * thick);
    this.hot = scene.add.image(0, 0, 'fuse-hot').setOrigin(0, 0.5).setScale(s, s * thick);
    this.head = new Head(scene, thick);
    this.add([this.cold, this.hot]);
    if (caps) for (const cx of [-5, len + 5]) this.add(scene.add.image(cx, 0, 'fuse-cap').setScale(s, s * thick));
    this.add([this.head.glow, this.head.core]);
    this.set(0);
    scene.add.existing(this);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick);
    this.once(Phaser.GameObjects.Events.DESTROY, () => scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick));
  }

  get value(): number {
    return this.k;
  }

  /** Burnt share 0..1. At 1 the whole cord glows and the spark goes out. */
  set(k: number): this {
    this.k = Math.min(1, Math.max(0, k));
    const at = this.len * this.k;
    this.cold.setVisible(this.k < 1).setCrop(at * K, 0, (this.len - at) * K, TH * K);
    this.hot.setVisible(this.k > 0).setCrop(0, 0, at * K, TH * K);
    this.head.set(at, 0, this.k > 0.002 && this.k < 0.999);
    return this;
  }

  /** Show the whole cord cold, with the burnt stretch over it at this strength (1 = burning). */
  cool(a: number): this {
    if (a < 1) this.cold.setVisible(true).setCrop(0, 0, this.len * K, TH * K);
    this.hot.setAlpha(a);
    return this;
  }

  /** The fire runs to k. */
  burnTo(k: number, duration = 600, delay = 0): this {
    if (this.calm) return this.set(k);
    const o = { v: this.k };
    this.scene.tweens.add({ targets: o, v: k, duration, delay, ease: 'Cubic.easeOut', onUpdate: () => this.active && this.set(o.v), onComplete: () => this.active && this.set(k) });
    return this;
  }

  private readonly tick = (now: number, delta: number): void => {
    if (!this.visible || this.k <= 0) return;
    this.head.tick(now, delta / 1000, this.rate > 0 && shown(this) ? this.rate : 0, this.calm);
  };
}

/** Plain cord as a divider. */
export function fuseRule(scene: Phaser.Scene, x: number, y: number, len: number, thick = 0.7): Phaser.GameObjects.Image {
  ensureFuse(scene);
  return scene.add.image(x, y, 'fuse-cold').setOrigin(0, 0.5).setScale(1 / K, thick / K).setCrop(0, 0, Math.min(LEN, len) * K, TH * K);
}

const TAIL = 16;

/**
 * Cord laid round a closed rounded box, with a spark that keeps running along it. The stretch
 * behind the spark still glows and cools (a fixed string of lights), so the ring never burns out.
 */
export class FuseRing extends Phaser.GameObjects.Container {
  private readonly xs = new Float32Array(256);
  private readonly ys = new Float32Array(256);
  private readonly tail: Phaser.GameObjects.Image[] = [];
  private readonly head: Head;
  private readonly calm: boolean;
  private at = 0;
  /** Laps per second. */
  pace = 0.32;
  lit = true;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, r: number) {
    super(scene, x, y);
    ensureFuse(scene);
    this.calm = isCalm(scene);
    const n = this.xs.length;
    const per = 2 * (w + h - 4 * r) + 2 * Math.PI * r;
    for (let i = 0; i < n; i++) pointOn((i / n) * per, w, h, r, i, this.xs, this.ys);
    const key = `fuse-ring:${w}x${h}`;
    if (!scene.textures.exists(key)) {
      const pad = 16;
      const t = scene.textures.createCanvas(key, Math.ceil((w + pad * 2) * K), Math.ceil((h + pad * 2) * K));
      if (t) {
        const c = t.context;
        c.scale(K, K);
        c.translate(pad + w / 2, pad + h / 2);
        ringCord(c, this.xs, this.ys);
        t.refresh();
      }
    }
    this.add(scene.add.image(0, 0, key).setScale(1 / K));
    for (let i = 0; i < TAIL; i++) {
      const img = scene.add
        .image(0, 0, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(i < 4 ? 0xffd070 : i < 9 ? 0xff8a2a : 0xc8380f)
        .setScale(0.34 - i * 0.012)
        .setAlpha(0.85 * (1 - i / TAIL));
      this.tail.push(img);
      this.add(img);
    }
    this.head = new Head(scene, 1.25);
    this.add([this.head.glow, this.head.core]);
    scene.add.existing(this);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick);
    this.once(Phaser.GameObjects.Events.DESTROY, () => scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick));
  }

  private readonly tick = (now: number, delta: number): void => {
    if (!shown(this)) return;
    const n = this.xs.length;
    if (!this.calm) this.at = (this.at + (delta / 1000) * this.pace) % 1;
    const base = this.at * n;
    const i0 = Math.floor(base) % n;
    this.head.set(this.xs[i0]!, this.ys[i0]!, this.lit);
    this.head.tick(now, delta / 1000, 16, this.calm);
    for (let i = 0; i < TAIL; i++) {
      const j = (i0 - (i + 1) * 3 + n * 2) % n;
      this.tail[i]!.setPosition(this.xs[j], this.ys[j]).setVisible(this.lit);
    }
  };
}

/** Point at distance d along a rounded box centred on 0,0, clockwise from the top left. */
function pointOn(d: number, w: number, h: number, r: number, i: number, xs: Float32Array, ys: Float32Array): void {
  const sw = w - 2 * r;
  const sh = h - 2 * r;
  const q = (Math.PI * r) / 2;
  let k = d;
  const put = (x: number, y: number): void => {
    xs[i] = x;
    ys[i] = y;
  };
  const arc = (cx: number, cy: number, a0: number): void => put(cx + Math.cos(a0 + k / r) * r, cy + Math.sin(a0 + k / r) * r);
  if (k < sw) return put(-sw / 2 + k, -h / 2);
  k -= sw;
  if (k < q) return arc(sw / 2, -sh / 2, -Math.PI / 2);
  k -= q;
  if (k < sh) return put(w / 2, -sh / 2 + k);
  k -= sh;
  if (k < q) return arc(sw / 2, sh / 2, 0);
  k -= q;
  if (k < sw) return put(sw / 2 - k, h / 2);
  k -= sw;
  if (k < q) return arc(-sw / 2, sh / 2, Math.PI / 2);
  k -= q;
  if (k < sh) return put(-w / 2, sh / 2 - k);
  k -= sh;
  arc(-sw / 2, -sh / 2, Math.PI);
}

function ringCord(c: CanvasRenderingContext2D, xs: Float32Array, ys: Float32Array): void {
  const n = xs.length;
  const path = (dy: number): void => {
    c.beginPath();
    for (let i = 0; i < n; i++) c.lineTo(xs[i]!, ys[i]! + dy);
    c.closePath();
  };
  c.lineJoin = 'round';
  for (const [w, dy, col] of [
    [13, 4, 'rgba(8,0,16,0.5)'],
    [11, 0, '#2e1a34'],
    [8, -0.5, '#7d5a62'],
    [3, -2, '#c49c86'],
  ] as const) {
    path(dy);
    c.lineWidth = w;
    c.strokeStyle = col;
    c.stroke();
  }
  // the twist of the strands
  c.strokeStyle = 'rgba(22,8,32,0.62)';
  c.lineWidth = 2.6;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 1) % n;
    const tx = xs[j]! - xs[i]!;
    const ty = ys[j]! - ys[i]!;
    const l = Math.hypot(tx, ty) || 1;
    const nx = -ty / l;
    const ny = tx / l;
    c.beginPath();
    c.moveTo(xs[i]! + nx * 6 - (tx / l) * 3, ys[i]! + ny * 6 - (ty / l) * 3);
    c.lineTo(xs[i]! - nx * 6 + (tx / l) * 3, ys[i]! - ny * 6 + (ty / l) * 3);
    c.stroke();
  }
}
