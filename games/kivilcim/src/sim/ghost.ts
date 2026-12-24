/**
 * Ghosts (pure): a run kept as its input timeline and flown again. The climb never depends on the
 * input, so a ghost shows a line and a distance, not a time: it is always drawn at the height of
 * the spark, and "passing" it means flying higher than it died.
 *
 *   GhostRecorder   the hold state of every tick, as run lengths
 *   Ghost           what is kept (one short string in the save, encodeGhost / decodeGhost)
 *   GhostPath       the ghost flown again through RunSim, tick for tick: x by height
 *
 * A ghost carries a print of the shaft it was flown in and where it ended. A ghost whose print is
 * not the shaft's, or whose replay does not end on the same tick, in the same place and in the same
 * way, is dropped: a changed level loses its ghost, it never shows a wrong one.
 */
import { GEM_R, MINI_R, RAMP_PX, RAMP_START, SPARK_R, SPEED_MULT, TICK_HZ } from './constants';
import { POWER_R, POWER_STATS, POWERS, SLOW_IN_S, SLOW_K, SLOW_OUT_S, type PowerLevels } from './powers';
import { RunSim } from './run';
import type { GateKind, Track } from './track';

export interface Ghost {
  /** trackPrint of the shaft it was flown in. */
  print: number;
  /** Length of the run in sim ticks. */
  ticks: number;
  /** Where it ended: x in 1/100 px, height in px (rounded down). */
  endX: number;
  height: number;
  finished: boolean;
  /** Gems taken and near misses: which finished run is the better one. */
  gems: number;
  misses: number;
  /** Ticks between two changes of the input, the first of them released (0 = pressed at once). */
  runs: number[];
}

/** Longest run kept: ten minutes. Longest text: a level's 45 s with ten taps a second, and an endless run. */
export const GHOST_TICKS = 10 * 60 * TICK_HZ;
export const GHOST_CHARS = { level: 1600, run: 6000 } as const;

// ───────────────────────────────────────────────────────────── recording

export class GhostRecorder {
  private runs: number[] = [0];
  private held = false;
  private ticks = 0;
  private ok = true;

  reset(): void {
    this.runs = [0];
    this.held = false;
    this.ticks = 0;
    this.ok = true;
  }

  /** The run was touched by something that is not input (a continue): it cannot be flown again. */
  spoil(): void {
    this.ok = false;
  }

  /** The input of the tick about to run. */
  push(held: boolean): void {
    if (!this.ok) return;
    if (held !== this.held) {
      this.held = held;
      this.runs.push(0);
    }
    this.runs[this.runs.length - 1]! += 1;
    if (++this.ticks > GHOST_TICKS) this.ok = false;
  }

  /** The run that `sim` has just ended, or null when it cannot be replayed. */
  take(sim: RunSim, print: number): Ghost | null {
    if (!this.ok || this.ticks !== sim.tick || (sim.alive && !sim.finished)) return null;
    return { print, ticks: this.ticks, endX: Math.round(sim.x * 100), height: Math.floor(sim.y), finished: sim.finished, gems: sim.gemsTaken, misses: sim.nearMisses, runs: [...this.runs] };
  }
}

/**
 * Is `a` the better ghost to race? Until a level is finished: the one that got further. A finished
 * run always beats one that died; between two finished runs (they take the same time, to the tick)
 * the one with more gems, then the one with fewer near misses: those are the two stars a finished
 * level still has to give, so the ghost flies the line the player is after. Equal: the old one stays.
 */
export function betterGhost(a: Ghost, b: Ghost | null): boolean {
  if (!b) return true;
  if (a.finished !== b.finished) return a.finished;
  if (!a.finished) return a.height > b.height;
  return a.gems !== b.gems ? a.gems > b.gems : a.misses < b.misses;
}

// ───────────────────────────────────────────────────────────── text form

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
/** version . print . ticks . endX . height . finished . gems . misses . runs */
const FORM = /^1\.[0-9a-z]{1,7}\.[0-9a-z]{1,4}\.[0-9a-z]{1,4}\.[0-9a-z]{1,5}\.[01]\.[0-9a-z]{1,3}\.[0-9a-z]{1,3}\.[\w-]+$/;

/** One run length: 5 bits a character, low bits first, +32 while more follow (under 32 ticks: one). */
function packRuns(runs: readonly number[]): string {
  let out = '';
  for (const r of runs) {
    let v = r;
    while (v >= 32) {
      out += DIGITS[(v % 32) + 32];
      v = Math.floor(v / 32);
    }
    out += DIGITS[v];
  }
  return out;
}

export function encodeGhost(g: Ghost): string {
  const n = (v: number): string => v.toString(36);
  return ['1', n(g.print), n(g.ticks), n(g.endX), n(g.height), g.finished ? '1' : '0', n(Math.min(9999, g.gems)), n(Math.min(9999, g.misses)), packRuns(g.runs)].join('.');
}

/** Null for anything that is not a whole ghost of at most `chars` characters. */
export function decodeGhost(text: unknown, chars: number = GHOST_CHARS.run): Ghost | null {
  if (typeof text !== 'string' || text.length > chars || !FORM.test(text)) return null;
  const f = text.split('.');
  const n = (i: number): number => parseInt(f[i]!, 36);
  const runs: number[] = [];
  let v = 0;
  let mul = 1;
  for (const c of f[8]!) {
    const d = DIGITS.indexOf(c);
    v += (d % 32) * mul;
    mul *= 32;
    if (v > GHOST_TICKS) return null;
    if (d >= 32) continue;
    if (v === 0 && runs.length > 0) return null;
    runs.push(v);
    v = 0;
    mul = 1;
  }
  const ticks = n(2);
  if (mul !== 1 || ticks > GHOST_TICKS || ticks === 0 || runs.reduce((a, r) => a + r, 0) !== ticks) return null;
  const print = n(1);
  if (print > 0xffffffff) return null;
  return { print, ticks, endX: n(3), height: n(4), finished: f[5] === '1', gems: n(6), misses: n(7), runs };
}

// ───────────────────────────────────────────────────────────── which shaft

const GATE_CODES: Readonly<Record<GateKind, number>> = { fast: 1, slow: 2, normal: 3, mini: 4, big: 5, flip: 6, unflip: 7 };
/** The numbers of the sim itself: change one and every ghost flown under the old ones goes. */
const RULES: readonly number[] = [
  1, // raise it when RunSim's rules change in a way no number below shows
  TICK_HZ, SPARK_R, MINI_R, GEM_R, RAMP_PX, RAMP_START, SPEED_MULT.slow, SPEED_MULT.normal, SPEED_MULT.fast,
];
const POWER_RULES: readonly number[] = [POWER_R, SLOW_K, SLOW_IN_S, SLOW_OUT_S, ...POWERS.flatMap((k) => POWER_STATS[k].flatMap((s) => [s.seconds, s.reach]))];

/**
 * A 32-bit print of everything a run can touch: walls, hazards, gates, gems, powers, speeds and the
 * sim's own numbers. What is only drawn (sections, dark stretches, view twists) is left out. For an
 * endless shaft, take it of the first build (a longer build of the same seed only adds to it).
 */
export function trackPrint(t: Track): number {
  const f = new Float64Array(1);
  const w = new Uint32Array(f.buffer);
  let h = 0x811c9dc5;
  const put = (v: number): void => {
    f[0] = v;
    h = Math.imul(h ^ w[0]!, 0x01000193);
    h = Math.imul(h ^ w[1]!, 0x01000193);
    h ^= h >>> 15;
  };
  const all = (list: readonly object[]): void => {
    put(list.length);
    for (const o of list) for (const v of Object.values(o) as unknown[]) if (typeof v === 'number') put(v);
  };
  for (const v of RULES) put(v);
  for (const v of [t.length, t.startX, t.speed.base, t.speed.creep, t.speed.max, t.speed.ramp ? 1 : 0]) put(v);
  put(t.wy.length);
  for (const xs of [t.wy, t.lx, t.rx]) for (let i = 0; i < xs.length; i++) put(xs[i]!);
  for (const list of [t.blocks, t.bars, t.gems, t.pills, t.lasers, t.spinners, t.winds, t.portals, t.mirrors]) all(list);
  for (const g of t.gates) {
    put(g.y);
    put(GATE_CODES[g.kind]);
  }
  if (t.powers) for (const v of POWER_RULES) put(v);
  for (const p of t.powers ?? []) {
    put(p.y);
    put(p.x);
    put(POWERS.indexOf(p.kind));
  }
  return h >>> 0;
}

// ───────────────────────────────────────────────────────────── flying it again

/** Farther than this in one tick is a portal, not flight (px). */
const JUMP = 24;

/** A flown line: x at every height, tick by tick. */
export class GhostPath {
  /** The last tick at or below the height asked for (heights mostly go up, one tick at a time). */
  private k = 0;

  constructor(
    readonly ghost: Ghost,
    private readonly xs: Float32Array,
    private readonly ys: Float64Array,
  ) {}

  /** Last height and place of the run. */
  get endY(): number {
    return this.ys[this.ys.length - 1]!;
  }
  get endX(): number {
    return this.xs[this.xs.length - 1]!;
  }

  /** Heights and places of all ticks (tests, drawing). */
  get length(): number {
    return this.xs.length;
  }

  private seek(y: number): number {
    const ys = this.ys;
    const last = ys.length - 1;
    let k = this.k;
    if (y < ys[k]! - 400 || y > ys[k]! + 400) {
      let lo = 0;
      let hi = last;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ys[mid]! <= y) lo = mid;
        else hi = mid - 1;
      }
      k = lo;
    }
    while (k < last && ys[k + 1]! <= y) k++;
    while (k > 0 && ys[k]! > y) k--;
    return (this.k = k);
  }

  /** Where the ghost was at height y (its first or last place outside the flight). */
  xAt(y: number): number {
    const k = this.seek(y);
    const { xs, ys } = this;
    if (k >= xs.length - 1 || y <= ys[k]!) return xs[k]!;
    const a = xs[k]!;
    const b = xs[k + 1]!;
    if (Math.abs(b - a) > JUMP) return a;
    return a + ((b - a) * (y - ys[k]!)) / (ys[k + 1]! - ys[k]!);
  }
}

export interface ReplayOptions {
  /** Upgrade levels of the run (Endless and Dive), as the run was started. */
  power?: Readonly<PowerLevels>;
  /** The next longer build of the same shaft (endless grows ahead of the spark). */
  grow?: () => Track;
}

/** Endless grows once the spark is this close to the end of what is built (px). */
export const GROW_AT = 25_000;

/** Fly a ghost again. Null when this is not its shaft, or the flight does not end as it did. */
export function replayGhost(track: Track, print: number, g: Ghost, o: ReplayOptions = {}): GhostPath | null {
  if (g.print !== print) return null;
  const sim = new RunSim(track, o.power ? { power: o.power } : {});
  const xs = new Float32Array(g.ticks + 1);
  const ys = new Float64Array(g.ticks + 1);
  xs[0] = sim.x;
  let held = true;
  let n = 0;
  for (const run of g.runs) {
    held = !held;
    for (let i = 0; i < run; i++) {
      if (!sim.alive || sim.finished) return null;
      sim.step(held);
      n++;
      xs[n] = sim.x;
      ys[n] = sim.y;
      if (o.grow && sim.y >= sim.track.length - GROW_AT) sim.setTrack(o.grow());
    }
  }
  const same = sim.finished === g.finished && (sim.finished || !sim.alive) && Math.round(sim.x * 100) === g.endX && Math.floor(sim.y) === g.height;
  return same ? new GhostPath(g, xs, ys) : null;
}

// ───────────────────────────────────────────────────────────── the store

/** A run of Endless or Dive: its seed and upgrades belong to it. */
export interface RunGhost {
  seed: number;
  power: PowerLevels;
  code: string;
}

/** What is kept (src/ghosts.ts): one ghost per level, today's daily, the best Endless and Dive run. */
export interface GhostSave {
  levels: string[];
  daily: { date: string; code: string };
  endless: RunGhost | null;
  dive: RunGhost | null;
}

export const noGhosts = (levels: number): GhostSave => ({ levels: Array.from({ length: levels }, () => ''), daily: { date: '', code: '' }, endless: null, dive: null });

/** Repair a loaded store in place: what is not a ghost becomes none, the rest is kept. */
export function repairGhosts(raw: unknown, levels: number, power: (v: unknown) => PowerLevels): raw is GhostSave {
  if (typeof raw !== 'object' || raw === null) return false;
  const s = raw as Partial<Record<keyof GhostSave, unknown>>;
  const code = (v: unknown, chars: number): string => (decodeGhost(v, chars) ? (v as string) : '');
  const list = Array.isArray(s.levels) ? (s.levels as unknown[]) : [];
  s.levels = Array.from({ length: levels }, (_, i) => code(list[i], GHOST_CHARS.level));
  const day = (typeof s.daily === 'object' && s.daily !== null ? s.daily : {}) as { date?: unknown; code?: unknown };
  const date = typeof day.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day.date) ? day.date : '';
  const dc = date ? code(day.code, GHOST_CHARS.run) : '';
  s.daily = { date: dc ? date : '', code: dc };
  const run = (v: unknown): RunGhost | null => {
    if (typeof v !== 'object' || v === null) return null;
    const r = v as { seed?: unknown; power?: unknown; code?: unknown };
    const c = code(r.code, GHOST_CHARS.run);
    if (!c || typeof r.seed !== 'number' || !Number.isInteger(r.seed) || r.seed < 0 || r.seed > 0xffffffff) return null;
    return { seed: r.seed, power: power(r.power), code: c };
  };
  s.endless = run(s.endless);
  s.dive = run(s.dive);
  return true;
}
