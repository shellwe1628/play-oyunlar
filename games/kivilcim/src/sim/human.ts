/**
 * A closed-loop "human" player model (pure), used to tune the levels for people, not for the
 * solver. It knows the line it wants to fly (a solver plan: the level is in view ahead), but:
 *  - it commits to each input change REACT_S before it happens, from what it sees at that
 *    moment: its sideways offset from the line, which it corrects by switching earlier or later;
 *  - every change lands with uniform timing noise of ±NOISE_S;
 *  - it cannot correct an error faster than its reaction time.
 * The plan runs on the shaft's clock. In slow time that clock is behind the player's, whose
 * reaction and timing noise stay what they are in real seconds: that is all slow time gives.
 */
import type { Rng } from '@oyun/core/pure';
import { DT, TICK_HZ } from './constants';
import type { PowerLevels } from './powers';
import { RunSim } from './run';
import type { Track } from './track';

export const REACT_S = 0.25;
export const NOISE_S = 0.04;
/** Largest correction a player makes to one switch (s). */
const MAX_CORRECTION_S = 0.15;

export interface Reference {
  held: ArrayLike<number>;
  /** Planned x after j ticks (row j). */
  x: ArrayLike<number>;
  /** Planned direction during tick j. */
  dir: ArrayLike<number>;
  /** Ticks at which the planned input changes. */
  switches: readonly number[];
}

/** Replay a plan and keep its line. */
export function reference(track: Track, held: Uint8Array): Reference {
  const sim = new RunSim(track);
  const x = new Float64Array(held.length + 1);
  const dir = new Int8Array(held.length);
  x[0] = sim.x;
  for (let j = 0; j < held.length; j++) {
    sim.step(held[j] === 1);
    dir[j] = sim.dir;
    x[j + 1] = sim.x;
  }
  const switches: number[] = [];
  for (let j = 1; j < held.length; j++) if (held[j] !== held[j - 1]) switches.push(j);
  return { held, x, dir, switches };
}

export interface HumanOptions {
  rng: Rng;
  reactS?: number;
  noiseS?: number;
  /** Fly with the track's power-ups at these upgrade levels. */
  power?: Readonly<PowerLevels>;
  /** Diagnostics: called every tick with the offset from the line. */
  onTick?: (tick: number, offset: number) => void;
}

export interface HumanResult {
  finished: boolean;
  progress: number;
  gems: number;
  /** Power-ups taken. */
  powers: number;
}

/** The planned x at a (possibly fractional) tick of the plan. */
function lineAt(x: ArrayLike<number>, j: number, fallback: number): number {
  const n = x.length - 1;
  if (j >= n) return x[n] ?? fallback;
  const i = Math.floor(j);
  return i === j ? x[i]! : x[i]! + (x[i + 1]! - x[i]!) * (j - i);
}

/**
 * The model's hand: asked before every tick of a run, it says whether the finger is down. The line
 * may still be growing while it flies (bot.ts), as long as it is planned past the reaction time.
 */
export class HumanPilot {
  private readonly react: number;
  private readonly noise: number;
  private readonly actual: number[] = [];
  private readonly planned: number[] = [];
  private readonly before: number[] = [];
  private committed = 0;
  private applied = 0;
  private input: boolean | null = null;

  constructor(private readonly ref: Reference, private readonly opts: Pick<HumanOptions, 'rng' | 'reactS' | 'noiseS'>) {
    this.react = Math.round((opts.reactS ?? REACT_S) * TICK_HZ);
    this.noise = (opts.noiseS ?? NOISE_S) * TICK_HZ;
  }

  held(sim: RunSim): boolean {
    const { ref, actual, planned, before } = this;
    this.input ??= ref.held[0] === 1;
    const S = ref.switches;
    const maxCorr = MAX_CORRECTION_S * TICK_HZ;
    // j: where the run is in the plan (the tick count, until slow time has run).
    const j = sim.clock;
    const k = sim.timeK;
    while (this.committed < S.length && j >= S[this.committed]! - this.react * k) {
      const s = S[this.committed]!;
      const v2 = (2 * sim.speed * DT) / k;
      // What the player sees now, plus what its already-committed switches will still do.
      let predicted = sim.x - lineAt(ref.x, j, sim.x);
      for (let c = actual.length - 1; c >= 0; c--) {
        const a = actual[c]!;
        const p = planned[c]!;
        const end = Math.max(a, p);
        if (end <= j) break;
        const len = end - Math.max(j, Math.min(a, p));
        predicted += (a < p ? -1 : 1) * v2 * before[c]! * len;
      }
      const d0 = ref.dir[s - 1] ?? 1;
      let corr = (predicted * d0) / v2;
      corr = Math.max(-maxCorr, Math.min(maxCorr, corr));
      const t = s - corr + this.opts.rng.range(-this.noise, this.noise) * k;
      const prev = actual.length ? actual[actual.length - 1]! + 1 : 0;
      actual.push(Math.max(j, prev, Math.round(t)));
      planned.push(s);
      before.push(d0);
      this.committed++;
    }
    while (this.applied < actual.length && actual[this.applied]! <= j) {
      this.input = !this.input;
      this.applied++;
    }
    return this.input;
  }
}

/** One attempt by the model. */
export function humanAttempt(track: Track, ref: Reference, opts: HumanOptions): HumanResult {
  const sim = new RunSim(track, opts.power ? { power: opts.power } : {});
  const pilot = new HumanPilot(ref, opts);
  let powers = 0;
  const n = ref.held.length;
  while (sim.clock < n + 2 * TICK_HZ && sim.alive && !sim.finished) {
    const ev = sim.step(pilot.held(sim));
    if (ev.power) powers++;
    opts.onTick?.(sim.tick - 1, sim.x - lineAt(ref.x, sim.clock, sim.x));
  }
  return { finished: sim.finished, progress: sim.progress, gems: sim.gemsTaken, powers };
}

/** Finish rate of the model over `attempts` seeded attempts. */
export function humanRate(track: Track, ref: Reference, attempts: number, rng: Rng): { rate: number; meanProgress: number } {
  let fin = 0;
  let prog = 0;
  for (let a = 0; a < attempts; a++) {
    const r = humanAttempt(track, ref, { rng });
    if (r.finished) fin++;
    prog += r.progress;
  }
  return { rate: fin / attempts, meanProgress: prog / attempts };
}
