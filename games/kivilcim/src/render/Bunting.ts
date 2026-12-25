/**
 * A height worth passing, marked in the shaft: a cord of little paper flags strung from wall to
 * wall, with a paper tag on the wall that says whose it is. Your own best hangs in ember and gold,
 * a friend's in the rose and cream of the challenge card. Paper on a string, so that nobody takes
 * it for a beam: it hangs under the hazards, and no flag hangs where a spike block is. Passed, the
 * flags burn off.
 */
import type Phaser from 'phaser';
import { segmentAt, wallXAt, type Block, type Track } from '../sim/track';
import { HEAT } from '../textures';
import { fitText, inkText } from '../ui';
import { isCalm } from './calm';
import { artImage, piece, rgba } from './material';

const GAP = 36;
const FLAGS = 19;
const TAG_W = 136;
const TAG_H = 68;
const BURN_MS = 420;

export type BuntingKind = 'own' | 'friend';
export const BUNTING: Readonly<Record<BuntingKind, readonly [number, number]>> = {
  own: [0xe2481a, HEAT.gold],
  friend: [0xb8386e, 0xffe3b8],
};

/** One flag of the string, hanging from its top edge. */
export function flagImage(scene: Phaser.Scene, color: number): Phaser.GameObjects.Image {
  return artImage(scene, 0, 0, `bunting:${color.toString(16)}`, 26, 30, (c) => {
    c.beginPath();
    c.moveTo(1, 1);
    c.lineTo(25, 1);
    c.lineTo(13, 29);
    c.closePath();
    c.fillStyle = rgba(color);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.fillRect(2, 1, 22, 4);
    c.strokeStyle = 'rgba(40,10,30,0.55)';
    c.lineWidth = 1.5;
    c.stroke();
  }, 2).setOrigin(0.5, 0.06);
}

export class Bunting {
  private readonly cord: Phaser.GameObjects.Graphics;
  private readonly flags: Phaser.GameObjects.Image[] = [];
  private readonly rest: number;
  private readonly tag: Phaser.GameObjects.Container;
  private readonly name: Phaser.GameObjects.Text;
  private readonly text: Phaser.GameObjects.Text;
  private readonly calm: boolean;
  private burnAt = -1;
  /** Spike blocks beside the string (looked up once per track and height). */
  private near: Block[] = [];
  private nearOf: Track | null = null;
  /** Height of the string (px), or -1 while there is none. */
  y = -1;

  constructor(scene: Phaser.Scene, under: Phaser.GameObjects.Container, kind: BuntingKind) {
    this.calm = isCalm(scene);
    this.cord = scene.add.graphics();
    under.add(this.cord);
    for (let i = 0; i < FLAGS; i++) {
      const f = flagImage(scene, BUNTING[kind][i % 2]!).setVisible(false);
      under.add(f);
      this.flags.push(f);
    }
    this.rest = this.flags[0]!.scaleX;
    this.name = inkText(scene, 0, -16, '', 21, HEAT.ash);
    this.text = inkText(scene, 0, 11, '', 31, kind === 'own' ? HEAT.gold : 0xffe3b8);
    this.tag = scene.add.container(0, 0, [piece(scene, 0, 0, TAG_W, TAG_H, 'paper'), this.name, this.text]).setVisible(false);
    under.add(this.tag);
  }

  /** Hang it at height y (px) with a name and a height on its tag, or take it down (null). */
  hang(y: number | null, name = '', height = ''): void {
    this.burnAt = -1;
    this.nearOf = null;
    this.y = y ?? -1;
    if (y === null) return;
    fitText(this.name.setText(name), TAG_W - 20, 21);
    fitText(this.text.setText(height), TAG_W - 20, 31);
  }

  pass(now: number): void {
    if (this.y >= 0 && this.burnAt < 0) this.burnAt = now;
  }

  /** `lo..hi`: the stretch of shaft on screen; `upright`: -1 while the view is upside down. */
  update(track: Track, lo: number, hi: number, now: number, upright: number): void {
    const burn = this.burnAt < 0 ? 0 : (now - this.burnAt) / BURN_MS;
    const y = this.y;
    const on = y >= 0 && burn < 1 && y > lo - 40 && y < hi + 40;
    this.cord.clear();
    this.tag.setVisible(on);
    if (!on) {
      for (const f of this.flags) f.setVisible(false);
      return;
    }
    if (this.nearOf !== track) {
      this.nearOf = track;
      this.near = track.blocks.filter((b) => Math.abs(b.y - y) < b.s + 70);
    }
    const i = segmentAt(track.wy, y);
    const l = wallXAt(track.wy, track.lx, i, y);
    const r = wallXAt(track.wy, track.rx, i, y);
    const n = Math.min(FLAGS, Math.max(1, Math.floor((r - l - 10) / GAP)));
    const x0 = (l + r) / 2 - ((n - 1) * GAP) / 2;
    for (let k = 0; k < FLAGS; k++) {
      const f = this.flags[k]!;
      const x = x0 + k * GAP;
      const free = k < n && !this.blocked(x, 26, 40);
      f.setVisible(free);
      if (!free) continue;
      const sway = this.calm ? 0 : Math.sin(now / 260 + k * 0.8) * 7;
      // Burning: each flag curls up and goes, the middle ones first.
      const u = Math.min(1, Math.max(0, burn * 1.6 - (0.6 * Math.abs(k - (n - 1) / 2)) / (n / 2)));
      f.setPosition(x, -y).setAngle(sway * upright).setAlpha(0.95 * (1 - u)).setScale(this.rest, this.rest * (1 - 0.7 * u) * upright);
      if (u > 0) f.setTint(HEAT.gold);
      else f.clearTint();
    }
    // The cord, left out where a block stands.
    this.cord.lineStyle(3.5, 0x2a1238, 0.75 * (1 - burn));
    let from = -1;
    for (let x = l; x <= r; x += 12) {
      if (this.blocked(x, 26, 40)) from = -1;
      else {
        if (from >= 0) this.cord.lineBetween(from, -y, x, -y);
        from = x;
      }
    }
    // The tag sits on the broader wall; where neither is broad enough it leans into the corridor,
    // unless a block is there.
    const half = TAG_W / 2;
    const tx = l >= 720 - r ? Math.max(half + 6, l - half - 8) : Math.min(720 - half - 6, r + half + 8);
    this.tag
      .setPosition(tx, -y)
      .setScale(1, upright)
      .setAlpha(this.blocked(tx, half, TAG_H / 2) ? 0 : 1 - burn);
  }

  private blocked(x: number, dx: number, dy: number): boolean {
    for (const b of this.near) if (Math.abs(b.y - this.y) < b.s + dy && Math.abs(b.x - x) < b.s + dx) return true;
    return false;
  }
}
