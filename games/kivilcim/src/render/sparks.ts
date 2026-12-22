/**
 * Struck sparks for every screen: short hot streaks that fly, fall and cool from white through
 * gold to red. One fixed pool per scene over typed arrays, driven by the scene's own update
 * event, so any button, fuse or stamp can throw some without allocating.
 */
import { getContext } from '@oyun/core';
import Phaser from 'phaser';

const N = 72;
const STRIDE = 5;
const COOL = [0xfffbe6, 0xffe08a, 0xffb03a, 0xff7a1f, 0xc93a12] as const;

export interface BurstOptions {
  /** px/s at the start (each spark takes 45–100 % of it). */
  speed?: number;
  /** Direction (rad, 0 = right) and half-width of the fan. Default: all round. */
  angle?: number;
  spread?: number;
  /** Seconds a spark lives. */
  life?: number;
  gravity?: number;
  size?: number;
}

const DEFAULTS: Required<BurstOptions> = { speed: 340, angle: 0, spread: Math.PI, life: 0.42, gravity: 760, size: 1 };

export class SparkPool {
  private readonly imgs: Phaser.GameObjects.Image[] = [];
  private readonly st = new Float32Array(N * STRIDE);
  private readonly calm: boolean;
  private next = 0;
  private live = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    depth: number,
  ) {
    this.calm = getContext(scene.game).reducedMotion;
    ensureStreak(scene);
    for (let i = 0; i < N; i++) this.imgs.push(scene.add.image(0, 0, 'spark-streak').setOrigin(0.8, 0.5).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setScrollFactor(0).setVisible(false));
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.update);
      pools.delete(scene);
    });
  }

  /** Throw n sparks from (x, y), screen px. A few at most with reduced motion. */
  burst(x: number, y: number, n: number, o: BurstOptions = DEFAULTS): void {
    const count = this.calm ? Math.min(2, n) : n;
    const spread = o.spread ?? DEFAULTS.spread;
    const angle = o.angle ?? DEFAULTS.angle;
    const speed = o.speed ?? DEFAULTS.speed;
    const life = o.life ?? DEFAULTS.life;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % N;
      const img = this.imgs[i]!;
      if (!img.visible) this.live++;
      const a = angle + (Math.random() * 2 - 1) * spread;
      const v = speed * (0.45 + Math.random() * 0.55);
      const j = i * STRIDE;
      this.st[j] = Math.cos(a) * v;
      this.st[j + 1] = Math.sin(a) * v;
      this.st[j + 2] = 0;
      this.st[j + 3] = life * (0.55 + Math.random() * 0.45);
      this.st[j + 4] = o.gravity ?? DEFAULTS.gravity;
      img.setVisible(true).setPosition(x, y).setData('k', o.size ?? 1);
      this.place(img, j);
    }
  }

  private place(img: Phaser.GameObjects.Image, j: number): void {
    const vx = this.st[j]!;
    const vy = this.st[j + 1]!;
    const t = this.st[j + 2]! / this.st[j + 3]!;
    const k = img.getData('k') as number;
    const v = Math.sqrt(vx * vx + vy * vy);
    img
      .setRotation(Math.atan2(vy, vx))
      .setScale(k * (0.25 + Math.min(1.1, v / 420)) * (1 - t * 0.5), k * (1 - t * 0.6))
      .setAlpha(1 - t * t)
      .setTint(COOL[Math.min(COOL.length - 1, Math.floor(t * COOL.length))]);
  }

  private readonly update = (_t: number, delta: number): void => {
    if (this.live === 0) return;
    const dt = Math.min(0.05, delta / 1000);
    const drag = Math.pow(0.12, dt);
    for (let i = 0; i < N; i++) {
      const img = this.imgs[i]!;
      if (!img.visible) continue;
      const j = i * STRIDE;
      this.st[j + 2]! += delta / 1000;
      if (this.st[j + 2]! >= this.st[j + 3]!) {
        img.setVisible(false);
        this.live--;
        continue;
      }
      this.st[j]! *= drag;
      this.st[j + 1] = this.st[j + 1]! * drag + this.st[j + 4]! * dt;
      img.setPosition(img.x + this.st[j]! * dt, img.y + this.st[j + 1]! * dt);
      this.place(img, j);
    }
  };
}

const pools = new Map<Phaser.Scene, SparkPool>();

/** The scene's spark pool, made on first use. */
export function sparksOf(scene: Phaser.Scene, depth = 900): SparkPool {
  let p = pools.get(scene);
  if (!p) {
    p = new SparkPool(scene, depth);
    pools.set(scene, p);
  }
  return p;
}

function ensureStreak(scene: Phaser.Scene): void {
  if (scene.textures.exists('spark-streak')) return;
  const t = scene.textures.createCanvas('spark-streak', 56, 12);
  if (!t) return;
  const c = t.context;
  const g = c.createLinearGradient(0, 0, 56, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.88, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, 6);
  c.quadraticCurveTo(40, 1, 50, 2.5);
  c.quadraticCurveTo(57, 6, 50, 9.5);
  c.quadraticCurveTo(40, 11, 0, 6);
  c.fill();
  t.refresh();
}
