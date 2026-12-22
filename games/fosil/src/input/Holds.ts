/**
 * What the fingers on the dig site are doing (pure). Two gestures share "press and hold": the
 * Fever Drill (fever: the block is dug for as long as a finger stays down) and the charged strike
 * on a hard vein (hold, then let go). This class decides which one a held finger means, so they
 * never fight each other:
 *
 * - In fever with drill fuel left a held finger is always the drill, whatever the block is.
 * - Otherwise a finger held on a hard vein charges a strike; letting go strikes.
 * - Every finger is followed on its own. The oldest one drives; another finger coming or going
 *   changes nothing, and when the driving finger leaves, the next one takes over.
 * - A finger that was already down when fever starts, or when a vein arrives, joins in without
 *   having to be lifted first.
 * - Whatever covers the dig, or a vein broken by somebody else, drops the charge without a strike.
 */
import { DRILL, VEIN } from '../sim/data';

export interface Finger {
  id: number;
  x: number;
  y: number;
  /** Clock at the press. */
  since: number;
  /** Clock at which this finger began to charge a vein (null = it is not charging). */
  chargeFrom: number | null;
}

export interface HoldWorld {
  /** Fever is on and the drill has fuel. */
  drill: boolean;
  /** The block is a hard vein. */
  vein: boolean;
  /** A card, a popup or a ceremony covers the dig. */
  blocked: boolean;
}

export interface HoldView {
  mode: 'drill' | 'charge' | null;
  finger: Finger | null;
  /** Seconds of charge so far (0 unless charging). */
  charged: number;
}

const NONE: HoldView = { mode: null, finger: null, charged: 0 };

export class Holds {
  /** In press order: the first one is the oldest. */
  private readonly fingers = new Map<number, Finger>();
  private veinSince: number | null = null;

  /** A finger lands on the site. Returns true when the press itself should strike as a tap. */
  press(id: number, x: number, y: number, now: number, w: HoldWorld): boolean {
    const charge = w.vein && !w.drill && !w.blocked;
    const busy = this.charging !== null;
    this.fingers.delete(id);
    this.fingers.set(id, { id, x, y, since: now, chargeFrom: charge && !busy ? now : null });
    return !charge;
  }

  move(id: number, x: number, y: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    f.x = x;
    f.y = y;
  }

  /** A finger leaves. Returns the strike it lets go of, if it was charging one. */
  release(id: number, now: number, w: HoldWorld): { x: number; y: number; held: number } | null {
    const f = this.fingers.get(id);
    if (!f) return null;
    this.fingers.delete(id);
    if (f.chargeFrom === null || w.blocked || !w.vein || w.drill) return null;
    return { x: f.x, y: f.y, held: Math.max(0, now - f.chargeFrom) };
  }

  /** Forget fingers whose release never arrived (a pause menu or the system took it). */
  prune(isDown: (id: number) => boolean): void {
    for (const id of [...this.fingers.keys()]) if (!isDown(id)) this.fingers.delete(id);
  }

  clear(): void {
    this.fingers.clear();
    this.veinSince = null;
  }

  get size(): number {
    return this.fingers.size;
  }

  private get charging(): Finger | null {
    for (const f of this.fingers.values()) if (f.chargeFrom !== null) return f;
    return null;
  }

  /** Once per frame: what the held fingers mean now. */
  update(now: number, w: HoldWorld): HoldView {
    this.veinSince = w.vein ? (this.veinSince ?? now) : null;
    if (w.blocked || !w.vein || w.drill) for (const f of this.fingers.values()) f.chargeFrom = null;
    if (w.blocked) return NONE;
    if (w.drill) {
      for (const f of this.fingers.values()) if (now - f.since >= DRILL.delay) return { mode: 'drill', finger: f, charged: 0 };
      return NONE;
    }
    if (this.veinSince === null) return NONE;
    let c = this.charging;
    if (!c) {
      // a finger still down from the block before starts charging after a short, deliberate hold
      for (const f of this.fingers.values()) {
        if (now - Math.max(f.since, this.veinSince) < VEIN.join) continue;
        f.chargeFrom = now;
        c = f;
        break;
      }
    }
    return c ? { mode: 'charge', finger: c, charged: now - (c.chargeFrom ?? now) } : NONE;
  }
}
