/**
 * Power-ups of Endless and Dive (pure). Levels and the daily shaft never have them.
 *   shield  absorbs one hit, then keeps the spark safe for a moment; only one can be held
 *   magnet  pulls gems in from a distance
 *   slow    the whole shaft (climb, sideways speed, moving bars) runs slower together, so the 45°
 *           line and the place of every bar at every height stay what they were
 * Pickups come from their own rng stream at the segment joins, so a seed's shaft is the same with
 * or without them. Each power has three upgrades, bought with gems. Timers count sim ticks.
 */
import type { Rng } from '@oyun/core/pure';
import { START_X, TICK_HZ } from './constants';
import type { SaveData } from './progress';
import type { Gem } from './track';

export type PowerKind = 'shield' | 'magnet' | 'slow';
/** Shop and HUD order. */
export const POWERS: readonly PowerKind[] = ['shield', 'magnet', 'slow'];

export interface PowerPickup {
  kind: PowerKind;
  x: number;
  y: number;
}

/** Upgrade level of each power, 0..POWER_MAX. */
export type PowerLevels = Record<PowerKind, number>;
export const POWER_MAX = 3;

/** Pickup radius (px): generous, a power is a treat and not an aiming test. */
export const POWER_R = 34;
/** Pickups sit this far below a join (inside the straight, standard port) and beside its centre. */
export const POWER_DROP = 60;
export const POWER_SIDE = 56;
/** No pickup below this height, then one every GAP to GAP + JITTER px of climb (px). */
export const POWER_FROM_Y = 2000;
export const POWER_GAP = 3500;
export const POWER_JITTER = 3000;
/**
 * Each power goes where it is worth something: a magnet where MAGNET_GEMS gems hang on the next
 * MAGNET_LOOK px of climb, slow time right before a needle or a rhythm run, a shield anywhere.
 * A power waits up to POWER_WAIT joins for its place.
 */
export const MAGNET_LOOK = 4500;
export const MAGNET_GEMS = 2;
export const POWER_WAIT = 3;

/** Gems paid for a shield found while one is already held. */
export const SPARE_SHIELD_GEMS = 2;

/** Speed factor of the shaft in slow time, and how fast it gets there and back (s). */
export const SLOW_K = 0.6;
export const SLOW_IN_S = 0.25;
export const SLOW_OUT_S = 0.6;

export interface PowerStats {
  /** How long it lasts (shield: how long the spark is safe after the hit). */
  seconds: number;
  /** magnet: pull radius (px); 0 for the others. */
  reach: number;
}

/** Effect per upgrade level (index 0 = not upgraded). */
export const POWER_STATS: Readonly<Record<PowerKind, readonly PowerStats[]>> = {
  shield: [1, 1.3, 1.6, 2].map((seconds) => ({ seconds, reach: 0 })),
  magnet: [
    { seconds: 8, reach: 230 },
    { seconds: 9.5, reach: 260 },
    { seconds: 11, reach: 300 },
    { seconds: 13, reach: 340 },
  ],
  slow: [4, 5, 6, 7].map((seconds) => ({ seconds, reach: 0 })),
};

/** Gems for upgrade 1, 2 and 3. */
export const POWER_COSTS: Readonly<Record<PowerKind, readonly number[]>> = {
  shield: [25, 60, 120],
  magnet: [15, 40, 80],
  slow: [20, 50, 100],
};

export const noPowers = (): PowerLevels => ({ shield: 0, magnet: 0, slow: 0 });

const clampLevel = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(POWER_MAX, Math.max(0, Math.floor(v))) : 0);

/** A saved value, repaired (older saves have none). */
export function sanitizePowers(raw: unknown): PowerLevels {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<PowerKind, unknown>>;
  return { shield: clampLevel(r.shield), magnet: clampLevel(r.magnet), slow: clampLevel(r.slow) };
}

export function powerStats(kind: PowerKind, level: number): PowerStats {
  return POWER_STATS[kind][clampLevel(level)]!;
}

/** The save's upgrade levels (what a run is started with). */
export const powerLevels = (d: Readonly<SaveData>): PowerLevels => d.power;

/** Gems for the next upgrade, or null when the power is full. */
export function upgradeCost(d: Readonly<SaveData>, kind: PowerKind): number | null {
  return POWER_COSTS[kind][d.power[kind]] ?? null;
}

/** Buy the next upgrade. Mutates d. */
export function buyPower(d: SaveData, kind: PowerKind): 'bought' | 'poor' | 'max' {
  const cost = upgradeCost(d, kind);
  if (cost === null) return 'max';
  if (d.gems < cost) return 'poor';
  d.gems -= cost;
  d.power[kind] += 1;
  return 'bought';
}

/**
 * Lay pickups at the joins (`kinds[i]` is the pattern that ends at join i). Three numbers are
 * drawn per join whatever happens to it, and the walk stops where a magnet could no longer see
 * all the gems ahead, so a longer build of the same seed starts with exactly the pickups the
 * shorter one had.
 */
export function placePowers(rng: Rng, joins: readonly number[], kinds: readonly string[], gems: readonly Gem[]): PowerPickup[] {
  const out: PowerPickup[] = [];
  const end = joins[joins.length - 1] ?? 0;
  let next = POWER_FROM_Y;
  let last: PowerKind | null = null;
  let want: PowerKind | null = null;
  let waited = 0;
  let g = 0;
  for (let i = 0; i < joins.length; i++) {
    const pick = rng.next();
    const jitter = rng.next();
    const side = rng.next() < 0.5 ? -1 : 1;
    const y = joins[i]! - POWER_DROP;
    if (y + MAGNET_LOOK > end) break;
    if (y < next) continue;
    if (want === null) {
      // Never the same power twice in a row.
      const pool = POWERS.filter((k) => k !== last);
      want = pool[Math.floor(pick * pool.length)]!;
      waited = 0;
    }
    while (g < gems.length && gems[g]!.y < y) g++;
    const nth = gems[g + MAGNET_GEMS - 1];
    const rich = nth !== undefined && nth.y < y + MAGNET_LOOK;
    const crux = kinds[i + 1] === 'needle' || kinds[i + 1] === 'rhythm';
    const fits = want === 'shield' || (want === 'magnet' ? rich : crux);
    if (!fits && ++waited < POWER_WAIT) continue;
    // Still no gems for a magnet: something else, again not what came last.
    if (want === 'magnet' && !rich) want = last === 'shield' ? 'slow' : 'shield';
    out.push({ kind: want, x: START_X + side * POWER_SIDE, y });
    last = want;
    want = null;
    next = y + POWER_GAP + jitter * POWER_JITTER;
  }
  return out;
}

const ticks = (s: number): number => Math.round(s * TICK_HZ);
const SLOW_IN = ticks(SLOW_IN_S);
const SLOW_OUT = ticks(SLOW_OUT_S);

/** Slow time as it runs: ticks left, and how deep it is now (0..1; eased both ways). */
export interface SlowState {
  slow: number;
  depth: number;
}

/** Time factor of the coming tick. */
export function slowK(s: Readonly<SlowState>): number {
  if (s.slow <= 0) return 1;
  return 1 - (1 - SLOW_K) * Math.min(1, s.depth + 1 / SLOW_IN, s.slow / SLOW_OUT);
}

/** Count one tick of slow time (after `slowK` was read for it). Returns true when it just ended. */
export function slowTick(s: SlowState): boolean {
  if (s.slow <= 0) return false;
  s.depth = Math.min(1, s.depth + 1 / SLOW_IN, s.slow / SLOW_OUT);
  s.slow -= 1;
  if (s.slow > 0) return false;
  s.depth = 0;
  return true;
}

/** The powers of one run. RunSim steps it; screens read it. */
export class PowerState implements SlowState {
  /** One flag per pickup of the track. */
  taken: Uint8Array;
  shield = false;
  /** Ticks left of each effect (0 = off). */
  guard = 0;
  magnet = 0;
  slow = 0;
  depth = 0;
  /** First pickup not yet passed. */
  next = 0;

  constructor(
    readonly levels: Readonly<PowerLevels>,
    pickups: number,
  ) {
    this.taken = new Uint8Array(pickups);
  }

  /** Full length of an effect (ticks). */
  private full(kind: PowerKind): number {
    return ticks(powerStats(kind, this.levels[kind]).seconds);
  }

  /** What is left of an effect, 1 → 0. */
  left(effect: 'guard' | 'magnet' | 'slow'): number {
    return this[effect] / this.full(effect === 'guard' ? 'shield' : effect);
  }

  /** The magnet's pull radius now (px; 0 = off). */
  get reach(): number {
    return this.magnet > 0 ? powerStats('magnet', this.levels.magnet).reach : 0;
  }

  /** Take a pickup. A timer starts again from full; a second shield is spare (returns true). */
  take(kind: PowerKind): boolean {
    if (kind === 'shield') {
      if (this.shield) return true;
      this.shield = true;
    } else this[kind] = this.full(kind);
    return false;
  }

  /** The shield takes a hit. */
  breakShield(): void {
    this.shield = false;
    this.guard = this.full('shield');
  }

  /** Room for the pickups of a longer build of the same track. */
  grow(pickups: number): void {
    const taken = new Uint8Array(pickups);
    taken.set(this.taken.subarray(0, Math.min(this.taken.length, pickups)));
    this.taken = taken;
  }

  clone(): PowerState {
    const c = new PowerState(this.levels, 0);
    c.taken = this.taken.slice();
    c.shield = this.shield;
    c.guard = this.guard;
    c.magnet = this.magnet;
    c.slow = this.slow;
    c.depth = this.depth;
    c.next = this.next;
    return c;
  }
}
