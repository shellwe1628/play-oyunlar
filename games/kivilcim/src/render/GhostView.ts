/**
 * How your ghost looks: a small wisp of cold smoke with two eyes, trailing puffs that stay where
 * they were left. Ash, matte, no light of its own: the only hot thing in the shaft is the player's
 * spark. It hangs under the hazards that move or glow and shrinks beside the ones cut into the
 * wall, so it never covers an edge; it fades out where it flies the same line as the player, and
 * when it is passed its smoke catches fire from the head down and is gone in well under a second, beside
 * or behind the spark, never ahead of it.
 */
import type Phaser from 'phaser';
import type { GhostPath } from '../sim/ghost';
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
const SMOKE = 0xd9cce2;
const W = 46;
const H = 54;
/** Half the drawn width of the wisp. */
const BODY = 18;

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
  ) {
    this.calm = isCalm(scene);
    this.smoke = scene.add.graphics();
    this.head = artImage(scene, 0, 0, 'ghost-wisp', W, H, drawWisp, 6).setVisible(false);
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

  update(path: GhostPath | null, f: GhostFrame): void {
    const g = this.smoke;
    g.clear();
    this.alpha = 0;
    const burning = this.burnAt >= 0 ? (f.now - this.burnAt) / BURN_MS : -1;
    if (!path || burning >= 1) {
      this.head.setVisible(false);
      return;
    }
    this.shown = Math.min(1, Math.max(0, this.shown + (f.live ? f.dt * 4 : -f.dt * 5)));
    const y = Math.min(f.y, path.endY);
    const x = path.xAt(y);
    this.gap = Math.abs(x - f.x);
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
  private trail(g: Phaser.GameObjects.Graphics, path: GhostPath, y: number, a: number): void {
    if (a <= 0.02) return;
    const top = Math.floor((y - 16) / STEP);
    for (let k = 0; k < PUFFS; k++) {
      const py = (top - k) * STEP;
      if (py < 40) return;
      const u = (y - py) / (PUFFS * STEP);
      if (u < 1) g.fillStyle(SMOKE, 0.6 * (1 - u) * a).fillCircle(path.xAt(py), -py, 5 + 5 * u);
    }
  }

  /** The smoke burns: a front runs down it from the head, gold where it has just caught. */
  private burn(g: Phaser.GameObjects.Graphics, path: GhostPath, y: number, t: number): void {
    const top = Math.floor((y - 4) / STEP);
    for (let k = 0; k < PUFFS; k++) {
      const py = (top - k) * STEP;
      if (py < 40) return;
      const u = k / PUFFS;
      const since = t * 1.5 - u;
      const x = path.xAt(py);
      if (since < 0) {
        g.fillStyle(SMOKE, 0.5 * (1 - u)).fillCircle(x, -py, 5 + 5 * u);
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
function drawWisp(c: CanvasRenderingContext2D): void {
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
  c.fillStyle = 'rgba(40,18,58,0.85)';
  c.fill();
  body(3);
  const g = c.createLinearGradient(0, 6, 0, 50);
  g.addColorStop(0, '#f3e9f2');
  g.addColorStop(0.5, '#c9b9d3');
  g.addColorStop(1, '#8b789c');
  c.fillStyle = g;
  c.fill();
  c.fillStyle = '#2a1238';
  for (const x of [cx - 6.5, cx + 6.5]) {
    c.beginPath();
    c.ellipse(x, 23, 3.6, 5, 0, 0, Math.PI * 2);
    c.fill();
  }
}
