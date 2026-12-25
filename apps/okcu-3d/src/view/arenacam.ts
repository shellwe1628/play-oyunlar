/**
 * The arena's camera (sim/arenaplay.ts), a wide screen over a field some twenty archers long. At rest
 * it shows both islands above the player's controls; it leans toward whoever shoots, rides with the
 * arrow and drops with it on the target. The same calm, damped moves as the duel's (duelcam.ts).
 */
import type { Archer, World } from '@sim/world';
import { PT } from '@sim/ragdoll';
import type { DuelView, Shot } from './duelcam';

/** an archer's middle over its feet */
const MID = 88;
/** the share of the screen's height the controls take at the bottom while this phone aims */
const TRAY = 0.2;

export class ArenaCam {
  private world: World | null = null;
  private readonly at: Shot = { x: 360, y: 640, w: 1700 };
  private readonly v: Shot = { x: 0, y: 0, w: 0 };
  private readonly goal: Shot = { x: 360, y: 640, w: 1700 };
  private endX = 360;
  private endY = 640;
  private readonly view: DuelView = { main: this.at, split: null };

  update(w: World, real: number, tall: number, calm: boolean): DuelView {
    const d = w.duel!;
    const p = d.arena!;
    const g = this.goal;
    const L = w.player;
    const R = w.enemies[0]!;
    const feet = (a: Archer): number => w.ledges[a === L ? 0 : 1]!.y;
    const low = Math.max(feet(L), feet(R));
    // both islands and some sky; a narrow (less wide) screen needs the height too
    const span = Math.max(R.anchorX - L.anchorX + 400, 760 / tall);
    /** a window `width` wide whose point (x, y) stands at `up` of the height from the top */
    const set = (x: number, y: number, width: number, up: number): void => {
      g.w = width;
      g.x = x;
      g.y = y - (up - 0.5) * width * tall;
    };
    const both = (): void => set((L.anchorX + R.anchorX) / 2, low, span, 1 - TRAY - 0.06);
    const one = (a: Archer, width: number, up = 0.72): void => set(a.anchorX, feet(a), width, up);
    const shooter = d.side === 0 ? L : R;
    const target = d.side === 0 ? R : L;
    let speed = 4.5;
    both();
    switch (d.stage) {
      case 'lobby':
        // (upright: the board covers the lower half)
        set(L.anchorX, feet(L) - MID, 380, 0.34);
        break;
      case 'intro':
        if (!calm) {
          // across the field from one to the other, then the whole of it
          const k = Math.min(1, d.t / 1.7);
          const e = k * k * (3 - 2 * k);
          if (d.t < 1.7) set(L.anchorX + (R.anchorX - L.anchorX) * e, feet(L) + (feet(R) - feet(L)) * e - 60 * Math.sin(Math.PI * e), 760, 0.74);
          speed = d.t < 1.7 ? 14 : 3;
        }
        break;
      case 'turn':
      case 'aim':
        if (!calm) g.x += (shooter.anchorX - g.x) * 0.06;
        speed = d.stage === 'turn' ? 3.6 : 5;
        break;
      case 'cast':
        if (!calm && d.side !== p.me) {
          one(shooter, span * 0.62, 0.7);
          speed = 4.5;
        } else if (!calm) {
          g.x += (shooter.anchorX - g.x) * 0.2;
          g.w = span * 0.94;
        }
        break;
      case 'fly': {
        const ar = w.arrows.find((x) => x.active && x.seq === d.arrow);
        if (ar) {
          this.endX = ar.x;
          this.endY = ar.y;
          if (!calm) {
            const near = 1 - Math.min(1, Math.abs(target.anchorX - ar.x) / Math.max(1, R.anchorX - L.anchorX));
            const k = near * near;
            g.w = span * (0.84 - 0.4 * k);
            const h = g.w * tall;
            g.x = ar.x + (target.anchorX - ar.x) * 0.3;
            // the arrow stays in the upper part while it climbs, the target comes in as it falls
            const ty = feet(target) - MID;
            g.y = Math.min(low + 0.1 * h, ar.y + (ty - ar.y) * (0.25 + 0.5 * k) + 0.12 * h);
            speed = 5.5;
          }
        }
        break;
      }
      case 'settle':
        if (calm) break;
        if (d.hit) {
          set(target.body.x[PT.pelvis]!, Math.min(feet(target) + 170, target.body.y[PT.pelvis]!), 680, 0.66);
          speed = 6;
        } else {
          set(this.endX, Math.min(this.endY, low + 60), span * 0.62, 0.62);
          speed = 3;
        }
        break;
      case 'down':
      case 'won': {
        const winner = d.winner === 1 ? R : L;
        const loser = winner === L ? R : L;
        if (w.phase === 'over' || d.stage === 'won') {
          // the winner stands left of the board
          one(winner, 760, 0.8);
          g.x += 760 * 0.24;
        }
        else if (!calm) {
          if (d.t < 1.1 && !loser.alive) {
            set(loser.body.x[PT.pelvis]!, Math.min(feet(loser) + 260, loser.body.y[PT.pelvis]!), 680, 0.64);
            speed = 6;
          } else one(winner, 620, 0.74);
        }
        break;
      }
    }
    if (w !== this.world || calm) {
      this.world = w;
      Object.assign(this.at, g);
      this.v.x = this.v.y = this.v.w = 0;
    } else {
      const dt = Math.min(0.05, real);
      const e = Math.exp(-speed * dt);
      if (dt > 0) for (const k of ['x', 'y', 'w'] as const) {
        const off = this.at[k] - g[k];
        const tmp = (this.v[k] + speed * off) * dt;
        this.v[k] = (this.v[k] - speed * tmp) * e;
        this.at[k] = g[k] + (off + tmp) * e;
      }
    }
    return this.view;
  }
}
