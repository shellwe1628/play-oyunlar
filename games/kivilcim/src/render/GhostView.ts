/**
 * How your ghost looks: a small wisp of cold smoke with two eyes, trailing puffs that stay where
 * they were left. Ash, matte, no light of its own: the only hot thing in the shaft is the player's
 * spark. It hangs under the hazards that move or glow and shrinks beside the ones cut into the
 * wall, so it never covers an edge; it fades out where it flies the same line as the player, and
 * when it is passed its smoke catches fire from the head down and is gone in well under a second, beside
 * or behind the spark, never ahead of it.
 */
import type Phaser from 'phaser';
import { sdf, type Track } from '../sim/track';
import { HEAT } from '../textures';
import { isCalm } from './calm';
import { artImage, mixColor } from './material';
import { sparksOf } from './sparks';

const PUFFS = 13;
/** px of climb between two puffs, and how close (px) to the player's spark the ghost fades. */
const STEP = 30;
const NEAR = 34;
const CLEAR = 78;
const BURN_MS = 680;
/** The wisp itself flares up and is gone in this part of it. */
const FLARE = 0.32;
const W = 46;
const H = 54;
/** Half the drawn width of the wisp. */
const BODY = 18;

/** What a ghost flies along: your own best run (sim/ghost.ts) or a rival's climb as it comes in (sim/foe.ts). */
export interface GhostLine {
  readonly endX: number;
  readonly endY: number;
  xAt(y: number): number;
}

/** The two of them: your own run in cold ash, a live rival in the rose of the friend's flags. */
const LOOKS = {
  own: { smoke: 0xd9cce2, rim: 'rgba(40,18,58,0.85)', cloth: ['#f3e9f2', '#c9b9d3', '#8b789c'], eyes: '#2a1238' },
  rival: { smoke: 0xff9dbd, rim: 'rgba(52,8,34,0.95)', cloth: ['#fff0f4', '#ff9dbd', '#c43a72'], eyes: '#4a0c2c' },
} as const;
export type GhostLook = keyof typeof LOOKS;

export interface GhostFrame {
  track: Track;
  now: number;
  /** Seconds since the last frame. */
  dt: number;
  /** The player's spark (world px), the shaft's clock, and -1 while the view is upside down. */
  x: number;
  y: number;
  t: number;
  upright: number;
  /** A run is on (the ghost fades in and out with it). */
  live: boolean;
  /** Height of the ghost (px) where it has one of its own; without it, it flies beside the player. */
  at?: number;
}

export class GhostView {
  private readonly smoke: Phaser.GameObjects.Graphics;
  private readonly head: Phaser.GameObjects.Image;
  private readonly rest: number;
  private readonly calm: boolean;
  private shown = 0;
  private size = 1;
  private burnAt = -1;
  /** Alpha of the head in the last frame, and its distance from the player (px). */
  alpha = 0;
  gap = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    /** Container in world px (height h sits at -h), under the hazards. */
    under: Phaser.GameObjects.Container,
    private readonly look: GhostLook = 'own',
  ) {
    this.calm = isCalm(scene);
    this.smoke = scene.add.graphics();
    this.head = artImage(scene, 0, 0, `ghost-wisp:${look}`, W, H, (c) => drawWisp(c, look), 6).setVisible(false);
    this.rest = this.head.scaleX;
    under.add([this.smoke, this.head]);
  }

  /** A new run: nothing is burning. */
  reset(): void {
    this.shown = 0;
    this.size = 1;
    this.burnAt = -1;
    this.alpha = 0;
    this.smoke.clear();
    this.head.setVisible(false).clearTint();
  }

  /** Passed: it goes up in sparks (sx, sy: where it is on screen). */
  burst(now: number, sx: number, sy: number): void {
    this.burnAt = now;
    // right beside the player it stays small: the line ahead has to be seen
    const close = this.gap < 100;
    sparksOf(this.scene).burst(sx, sy, close ? 12 : 30, { speed: close ? 420 : 640, life: 0.62, gravity: 420, size: close ? 0.9 : 1.2 });
  }

  update(path: GhostLine | null, f: GhostFrame): void {
    const g = this.smoke;
    g.clear();
    this.alpha = 0;
    const burning = this.burnAt >= 0 ? (f.now - this.burnAt) / BURN_MS : -1;
    if (!path || burning >= 1) {
      this.head.setVisible(false);
      return;
    }
    this.shown = Math.min(1, Math.max(0, this.shown + (f.live ? f.dt * 4 : -f.dt * 5)));
    const y = Math.min(f.at ?? f.y, path.endY);
    const x = path.xAt(y);
    this.gap = f.at === undefined ? Math.abs(x - f.x) : Math.hypot(x - f.x, y - f.y);
    if (burning >= 0) {
      const u = burning / FLARE;
      this.head.setVisible(u < 1);
      if (u < 1) {
        const k = this.rest * (this.calm ? 1 : 1 + 0.7 * u);
        this.head.setPosition(path.endX, -path.endY).setTint(mixColor(0xffffff, HEAT.gold, u)).setAlpha(1 - u * u).setAngle(0).setScale(k, k * f.upright);
      }
      this.burn(g, path, y, burning);
      return;
    }
    const apart = Math.min(1, Math.max(0, (this.gap - NEAR) / (CLEAR - NEAR)));
    const a = this.shown * apart;
    this.trail(g, path, y, a);
    this.alpha = a * 0.86;
    this.head.setVisible(this.alpha > 0.02);
    // Beside a wall or a spike it draws itself in: its cloth never lies over an edge.
    const room = Math.min(1, Math.max(0.5, sdf(f.track, x, y, f.t) / BODY));
    this.size += (room - this.size) * Math.min(1, f.dt * 14);
    const bob = this.calm ? 0 : Math.sin(f.now / 190) * 2;
    const lean = path.xAt(y) - path.xAt(y - 60);
    const k = this.rest * this.size;
    this.head
      .setPosition(x, -y + bob)
      .setAlpha(this.alpha)
      .setAngle(Math.max(-1, Math.min(1, lean / 60)) * 13 * f.upright)
      .setScale(k, k * f.upright);
  }

  /** Puffs hang at fixed heights, so they stand still in the shaft as the spark climbs on. */
  private trail(g: Phaser.GameObjects.Graphics, path: GhostLine, y: number, a: number): void {
    if (a <= 0.02) return;
    const top = Math.floor((y - 16) / STEP);
    for (let k = 0; k < PUFFS; k++) {
      const py = (top - k) * STEP;
      if (py < 40) return;
      const u = (y - py) / (PUFFS * STEP);
      if (u < 1) g.fillStyle(LOOKS[this.look].smoke, 0.6 * (1 - u) * a).fillCircle(path.xAt(py), -py, 5 + 5 * u);
    }
  }

  /** The smoke burns: a front runs down it from the head, gold where it has just caught. */
  private burn(g: Phaser.GameObjects.Graphics, path: GhostLine, y: number, t: number): void {
    const top = Math.floor((y - 4) / STEP);
    for (let k = 0; k < PUFFS; k++) {
      const py = (top - k) * STEP;
      if (py < 40) return;
      const u = k / PUFFS;
      const since = t * 1.5 - u;
      const x = path.xAt(py);
      if (since < 0) {
        g.fillStyle(LOOKS[this.look].smoke, 0.5 * (1 - u)).fillCircle(x, -py, 5 + 5 * u);
        continue;
      }
      const left = 1 - since / 0.5;
      if (left <= 0) continue;
      g.fillStyle(mixColor(HEAT.red, HEAT.gold, left), 0.45 * left).fillCircle(x, -py, 15 * left + 4);
      g.fillStyle(0xfff3c4, 0.95 * left).fillCircle(x, -py, 8 * left);
    }
  }
}

/** The wisp: a hooded puff with a torn hem and two eyes, darker at the rim so it reads on any shaft. */
export function drawWisp(c: CanvasRenderingContext2D, look: GhostLook): void {
  const { rim, cloth, eyes } = LOOKS[look];
  const cx = W / 2;
  const body = (d: number): void => {
    const r = BODY - d;
    c.beginPath();
    c.arc(cx, 22, r, Math.PI, 0);
    c.lineTo(cx + r - 1, 40);
    c.quadraticCurveTo(cx + r - 3, 50 - d, cx + r * 0.55, 43 - d);
    c.quadraticCurveTo(cx + r * 0.2, 54 - d, cx - r * 0.12, 44 - d);
    c.quadraticCurveTo(cx - r * 0.5, 53 - d, cx - r * 0.72, 43 - d);
    c.quadraticCurveTo(cx - r + 1, 48 - d, cx - r + 1, 38);
    c.closePath();
  };
  body(0);
  c.fillStyle = rim;
  c.fill();
  body(3);
  const g = c.createLinearGradient(0, 6, 0, 50);
  cloth.forEach((col, i) => g.addColorStop(i / 2, col));
  c.fillStyle = g;
  c.fill();
  c.fillStyle = eyes;
  for (const x of [cx - 6.5, cx + 6.5]) {
    c.beginPath();
    c.ellipse(x, 23, 3.6, 5, 0, 0, Math.PI * 2);
    c.fill();
  }
}
