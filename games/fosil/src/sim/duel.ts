/**
 * The challenge dig: 60 seconds on a seed, the same for everybody. Nothing of the save counts here
 * (no levels, no skills, no skeletons, no boosts) and nothing of it goes back into the save, except
 * the own best. That is what makes a score comparable between a first-day digger and a veteran, and
 * why a forged code can win nothing.
 *
 * The same seed holds the same blocks: layer, hardness, golden blocks, where each weak spot comes
 * up, and the draw waiting in every block. The draw is turned into a fossil at the luck you have
 * when you break it, on the layer's own printed table, so sharp play finds rarer things in the very
 * same ground. Score: `block` per block, and for a fossil the more the rarer it is.
 */
import { CHALLENGE_MAX, challengeSeed, createRng, type Rng } from '@oyun/core/pure';
import { FOSSILS, LAYERS, type Fossil } from './data';
import { rollFossil } from './loot';

/** The only mode so far (a challenge code carries it; never reuse a number for something else). */
export const DUEL_MODE = 0;

export const DUEL = {
  seconds: 60,
  /** Points for a block, whatever is in it. */
  block: 10,
  /** Taps a block takes: `hp`, one more after every `harder` blocks, never above `hpMax`. */
  hp: 6,
  harder: 8,
  hpMax: 14,
  /** 1 in this many blocks is golden: three fossils. */
  golden: 12,
  rolls: 3,
  /** A weak spot is up almost all the time: it waits `gap` s after the last, stays `life` s. */
  gap: 0.25,
  life: 1.5,
  radius: 0.17,
  /** Damage of a hit on the weak spot. */
  sharp: 6,
  /** Every sharp hit in a row adds this much luck, up to `luckMax`; a missed spot starts it over. */
  luck: 0.25,
  luckMax: 4,
} as const;

/** Longest step (s) a dig that follows a race's clock takes at once. */
const STEP = 0.05;

/** What a fossil is worth: it grows with the square root of its odds (1 in 4: 6, 1 in 100: 30, 1 in 10,000: 300). */
export function fossilPoints(f: Fossil): number {
  return Math.round(3 * Math.sqrt(f.odds));
}

export interface DuelFind {
  fossil: Fossil;
  points: number;
}

export interface DuelTap {
  /** The clock is out: nothing happened. */
  over: boolean;
  sharp: boolean;
  broke: boolean;
  golden: boolean;
  /** Points this tap brought, and the fossils in them. */
  points: number;
  finds: DuelFind[];
}

export interface Spot {
  x: number;
  y: number;
  /** Seconds it stays. */
  life: number;
}

export class DuelSim {
  readonly seed: number;
  /** The layer everybody digs in on this seed. */
  readonly layer: number;
  left: number = DUEL.seconds;
  /** The clock runs from the first tap on. */
  started = false;
  score = 0;
  blocks = 0;
  /** Sharp hits in a row. */
  streak = 0;
  damage = 0;
  spot: Spot | null = null;
  readonly finds: DuelFind[] = [];
  private spots = 0;
  private wait = 0;

  constructor(seed: number) {
    this.seed = challengeSeed(seed);
    this.layer = this.stream('layer').int(0, LAYERS.length - 1);
    this.nextSpot();
  }

  /** Everything is drawn from its own stream (seed, what, how many): how you play shifts nothing. */
  private stream(name: string): Rng {
    return createRng(this.seed + 1).fork(`duel:${name}`);
  }

  get over(): boolean {
    return this.left <= 0;
  }

  get hp(): number {
    return Math.min(DUEL.hpMax, DUEL.hp + Math.floor(this.blocks / DUEL.harder));
  }

  get golden(): boolean {
    // never the first block: it is there to get going
    return this.blocks > 0 && this.stream(`gold${this.blocks}`).int(1, DUEL.golden) === 1;
  }

  /** The luck the next block is opened at (as printed on screen). */
  get luck(): number {
    return Math.min(DUEL.luckMax, 1 + DUEL.luck * this.streak);
  }

  /** The finds worth the most, best first. */
  get best(): DuelFind[] {
    return [...this.finds].sort((a, b) => b.points - a.points).slice(0, 3);
  }

  private nextSpot(): void {
    const r = this.stream(`spot${this.spots++}`);
    this.spot = { x: 0.16 + r.next() * 0.68, y: 0.2 + r.next() * 0.6, life: DUEL.life };
  }

  /** Strike the block at `face` (0..1 of its width and height). */
  tap(face: { x: number; y: number }): DuelTap {
    const none: DuelTap = { over: this.over, sharp: false, broke: false, golden: false, points: 0, finds: [] };
    if (this.over) return none;
    this.started = true;
    const s = this.spot;
    const sharp = s !== null && Math.hypot(face.x - s.x, face.y - s.y) <= DUEL.radius;
    if (sharp) {
      this.streak += 1;
      this.spot = null;
      this.wait = DUEL.gap;
    }
    this.damage += sharp ? DUEL.sharp : 1;
    if (this.damage < this.hp) return { ...none, sharp };
    const golden = this.golden;
    const draw = this.stream(`find${this.blocks}`);
    const finds: DuelFind[] = [];
    for (let i = 0; i < (golden ? DUEL.rolls : 1); i++) {
      const fossil = rollFossil(this.layer, this.luck, draw);
      finds.push({ fossil, points: fossilPoints(fossil) });
    }
    const points = DUEL.block + finds.reduce((sum, f) => sum + f.points, 0);
    this.finds.push(...finds);
    this.score = Math.min(CHALLENGE_MAX, this.score + points);
    this.blocks += 1;
    this.damage = 0;
    return { over: false, sharp, broke: true, golden, points, finds };
  }

  /** A live race: the clock runs for both from the same moment, tapped or not. */
  begin(): void {
    this.started = true;
  }

  /**
   * Let the minute be `t` seconds old. In a race the time comes from the race's clock, never from
   * summed frames, so both digs end at the same moment. It goes there in small steps: a phone that
   * was in the background passes every mark it missed.
   */
  runTo(t: number): { missed: boolean; appeared: boolean; ended: boolean } {
    const out = { missed: false, appeared: false, ended: false };
    const goal = Math.max(0, DUEL.seconds - t);
    while (this.started && this.left > goal) {
      const r = this.tick(Math.min(STEP, this.left - goal));
      out.missed ||= r.missed;
      out.appeared ||= r.appeared;
      out.ended ||= r.ended;
    }
    return out;
  }

  /** Let `dt` seconds pass. */
  tick(dt: number): { missed: boolean; appeared: boolean; ended: boolean } {
    const out = { missed: false, appeared: false, ended: false };
    if (!this.started || this.over || !(dt > 0)) return out;
    this.left = Math.max(0, this.left - dt);
    if (this.spot) {
      this.spot.life -= dt;
      if (this.spot.life <= 0) {
        this.spot = null;
        this.wait = DUEL.gap;
        out.missed = this.streak > 0;
        this.streak = 0;
      }
    } else if ((this.wait -= dt) <= 0) {
      this.nextSpot();
      out.appeared = true;
    }
    if (this.left <= 0) {
      this.spot = null;
      out.ended = true;
    }
    return out;
  }
}

/** Points of the rarest fossil there is (every score fits a challenge code with room to spare). */
export const TOP_POINTS = Math.max(...FOSSILS.map(fossilPoints));
