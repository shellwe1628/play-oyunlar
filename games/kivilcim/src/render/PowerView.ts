/**
 * How the powers of Endless and Dive look. Plain data in, drawing only:
 *   setPickups(list)      the pickups of the track ({ kind, x, y }, shaft px, ascending y; the
 *                         index in the list is the pickup's id)
 *   update(frame)         every frame: which are taken, where the spark is, what is active
 *   took / broke          one-shot effects
 * In the shaft a power is a paper shell with a gold sign, unlike any hazard or gem. Around the
 * spark: a shield is a thin brass ring, the magnet draws field arcs inwards, slow time cools the
 * rim of the screen. None of them fills the corridor. The HUD shows one tin per active power with
 * its fuse burning down round it. A fixed pool of images; the arcs are the only thing redrawn.
 */
import type Phaser from 'phaser';
import { POWER_R, POWERS, type PowerKind, type PowerPickup } from '../sim/powers';
import { HEAT } from '../textures';
import { artImage, grain, piece, rgba } from './material';
import { isCalm } from './calm';
import { sparksOf } from './sparks';

export interface PowerFrame {
  now: number;
  pulse: number;
  /** Height of the spark and the stretch of shaft on screen (shaft px). */
  y: number;
  below: number;
  above: number;
  /** One flag per pickup, or null when powers are off. */
  taken: Uint8Array | null;
  /** Spark on screen, the view's zoom, and -1 while the view is mirrored top to bottom. */
  sx: number;
  sy: number;
  zoom: number;
  upright: number;
  shield: boolean;
  /** What is left of each effect, 1 → 0 (0 = off). */
  guard: number;
  magnet: number;
  slow: number;
  /** Seconds left of magnet and slow, for the number in the HUD. */
  magnetSecs: number;
  slowSecs: number;
  /** Depth of slow time now, 0..1. */
  slowDepth: number;
  /** Magnet's reach (shaft px). */
  reach: number;
  /** The run is on screen (not the title or a card). */
  live: boolean;
}

const POOL = 4;
const SLOT = 74;

interface Slot {
  kind: PowerKind;
  root: Phaser.GameObjects.Container;
  text: Phaser.GameObjects.Text;
  on: boolean;
  secs: number;
}

/** The aerial shell a power is packed in: a paper ball, a brass band, room for its sign. */
function drawShell(c: CanvasRenderingContext2D, d: number): void {
  const r = d / 2;
  c.save();
  c.shadowColor = 'rgba(255,170,60,0.95)';
  c.shadowBlur = 26;
  c.fillStyle = rgba(HEAT.gold);
  c.beginPath();
  c.arc(r, r, r, 0, Math.PI * 2);
  c.fill();
  c.restore();
  const rim = c.createLinearGradient(0, 0, 0, d);
  rim.addColorStop(0, rgba(0xfff0c0));
  rim.addColorStop(0.5, rgba(HEAT.gold));
  rim.addColorStop(1, rgba(0xb06a1c));
  c.fillStyle = rim;
  c.beginPath();
  c.arc(r, r, r, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.beginPath();
  c.arc(r, r, r - 5, 0, Math.PI * 2);
  c.clip();
  const face = c.createRadialGradient(r * 0.8, r * 0.6, 2, r, r, r);
  face.addColorStop(0, rgba(0x6a2f5c));
  face.addColorStop(1, rgba(0x220c34));
  c.fillStyle = face;
  c.fillRect(0, 0, d, d);
  grain(c, 0, 0, d, d, 0.25);
  c.restore();
}

export class PowerView {
  private list: readonly PowerPickup[] = [];
  private readonly shells: { root: Phaser.GameObjects.Container; sign: Phaser.GameObjects.Image; id: number }[] = [];
  private from = 0;
  private readonly slots: Slot[] = [];
  private readonly arcs: Phaser.GameObjects.Graphics;
  private readonly bubble: Phaser.GameObjects.Image;
  private readonly field: Phaser.GameObjects.Image[] = [];
  private readonly shards: Phaser.GameObjects.Image[] = [];
  private readonly cool: Phaser.GameObjects.Image;
  private readonly calm: boolean;
  private bubbleK = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    /** The scrolling shaft container (y grows downwards: height h sits at -h). */
    world: Phaser.GameObjects.Container,
    /** HUD container, and where its row of tins is centred. */
    hud: Phaser.GameObjects.Container,
    private readonly hx: number,
    private readonly hy: number,
    label: (x: number, y: number) => Phaser.GameObjects.Text,
  ) {
    this.calm = isCalm(scene);
    const { width, height } = scene.scale;
    const d = POWER_R * 2 + 8;
    for (let i = 0; i < POOL; i++) {
      const sign = scene.add.image(0, 0, 'pw-shield').setScale(0.5).setTint(0xfff0c8);
      const root = scene.add.container(0, 0, [artImage(scene, 0, 0, 'power-shell', d, d, (c) => drawShell(c, d)), sign]).setVisible(false);
      world.add(root);
      this.shells.push({ root, sign, id: -1 });
    }
    // Slow time cools the edges of the screen; the corridor keeps its colours.
    this.cool = scene.add.image(0, 0, 'edge-frame').setOrigin(0, 0).setDisplaySize(width, height).setDepth(95.5).setTint(0x1c3f8c).setAlpha(0);
    for (let i = 0; i < 3; i++) {
      const ring = artImage(scene, 0, 0, 'power-field', 232, 232, (c) => {
        // a thin dashed line: a pull, not a wall
        c.strokeStyle = '#ffffff';
        c.lineWidth = 3.5;
        c.lineCap = 'round';
        for (let k = 0; k < 24; k++) {
          c.beginPath();
          c.arc(116, 116, 112, (k * Math.PI) / 12, ((k + 0.45) * Math.PI) / 12);
          c.stroke();
        }
      });
      this.field.push(ring.setTint(HEAT.gold).setDepth(9.8).setVisible(false));
    }
    this.bubble = artImage(scene, 0, 0, 'power-bubble', 96, 96, (c) => {
      const g = c.createRadialGradient(48, 48, 30, 48, 48, 48);
      g.addColorStop(0, 'rgba(255,220,130,0)');
      g.addColorStop(0.82, 'rgba(255,210,110,0.20)');
      g.addColorStop(1, 'rgba(255,240,190,0.55)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(48, 48, 46, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = rgba(0xffe9b0);
      c.lineWidth = 3.5;
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(48, 48, 39, -2.5, -1.7);
      c.stroke();
    });
    this.bubble.setDepth(11.5).setVisible(false);
    for (let i = 0; i < 9; i++) this.shards.push(scene.add.image(0, 0, 'shard-arc').setTint(0xffe3a0).setDepth(12).setVisible(false));
    this.arcs = scene.add.graphics();
    for (const kind of POWERS) {
      const text = label(SLOT / 2 + 2, SLOT / 2 - 2);
      const root = scene.add.container(hx, hy, [piece(scene, 0, 0, SLOT, SLOT, 'lid', 0x32184a), scene.add.image(0, 0, `pw-${kind}`).setScale(0.44).setTint(HEAT.gold), text]).setVisible(false);
      hud.add(root);
      this.slots.push({ kind, root, text, on: false, secs: -1 });
    }
    hud.add(this.arcs);
  }

  setPickups(list: readonly PowerPickup[]): void {
    this.list = list;
    this.from = 0;
    for (const s of this.shells) {
      s.id = -1;
      s.root.setVisible(false);
    }
  }

  /** A new run: everything off, all pickups back. */
  reset(): void {
    this.from = 0;
    this.bubbleK = 0;
    this.bubble.setVisible(false);
    this.cool.setAlpha(0);
    for (const s of this.shards) {
      this.scene.tweens.killTweensOf(s);
      s.setVisible(false);
    }
    for (const s of this.slots) {
      s.on = false;
      s.secs = -1;
      this.scene.tweens.killTweensOf(s.root);
      s.root.setVisible(false);
    }
  }

  update(f: PowerFrame): void {
    this.drawPickups(f);
    this.drawAura(f);
    this.drawHud(f);
  }

  private drawPickups(f: PowerFrame): void {
    let n = 0;
    if (f.taken) {
      while (this.from < this.list.length && this.list[this.from]!.y < f.y - f.below - 60) this.from++;
      for (let i = this.from; i < this.list.length && n < POOL; i++) {
        const p = this.list[i]!;
        if (p.y > f.y + f.above + 60) break;
        if (f.taken[i] === 1) continue;
        const s = this.shells[n++]!;
        if (s.id !== i) {
          s.id = i;
          s.sign.setTexture(`pw-${p.kind}`);
        }
        const bob = this.calm ? 0 : Math.sin(f.now / 260 + i) * 5;
        s.root
          .setVisible(true)
          .setPosition(p.x, -p.y + bob)
          .setScale(1 + 0.08 * f.pulse, (1 + 0.08 * f.pulse) * f.upright);
      }
    }
    for (; n < POOL; n++) {
      const s = this.shells[n]!;
      s.id = -1;
      s.root.setVisible(false);
    }
  }

  private drawAura(f: PowerFrame): void {
    // The shield: up with a small overshoot; after it broke it blinks for as long as it still guards.
    const want = f.live && (f.shield || f.guard > 0);
    this.bubbleK = want ? Math.min(1, this.bubbleK + 0.14) : 0;
    this.bubble.setVisible(want);
    if (want) {
      const blink = f.guard > 0 && !f.shield ? (Math.sin(f.now / (f.guard < 0.35 ? 34 : 62)) > 0 ? 0.85 : 0.25) : 1;
      const k = this.bubbleK;
      this.bubble
        .setPosition(f.sx, f.sy)
        .setScale(((0.4 + 0.6 * k + 0.25 * Math.sin(Math.PI * k)) * f.zoom * (0.98 + 0.04 * f.pulse)) / 1.5)
        .setAlpha(blink)
        .setRotation(this.calm ? 0 : f.now / 900);
    }
    // The magnet: three rings that keep closing in from its reach.
    const mag = f.live && f.magnet > 0;
    for (let i = 0; i < this.field.length; i++) {
      const ring = this.field[i]!.setVisible(mag);
      if (!mag) continue;
      const t = this.calm ? (i + 1) / 3 : (f.now / 1100 + i / 3) % 1;
      const r = f.reach * f.zoom * (1 - t * 0.8);
      const fade = Math.min(1, f.magnet * 8);
      ring.setPosition(f.sx, f.sy).setScale((r * 2) / 224 / 1.5).setRotation(i * 0.16).setAlpha((this.calm ? 0.4 : 0.8 * Math.sin(Math.PI * t)) * fade);
    }
    this.cool.setAlpha(f.live ? f.slowDepth * 0.7 : 0);
  }

  private drawHud(f: PowerFrame): void {
    let shown = 0;
    for (const s of this.slots) if (this.leftOf(s.kind, f) > 0) shown++;
    this.arcs.clear();
    let k = 0;
    for (const s of this.slots) {
      const left = this.leftOf(s.kind, f);
      const on = left > 0;
      if (on !== s.on) {
        s.on = on;
        this.scene.tweens.killTweensOf(s.root);
        if (on) {
          s.root.setVisible(true).setAlpha(1).setScale(this.calm ? 1 : 0.4);
          if (!this.calm) this.scene.tweens.add({ targets: s.root, scale: 1, duration: 220, ease: 'Back.easeOut' });
        } else this.scene.tweens.add({ targets: s.root, scale: this.calm ? 1 : 1.35, alpha: 0, duration: 160, onComplete: () => s.root.setVisible(false) });
      }
      if (!on) continue;
      const x = this.hx + (k - (shown - 1) / 2) * (SLOT + 26);
      k++;
      s.root.x += (x - s.root.x) * 0.35;
      const secs = s.kind === 'magnet' ? f.magnetSecs : s.kind === 'slow' ? f.slowSecs : 0;
      const whole = Math.ceil(secs);
      if (whole !== s.secs) {
        s.secs = whole;
        s.text.setText(whole > 0 ? `${whole}` : '');
      }
      // The fuse round the tin: what is left of it, live end first.
      const g = this.arcs;
      const R = SLOT / 2 + 7;
      const a0 = -Math.PI / 2;
      const a1 = a0 + Math.PI * 2 * left;
      g.lineStyle(9, 0x12041e, 0.7).beginPath().arc(s.root.x, this.hy, R, 0, Math.PI * 2).strokePath();
      g.lineStyle(6, left < 0.25 && Math.sin(f.now / 70) > 0 ? 0xff5a2a : HEAT.ember, 1).beginPath().arc(s.root.x, this.hy, R, a0, a1).strokePath();
      if (left < 1) g.fillStyle(0xfff3c4, 1).fillCircle(s.root.x + Math.cos(a1) * R, this.hy + Math.sin(a1) * R, 5.5);
    }
  }

  private leftOf(kind: PowerKind, f: PowerFrame): number {
    if (kind === 'shield') return f.shield ? 1 : f.guard;
    return kind === 'magnet' ? f.magnet : f.slow;
  }

  /** A pickup was taken: its sign flies to the HUD out of a puff of sparks. */
  took(kind: PowerKind, x: number, y: number): void {
    sparksOf(this.scene).burst(x, y, this.calm ? 2 : 18, { speed: 520, life: 0.45 });
    if (this.calm) return;
    const fly = this.scene.add.image(x, y, `pw-${kind}`).setTint(HEAT.gold).setDepth(160).setScale(0.6);
    this.scene.tweens.add({
      targets: fly,
      props: { x: { value: this.hx, ease: 'Sine.easeIn' }, y: { value: this.hy, ease: 'Cubic.easeIn' }, scale: { value: 0.44, ease: 'Linear' } },
      duration: 320,
      onComplete: () => fly.destroy(),
    });
  }

  /** The shield took a hit: its ring breaks into arcs. */
  broke(x: number, y: number): void {
    sparksOf(this.scene).burst(x, y, this.calm ? 2 : 26, { speed: 760, life: 0.5 });
    if (this.calm) return;
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i]!;
      const a = (i / this.shards.length) * Math.PI * 2;
      this.scene.tweens.killTweensOf(s);
      s.setVisible(true).setPosition(x + Math.cos(a) * 44, y + Math.sin(a) * 44).setRotation(a).setAlpha(1).setScale(1.2);
      this.scene.tweens.add({ targets: s, x: x + Math.cos(a) * 190, y: y + Math.sin(a) * 190, rotation: a + 2.4, alpha: 0, scale: 0.5, duration: 420, ease: 'Cubic.easeOut', onComplete: () => s.setVisible(false) });
    }
  }
}
