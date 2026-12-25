/**
 * The rival's climb as it comes in (pure): a few samples a second, turned back into a flight that
 * can be drawn at any moment and any height. Everybody climbs at 45°, so between two samples there
 * is one corner to find: of the two ways to turn, the one with more air around it. Heights are read
 * a little in the past (`delay`), so there is nearly always a sample on either side.
 */
import { START_X } from './constants';
import { PX_PER_M } from './dare';
import { shaftX } from './versus';
import { sdf, type Track } from './track';

/** One sample of the race, as core hands it over (@oyun/core/racer). */
interface Sample {
  s: number;
  x: number;
  e: boolean;
}

/** How long a height is carried on when no news comes (s). */
const CARRY = 1;
/** px/s: the picture catches up with a late sample no faster than this, and jumps when it is this far off. */
const CATCH_UP = 1600;
const JUMP = 1200;

export class LiveFoe {
  /** corners and samples, upwards */
  private readonly ys: number[] = [0];
  private readonly xs: number[] = [START_X];
  /** samples: race clock (s) and height */
  private readonly ts: number[] = [];
  private readonly hs: number[] = [];
  /** Height drawn now (px). */
  shown = 0;
  over = false;

  constructor(
    private readonly track: Track,
    start: number,
    /** s in the past at which heights are read, and the time a sample is on its way */
    private readonly delay: number,
    private readonly way: number,
  ) {
    this.ts.push(start);
    this.hs.push(0);
  }

  /** Metres, as the referee counts them. */
  get metres(): number {
    return Math.floor(this.endY / PX_PER_M);
  }
  get endY(): number {
    return this.hs[this.hs.length - 1]!;
  }
  get endX(): number {
    return this.xs[this.xs.length - 1]!;
  }

  add(at: Sample, now: number): void {
    if (this.over) return;
    this.over = at.e;
    const y = at.s * PX_PER_M;
    const last = this.ts.length - 1;
    const y0 = this.endY;
    if (y > y0) {
      this.ts.push(Math.max(now, this.ts[last]! + 0.001));
      this.hs.push(y);
      // x < 0: only the height is known (a phone that has just come back into the race)
      const x = at.x < 0 ? this.endX : shaftX(at.x);
      this.turn(this.endX, y0, x, y);
      this.ys.push(y);
      this.xs.push(x);
    }
  }

  /** The corner between two samples. */
  private turn(x0: number, y0: number, x1: number, y1: number): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (dy < 40 || Math.abs(dx) >= dy - 8) return;
    const right = { x: x0 + (dy + dx) / 2, y: y0 + (dy + dx) / 2 };
    const left = { x: x0 - (dy - dx) / 2, y: y0 + (dy - dx) / 2 };
    const air = (p: { x: number; y: number }): number => sdf(this.track, p.x, p.y, 0);
    const c = air(right) >= air(left) ? right : left;
    // neither way fits (a long gap, more corners than one): straight across is the better guess
    if (air(c) < 0) return;
    this.ys.push(c.y);
    this.xs.push(c.x);
  }

  /** Moves the picture on to race clock `now`. */
  update(now: number, dt: number): void {
    const { ts, hs } = this;
    const t = now - this.delay;
    let i = ts.length - 1;
    while (i > 0 && ts[i]! > t) i--;
    const next = i + 1;
    const y = next < ts.length && t > ts[i]! ? hs[i]! + ((hs[next]! - hs[i]!) * (t - ts[i]!)) / (ts[next]! - ts[i]!) : hs[i]!;
    const step = y - this.shown;
    this.shown = step > JUMP ? y : this.shown + Math.min(step, CATCH_UP * dt);
  }

  /**
   * The best guess at the rival's height at this very moment (px), for the number between the two.
   * `speed`: how fast one climbs here (px/s). Everybody does alike, and it is steadier than what
   * could be measured from samples that arrive in fits and starts.
   */
  height(now: number, speed: number): number {
    if (this.over) return this.endY;
    return this.endY + speed * Math.min(CARRY, Math.max(0, now - this.ts[this.ts.length - 1]! + this.way));
  }

  /** Sideways place at height y. */
  xAt(y: number): number {
    const { xs, ys } = this;
    let i = ys.length - 1;
    if (y >= ys[i]!) return xs[i]!;
    while (i > 0 && ys[i]! > y) i--;
    const span = ys[i + 1]! - ys[i]!;
    return span > 0 ? xs[i]! + ((xs[i + 1]! - xs[i]!) * (y - ys[i]!)) / span : xs[i]!;
  }
}
