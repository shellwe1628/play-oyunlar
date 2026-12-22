import type { Mode } from './GameScene';
import type { RunSim } from '../sim/run';
import { K_REF, prepare, prepareFrom, solve } from '../sim/solver';
import type { Track } from '../sim/track';

/**
 * The test hook's autopilot (`__OYUN__.act('autopilot', true)`, for the e2e tests and the
 * screenshot tools): it feeds the solver's plan to the run as the hold input. Web builds only:
 * GameScene creates it only when STORE_BUILD is false, so this module (and the solver) is not
 * in the App Store / Google Play bundles. Players never reach it.
 */
export class Autopilot {
  on = false;
  private plan: Uint8Array | null = null;
  private planEnd = 0;
  /** Tick the plan's first entry is for. */
  private planStart = 0;
  private lastSwitch = 0;
  private wasHeld = false;

  /** A new track: forget every plan. */
  newTrack(): void {
    this.plan = null;
    this.planEnd = 0;
    this.lastSwitch = 0;
  }

  /** A new run on the same track: a level keeps its one plan, endless plans again. */
  newRun(mode: Mode): void {
    if (mode !== 'level') {
      this.plan = null;
      this.planEnd = 0;
    }
    this.lastSwitch = 0;
  }

  /** Forget the plan (endless and daily plan again from where the spark is). */
  drop(): void {
    this.plan = null;
  }

  /** The hold state for this tick. */
  held(sim: RunSim, track: Track, mode: Mode): boolean {
    this.ensure(sim, track, mode);
    const k = sim.tick - this.planStart;
    const held = this.plan ? this.plan[k] === 1 : false;
    const was = k > 0 && this.plan ? this.plan[k - 1] === 1 : this.wasHeld;
    if (sim.tick > 0 && held !== was) this.lastSwitch = sim.tick;
    this.wasHeld = held;
    return held;
  }

  /**
   * Levels: one plan for the whole level (with its gems). Endless and daily: plan 6 s ahead from
   * where the spark is (from the run's own state: slow time bends its clock), re-plan every 3 s.
   */
  ensure(sim: RunSim, track: Track, mode: Mode): void {
    if (mode === 'level') {
      if (!this.plan) {
        const p = prepare(track);
        const plan = solve(p, { minClear: 6, minHoldTicks: K_REF, gems: true }) ?? solve(p, { minClear: 0, minHoldTicks: K_REF });
        this.plan = plan ? plan.held : null;
        this.planStart = 0;
      }
      return;
    }
    if (this.plan && sim.tick < this.planEnd - 360) return;
    const from = sim.tick;
    const held: 0 | 1 = (sim.dir === 1) !== sim.flipped ? 1 : 0;
    const p = prepareFrom(sim, 720);
    const since = from === 0 ? K_REF : Math.max(1, from - this.lastSwitch);
    const opts = { minHoldTicks: K_REF, from: { tick: 0, x: sim.x, held, since } };
    const plan = solve(p, { ...opts, minClear: 4 }) ?? solve(p, { ...opts, minClear: 0 });
    if (plan) {
      this.plan = plan.held;
      this.planStart = from;
      this.planEnd = from + p.tl.n;
    } else {
      this.plan = null;
      this.planEnd = from + 1;
    }
  }
}
