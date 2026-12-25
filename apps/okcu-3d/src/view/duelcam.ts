/**
 * The duel's camera: a director that says, frame by frame, which window of the gameplay plane the
 * stage shows (its centre and width, logical px). It frames both archers, leans in on the shooter
 * at the hand-over, opens up again for the aim, rides with the arrow, stays on whoever was hit and
 * ends on the winner. During the versus intro the screen is split in two: the right archer above,
 * the left one below (`shots`), and the interface lays its rope over the seam (ui/duel.ts).
 *
 * Pure numbers, no three.js: it reads the world and never changes it. With reduced motion it holds
 * one still frame of both archers (and the lobby's and the result's), without a push or a chase.
 */
import { DUEL, duelArcher, human, other } from '@sim/duel';
import { PT } from '@sim/ragdoll';
import type { Archer, World } from '@sim/world';

export interface Shot {
  x: number;
  y: number;
  /** width of the window, logical px (its height follows from the screen's shape) */
  w: number;
}

export interface DuelView {
  main: Shot;
  /** the versus intro: the upper and the lower half of the screen; null = one picture */
  split: [Shot, Shot] | null;
}

/** what the backdrop can show, logical px */
const EDGE = { left: -70, right: 960, bottom: 1300 } as const;
/** half of an archer's height above its feet */
const MID = 88;

export class DuelCam {
  private world: World | null = null;
  private round = 0;
  private readonly at: Shot = { x: 360, y: 640, w: 720 };
  private readonly v: Shot = { x: 0, y: 0, w: 0 };
  private readonly goal: Shot = { x: 360, y: 640, w: 720 };
  /** where the last arrow ended */
  private endX = 0;
  private endY = 0;
  private readonly view: DuelView = { main: this.at, split: null };
  private readonly halves: [Shot, Shot] = [{ x: 0, y: 0, w: 300 }, { x: 0, y: 0, w: 300 }];

  /** `aspect`: the screen's height over its width. */
  update(w: World, real: number, aspect: number, calm: boolean): DuelView {
    const d = w.duel!;
    const g = this.goal;
    const L = w.player;
    const R = w.enemies[0]!;
    const feet = (a: Archer): number => w.ledges[a === L ? 0 : 1]!.y;
    const midY = (feet(L) + feet(R)) / 2;
    // both of them, islands and all, a little sky over their heads
    const span = Math.max(640, R.anchorX - L.anchorX + 214 + Math.abs(feet(L) - feet(R)) * 0.12);
    const both = (): void => {
      g.x = (L.anchorX + R.anchorX) / 2;
      g.w = span;
      g.y = midY - 0.1 * span * aspect;
    };
    /** one archer; `up`: how far above the middle of the screen it stands (share of the height) */
    const one = (a: Archer, width: number, up: number): void => {
      g.w = width;
      g.x = a.anchorX;
      g.y = feet(a) - MID + up * width * aspect;
    };
    let speed = 5;
    let split = false;
    both();
    switch (d.stage) {
      case 'lobby':
        // (the picker's board covers the lower part of the screen)
        if (d.rival >= 0) one(R, 340, 0.115);
        else g.y = midY - MID + 0.12 * span * aspect;
        break;
      case 'intro':
        split = true;
        break;
      case 'round':
        speed = 3.4;
        break;
      case 'turn':
        if (!calm) {
          const a = duelArcher(w, d.side);
          const k = human(d, d.side) ? 0.3 : 0.42;
          g.x += (a.anchorX - g.x) * k * 1.4;
          g.y += (feet(a) - MID - g.y) * k;
          g.w = span * (1 - 0.8 * k);
          speed = 4.4;
        }
        break;
      case 'aim':
        // the whole field, a touch closer to whoever draws
        if (!calm) g.x += (duelArcher(w, d.side).anchorX - g.x) * 0.025;
        speed = 6;
        break;
      case 'fly': {
        const ar = w.arrows.find((x) => x.active && x.seq === d.arrow);
        if (ar) {
          this.endX = ar.x;
          this.endY = ar.y;
          if (!calm) {
            const to = duelArcher(w, other(d.side));
            // nearer and nearer to the target as the arrow comes down on it
            const near = 1 - Math.min(1, Math.abs(to.anchorX - ar.x) / Math.max(1, R.anchorX - L.anchorX));
            g.w = span * (0.92 - 0.26 * near);
            g.x = ar.x + (to.anchorX - ar.x) * 0.35;
            g.y = (ar.y + (feet(to) - MID - ar.y) * (0.35 + 0.35 * near)) - 0.05 * g.w * aspect;
            speed = 5.5;
          }
        }
        break;
      }
      case 'settle':
        if (calm) break;
        if (d.hit) {
          const a = duelArcher(w, other(d.side));
          g.w = 430;
          g.x = a.body.x[PT.pelvis]!;
          g.y = Math.min(feet(a) + 160, a.body.y[PT.pelvis]!) - 20;
          speed = 6.5;
        } else {
          g.w = span * 0.72;
          g.x = Math.max(L.anchorX, Math.min(R.anchorX, this.endX));
          g.y = Math.min(this.endY, midY + 80) - 60;
          speed = 3;
        }
        break;
      case 'down':
      case 'won': {
        const winner = d.roundWinner >= 0 ? duelArcher(w, d.roundWinner as 0 | 1) : L;
        const loser = winner === L ? R : L;
        if (w.phase === 'over' || d.stage === 'won') {
          one(winner, calm ? 560 : 400, d.stage === 'won' && w.phase !== 'over' ? 0.02 : 0.2);
          speed = 2.6;
        } else if (!calm) {
          if (d.t < 1.35) {
            // down it goes: after it as far as the picture reaches
            g.w = 470;
            g.x = loser.body.x[PT.pelvis]!;
            g.y = Math.min(feet(loser) + 230, loser.body.y[PT.pelvis]!) - 30;
            speed = 6;
          } else {
            one(winner, 430, 0.02);
            speed = 4.2;
          }
        }
        break;
      }
    }
    this.clampTo(g, aspect);
    // (a new ground comes up under the clouds: the camera is there already)
    if (w !== this.world || d.round !== this.round || calm) {
      this.world = w;
      this.round = d.round;
      this.cut();
    } else this.spring(real, speed);
    if (split) {
      const k = calm ? 0.5 : Math.min(1, d.t / DUEL.intro); // (calm: two still pictures)
      // each half creeps in on its archer
      // (a short screen's halves are lower: both stand a little farther off)
      const width = (330 - 46 * k) * Math.max(1, 2.16 / aspect);
      const px = width / 720;
      this.half(this.halves[0], R, width, -1, k);
      this.half(this.halves[1], L, width, 1, k);
      // the upper one's feet stay clear of its name (ui/duel.ts: 182 px over the rope), the lower one stands under its own
      this.halves[0].y = feet(R) + 196 * px - (width * aspect) / 4;
      this.halves[1].y = feet(L) - MID - 26 * px - 6;
      this.view.split = this.halves;
      // the match opens from the full field
      this.cut();
    } else this.view.split = null;
    return this.view;
  }

  private half(s: Shot, a: Archer, width: number, dir: number, k: number): void {
    s.w = width;
    // the archer stands toward its own side with its bow pointing into the picture
    s.x = a.anchorX + dir * (52 - 26 * k);
  }

  private clampTo(s: Shot, aspect: number): void {
    const hw = s.w / 2;
    const hh = hw * aspect;
    s.x = Math.max(EDGE.left + hw, Math.min(EDGE.right - hw, s.x));
    s.y = Math.min(EDGE.bottom - hh, s.y);
  }

  private cut(): void {
    Object.assign(this.at, this.goal);
    this.v.x = this.v.y = this.v.w = 0;
  }

  /** critically damped: it can be sent elsewhere at any moment without a jerk */
  private spring(real: number, omega: number): void {
    const dt = Math.min(0.05, real);
    if (dt <= 0) return;
    const e = Math.exp(-omega * dt);
    for (const k of ['x', 'y', 'w'] as const) {
      const off = this.at[k] - this.goal[k];
      const tmp = (this.v[k] + omega * off) * dt;
      this.v[k] = (this.v[k] - omega * tmp) * e;
      this.at[k] = this.goal[k] + (off + tmp) * e;
    }
  }
}
