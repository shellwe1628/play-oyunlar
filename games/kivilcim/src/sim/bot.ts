/**
 * The computer as a rival in the live race (pure): it really climbs the round's shaft, with the
 * same kit as the player, so every height it reaches is one a person could reach. The solver draws
 * the line a person would aim for, a stretch at a time and a little ahead of the spark (planning a
 * whole run at once would stop a phone for a second); the human model flies it with the reaction
 * and the timing slips of the chosen level. Same seed, round and level: the same climb.
 */
import { createRng, hashSeed } from '@oyun/core/pure';
import type { RaceBot } from '@oyun/core/racer';
import { TICK_HZ } from './constants';
import { HumanPilot, type HumanOptions, type Reference } from './human';
import { kinAdvance, kinStart, RunSim } from './run';
import { joinPrepared, K_REF, prepareFrom, solve, type Climb, type Prepared, type SolveOptions } from './solver';
import type { Track } from './track';
import { heightM, screenX, versusTrack, VERSUS_POWER } from './versus';

/** Ticks looked at in one go; a plan spans WINDOW of these pieces and keeps its first one. */
const PIECE = TICK_HZ / 2;
const WINDOW = 5;
/** The line is known at least this far ahead of the spark, and drawn on to twice that at leisure. */
const AHEAD = TICK_HZ;

/**
 * Easy · Medium · Hard · Master: how late it sees things and how far its finger slips (s). Middle
 * heights over many shafts: about 135, 280, 430 and 1150 m, with good and bad days at every level.
 */
const SKILLS: readonly Pick<HumanOptions, 'reactS' | 'noiseS'>[] = [
  { reactS: 0.38, noiseS: 0.28 },
  { reactS: 0.33, noiseS: 0.16 },
  { reactS: 0.29, noiseS: 0.116 },
  { reactS: 0.25, noiseS: 0.092 },
];

/** The line to aim for: the middle of the way, with few changes, growing ahead of the climb. */
class Line implements Reference {
  readonly held: number[] = [];
  readonly x: number[];
  readonly dir: number[] = [];
  readonly switches: number[] = [];
  private readonly sim: RunSim;
  /** The climb itself never depends on the input: the way ahead is looked at before the line gets there. */
  private readonly kin = kinStart();
  private readonly scout: Climb;
  private readonly seen: Prepared[] = [];
  private lastSwitch = 0;

  constructor(private readonly track: Track) {
    this.sim = new RunSim(track);
    this.x = [this.sim.x];
    this.scout = { track, climb: () => ({ kin: { ...this.kin }, lag: 0, slow: { slow: 0, depth: 0 } }) };
  }

  /** One small step of the planning: look at the next piece of the way, or draw the line through it. */
  grow(): void {
    if (this.seen.length < WINDOW) {
      const p = prepareFrom(this.scout, PIECE);
      for (let j = 0; j < p.tl.n; j++) kinAdvance(this.track, this.kin, p.tl.v[j]!);
      this.seen.push(p);
      return;
    }
    const { sim, held } = this;
    const from = sim.tick;
    const last = held[from - 1] === 1 ? 1 : 0;
    const p = this.seen.reduce(joinPrepared);
    const o: Omit<SolveOptions, 'minClear'> = { minHoldTicks: K_REF, comfort: { cap: 120, switchCost: 20 } };
    if (from) o.from = { tick: 0, x: sim.x, held: last, since: from - this.lastSwitch };
    const plan = solve(p, { ...o, minClear: 2 }) ?? solve(p, { ...o, minClear: 0 });
    this.seen.shift();
    for (let i = 0; i < PIECE; i++) {
      const h = plan ? plan.held[i]! : last;
      const j = held.length;
      if (j && h !== held[j - 1]) {
        this.switches.push(j);
        this.lastSwitch = j;
      }
      held.push(h);
      sim.step(h === 1);
      this.dir.push(sim.dir);
      this.x.push(sim.x);
    }
  }
}

/** A rival of level 0 … 3. Planning starts with the round's countdown, not with its first tick. */
export function climbBot(level: number): RaceBot {
  const skill = SKILLS[level] ?? SKILLS[0]!;
  return (seed, round) => {
    const { track } = versusTrack(seed);
    const line = new Line(track);
    while (line.held.length < AHEAD) line.grow();
    const sim = new RunSim(track, { power: VERSUS_POWER });
    const pilot = new HumanPilot(line, { ...skill, rng: createRng(hashSeed(`climb-${level}-${seed}-${round}`)) });
    return (t) => {
      const until = Math.floor(t * TICK_HZ);
      if (line.held.length < sim.clock + 2 * AHEAD) line.grow();
      while (sim.tick < until && sim.alive && !sim.finished) {
        while (line.held.length < sim.clock + AHEAD) line.grow();
        sim.step(pilot.held(sim));
      }
      return { s: heightM(sim.y), x: screenX(sim.x), e: !sim.alive || sim.finished };
    };
  };
}
