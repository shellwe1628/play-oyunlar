import { createRng, hashSeed } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { TrackBuilder } from '../../src/sim/builder';
import { DT, GEM_R, SPARK_R, START_X, TICK_HZ } from '../../src/sim/constants';
import { buildEndless, dailySeed } from '../../src/sim/endless';
import { buildLevel, LEVEL_COUNT } from '../../src/sim/levels';
import { PORT_H } from '../../src/sim/patterns';
import {
  buyPower,
  MAGNET_GEMS,
  MAGNET_LOOK,
  noPowers,
  POWER_COSTS,
  POWER_FROM_Y,
  POWER_GAP,
  POWER_MAX,
  POWER_R,
  powerLevels,
  POWERS,
  powerStats,
  SLOW_K,
  SPARE_SHIELD_GEMS,
  upgradeCost,
  type PowerKind,
  type PowerPickup,
} from '../../src/sim/powers';
import { defaults } from '../../src/sim/progress';
import { RunSim, type StepEvents } from '../../src/sim/run';
import { K_REF, prepare, prepareFrom, solve } from '../../src/sim/solver';
import { barCentre, sdf, segmentAt, wallXAt, type Track } from '../../src/sim/track';
import { LEVELS, SHAFTS } from './shaftPrints';

const print = (t: Track): string =>
  hashSeed(JSON.stringify(t, (_k, v: unknown) => (v instanceof Float64Array ? Array.from(v) : v)))
    .toString(16)
    .padStart(8, '0');
const without = (t: Track): Track => {
  const c = { ...t };
  delete c.powers;
  return c;
};

/** A straight, wide test shaft (half-width h) with the given pickups. */
function shaft(powers: PowerPickup[], opts: { h?: number; len?: number; edit?: (b: TrackBuilder) => void } = {}): Track {
  const b = new TrackBuilder({ speed: 500, startH: opts.h ?? 300 }).straight(opts.len ?? 20_000);
  opts.edit?.(b);
  return { ...b.finish(), powers };
}
const at = (kind: PowerKind, y: number, x = START_X): PowerPickup => ({ kind, x, y });
/** Keeps near the centre line: the direction that leads back to it, held for a few ticks. */
const centred = (sim: RunSim, aim = START_X): boolean => (Math.floor(sim.tick / 6) % 2 === 0 ? sim.x < aim : sim.dir === 1);
const run = (sim: RunSim, until: (s: RunSim) => boolean, input: (s: RunSim) => boolean = centred, onTick?: (ev: StepEvents) => void): void => {
  while (sim.alive && !sim.finished && !until(sim)) {
    const ev = sim.step(input(sim));
    onTick?.(ev);
  }
};

describe('a seed keeps its shaft', () => {
  it('endless, dive and daily shafts are what they were before power-ups', () => {
    for (const [name, want] of Object.entries(SHAFTS)) {
      const [mode, arg] = name.split(' ') as [string, string];
      const seed = mode === 'daily' ? dailySeed(arg) : Number(arg);
      const opts = mode === 'dive' ? { dive: true, segments: 60 } : {};
      expect(print(buildEndless(seed, opts).track), name).toBe(want);
      if (mode === 'daily') continue;
      const t = buildEndless(seed, { ...opts, powers: true }).track;
      expect(t.powers!.length, name).toBeGreaterThan(5);
      expect(print(without(t)), `${name} with powers`).toBe(want);
    }
  });

  it('levels 1-50 are what they were, and neither they nor the daily shaft have pickups', () => {
    for (let id = 1; id <= LEVEL_COUNT; id++) {
      const t = buildLevel(id);
      expect(print(t), `level ${id}`).toBe(LEVELS[id - 1]);
      expect(t.powers).toBeUndefined();
    }
    expect(buildEndless(dailySeed('2026-12-22')).track.powers).toBeUndefined();
  });

  it('a run started with powers on a track without pickups is the same run, tick for tick', () => {
    for (const t of [buildLevel(24), buildEndless(dailySeed('2026-12-22'), { segments: 20 }).track]) {
      const a = new RunSim(t);
      const b = new RunSim(t, { power: { shield: 3, magnet: 3, slow: 3 } });
      for (let j = 0; j < 4000 && a.alive; j++) {
        const held = centred(a);
        const ea = { ...a.step(held) };
        expect({ ...b.step(held) }).toEqual(ea);
        expect([b.x, b.y, b.t, b.clearance]).toEqual([a.x, a.y, a.t, a.clearance]);
      }
      expect(b.alive).toBe(a.alive);
    }
  });

  it('a run started without powers ignores the pickups', () => {
    const t = shaft([at('shield', 1000), at('slow', 2000)]);
    const sim = new RunSim(t);
    run(sim, (s) => s.y > 3000, centred, (ev) => expect(ev.power).toBeNull());
    expect(sim.power).toBeNull();
    expect(sim.t).toBe(sim.tick * DT);
  });
});

describe('placement', () => {
  const builds = Array.from({ length: 40 }, (_, i) => buildEndless(i + 1, { segments: 160, powers: true }));

  it('sits in the standard port below a join, well inside the walls and clear of every hazard', () => {
    for (const { track, joins } of builds) {
      for (const p of track.powers!) {
        const j = joins.find((y) => y >= p.y)!;
        expect(j - p.y).toBeCloseTo(60, 6);
        const i = segmentAt(track.wy, p.y);
        expect(wallXAt(track.wy, track.lx, i, p.y)).toBeCloseTo(START_X - PORT_H, 6);
        expect(sdf(track, p.x, p.y, 0)).toBeGreaterThan(POWER_R + 40);
        for (const g of track.gems) expect(Math.hypot(g.x - p.x, g.y - p.y)).toBeGreaterThan(POWER_R + GEM_R);
      }
    }
  });

  it('keeps its distance, starts early, never repeats a power back to back, and deals all three', () => {
    const count = { shield: 0, magnet: 0, slow: 0 };
    let gaps = 0;
    let n = 0;
    for (const { track } of builds) {
      const ps = track.powers!;
      expect(ps[0]!.y).toBeGreaterThanOrEqual(POWER_FROM_Y);
      expect(ps[0]!.y).toBeLessThan(12_000);
      ps.forEach((p, i) => {
        count[p.kind]++;
        if (i === 0) return;
        const gap = p.y - ps[i - 1]!.y;
        expect(gap).toBeGreaterThanOrEqual(POWER_GAP);
        expect(gap).toBeLessThan(20_000);
        expect(p.kind).not.toBe(ps[i - 1]!.kind);
        gaps += gap;
        n++;
      });
    }
    const total = count.shield + count.magnet + count.slow;
    expect(gaps / n).toBeGreaterThan(6500);
    expect(gaps / n).toBeLessThan(9500);
    for (const k of POWERS) expect(count[k] / total, k).toBeGreaterThan(0.1);
  });

  it('a magnet always has gems ahead; slow time prefers the join before a needle or a rhythm run', () => {
    let crux = 0;
    let slows = 0;
    for (const { track, joins, kinds } of builds) {
      for (const p of track.powers!) {
        if (p.kind === 'magnet') expect(track.gems.filter((g) => g.y > p.y && g.y < p.y + MAGNET_LOOK).length).toBeGreaterThanOrEqual(MAGNET_GEMS);
        if (p.kind !== 'slow') continue;
        slows++;
        const next = kinds[joins.findIndex((y) => y >= p.y) + 1];
        if (next === 'needle' || next === 'rhythm') crux++;
      }
    }
    const all = builds.flatMap((b) => b.kinds);
    const share = all.filter((k) => k === 'needle' || k === 'rhythm').length / all.length;
    expect(crux / slows).toBeGreaterThan(share * 1.4);
  });

  it('is fixed by the seed, and a longer build starts with the pickups of the shorter one', () => {
    expect(buildEndless(9, { powers: true }).track.powers).toEqual(buildEndless(9, { powers: true }).track.powers);
    expect(buildEndless(9, { powers: true }).track.powers).not.toEqual(buildEndless(10, { powers: true }).track.powers);
    for (let seed = 1; seed <= 25; seed++) {
      const short = buildEndless(seed, { segments: 160, powers: true }).track;
      const long = buildEndless(seed, { segments: 320, powers: true }).track;
      expect(long.powers!.slice(0, short.powers!.length)).toEqual(short.powers);
      // The scene swaps builds 25 000 px before the end: whatever is new is still out of sight.
      expect(long.powers![short.powers!.length]!.y).toBeGreaterThan(short.length - 25_000 + 5000);
    }
  });

  it('every pickup can be flown through on one clean line (8 px from every hazard, 100 ms inputs)', () => {
    for (let seed = 200; seed < 212; seed++) {
      const { track } = buildEndless(seed, { segments: 30, powers: true });
      const p = prepare(track);
      // Stand the pickups in for the gems: a smaller target than the real thing.
      const plan = solve({ ...p, track: { ...track, gems: track.powers! } }, { minClear: 8, minHoldTicks: K_REF, gems: true });
      expect(plan, `seed ${seed}`).not.toBeNull();
    }
  }, 60_000);
});

describe('shield', () => {
  const power = noPowers();

  it('absorbs exactly one hit, keeps the spark safe for a second, then the next hit kills', () => {
    const t = shaft([at('shield', 600)]);
    const sim = new RunSim(t, { power });
    const seen: string[] = [];
    let brokeAt = 0;
    let endedAt = 0;
    run(sim, (s) => s.y > 700);
    expect(sim.power!.shield).toBe(true);
    // Hold right into the wall, and keep holding.
    run(sim, () => false, () => true, (ev) => {
      if (ev.shieldBroken) {
        seen.push(`broken ${ev.shieldCause}`);
        brokeAt = sim.tick;
        expect(sim.power!.shield).toBe(false);
        expect(sim.power!.left('guard')).toBe(1);
      }
      if (ev.guardEnded) {
        seen.push('ended');
        endedAt = sim.tick;
      }
      if (ev.died) seen.push('died');
    });
    expect(seen).toEqual(['broken wall', 'ended', 'died']);
    expect(endedAt - brokeAt).toBe(powerStats('shield', 0).seconds * TICK_HZ);
    expect(sim.alive).toBe(false);
  });

  it('while safe the spark slides along the walls (slanted ones too) and scores no near miss', () => {
    const zig = new TrackBuilder({ speed: 500, startH: 300 }).straight(800).zig(6, 300, 100).straight(400);
    const t: Track = { ...zig.finish(), powers: [at('shield', 500)] };
    const sim = new RunSim(t, { power: { ...power, shield: 3 } });
    let safe = 0;
    run(sim, () => false, (r) => (r.y < 550 ? centred(r) : true), (ev) => {
      expect(ev.nearMiss && sim.power!.guard > 0).toBe(false);
      if (sim.power!.guard <= 0) return;
      safe++;
      const i = segmentAt(t.wy, sim.y);
      expect(sim.x - SPARK_R).toBeGreaterThanOrEqual(wallXAt(t.wy, t.lx, i, sim.y));
      expect(sim.x + SPARK_R).toBeLessThanOrEqual(wallXAt(t.wy, t.rx, i, sim.y));
      expect(sim.clearance).toBeGreaterThanOrEqual(0);
    });
    expect(safe).toBeGreaterThanOrEqual(powerStats('shield', 3).seconds * TICK_HZ - 1);
    expect(sim.nearMisses).toBe(0);
  });

  it('flies through what it hit and never becomes mortal inside a hazard', () => {
    // A bed of blocks far longer than the safe second: the moment only ends in the clear after it.
    const t = shaft([at('shield', 300)], {
      edit: (b) => {
        for (let y = 1000; y < 2400; y += 30) b.addBlock(START_X, y, 60);
      },
    });
    const sim = new RunSim(t, { power });
    let ended = 0;
    run(sim, (s) => s.y > 3000, centred, (ev) => {
      if (ev.shieldBroken) expect(ev.shieldCause).toBe('block');
      if (ev.guardEnded) ended = sim.y;
    });
    expect(sim.alive).toBe(true);
    expect(ended).toBeGreaterThan(2400);
  });

  it('on real shafts, whatever the input, it lasts its second and at most a moment more', () => {
    const rng = createRng(5);
    const want = powerStats('shield', 0).seconds * TICK_HZ;
    let hits = 0;
    let longest = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { track } = buildEndless(seed, { segments: 20 });
      const sim = new RunSim({ ...track, powers: [] }, { power });
      sim.power!.take('shield');
      let held = false;
      let brokeAt = -1;
      run(sim, () => false, () => (rng.chance(0.02) ? (held = !held) : held), (ev) => {
        if (ev.shieldBroken) brokeAt = sim.tick;
        if (!ev.guardEnded) return;
        hits++;
        expect(sim.tick - brokeAt).toBeGreaterThanOrEqual(want);
        longest = Math.max(longest, sim.tick - brokeAt);
      });
      expect(sim.alive && !sim.finished).toBe(false);
    }
    expect(hits).toBeGreaterThan(50);
    expect(longest).toBeLessThan(want + 0.6 * TICK_HZ);
  });

  it('only one is held: a second one pays gems instead, and there is no second life in it', () => {
    const t = shaft([at('shield', 600), at('shield', 1200)]);
    const sim = new RunSim(t, { power });
    const spare: boolean[] = [];
    run(sim, (s) => s.y > 1500, centred, (ev) => void (ev.power && spare.push(ev.spare)));
    expect(spare).toEqual([false, true]);
    expect(sim.gemsTaken).toBe(SPARE_SHIELD_GEMS);
    let broken = 0;
    run(sim, () => false, () => true, (ev) => void (ev.shieldBroken && broken++));
    expect(broken).toBe(1);
    expect(sim.alive).toBe(false);
  });

  it('upgrades lengthen the safe moment', () => {
    const safeTicks = (shield: number): number => {
      const sim = new RunSim(shaft([at('shield', 600)]), { power: { ...power, shield } });
      let n = 0;
      run(sim, (s) => s.y > 700);
      run(sim, () => false, () => true, () => void (sim.power!.guard > 0 && n++));
      return n;
    };
    const n = [0, 1, 2, 3].map(safeTicks);
    for (let i = 1; i < 4; i++) expect(n[i]!).toBeGreaterThan(n[i - 1]!);
  });
});

describe('magnet', () => {
  /** Gems on both walls, `dx` from the centre line. */
  const gemShaft = (dx: number): Track =>
    shaft([at('magnet', 600)], {
      len: 12_000,
      edit: (b) => {
        for (let k = 0; k < 20; k++) b.addGem(START_X + (k % 2 ? dx : -dx), 1000 + k * 500);
      },
    });

  it('takes gems in reach for eight seconds, each once, flagged as pulled', () => {
    const t = gemShaft(200);
    const sim = new RunSim(t, { power: noPowers() });
    const got: number[] = [];
    let start = 0;
    let end = 0;
    run(sim, () => false, centred, (ev) => {
      if (ev.power) start = sim.tick;
      if (ev.gem >= 0) {
        expect(ev.pulled).toBe(true);
        expect(Math.hypot(t.gems[ev.gem]!.x - sim.x, t.gems[ev.gem]!.y - sim.y)).toBeLessThan(powerStats('magnet', 0).reach + 1);
        got.push(ev.gem);
      }
      if (ev.magnetEnded) end = sim.tick;
    });
    expect(end - start + 1).toBe(8 * TICK_HZ); // the tick of the pickup counts
    // 8 s at 500 px/s = 4000 px: eight gems, then none.
    expect(got).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(sim.gemsTaken).toBe(8);
    expect(sim.power!.reach).toBe(0);
  });

  it('does not reach past its radius; upgrades widen and lengthen it', () => {
    const take = (magnet: number, dx: number): number => {
      const sim = new RunSim(gemShaft(dx), { power: { ...noPowers(), magnet } });
      run(sim, () => false);
      return sim.gemsTaken;
    };
    expect(take(0, 270)).toBe(0);
    expect(take(3, 270)).toBeGreaterThan(8);
    expect(take(3, 200)).toBeGreaterThan(take(0, 200));
  });

  it('a gem touched under the magnet is a plain gem', () => {
    const t = shaft([at('magnet', 600)], { edit: (b) => void b.addGem(START_X, 640) });
    const sim = new RunSim(t, { power: noPowers() });
    const pulled: boolean[] = [];
    run(sim, (s) => s.y > 900, centred, (ev) => void (ev.gem >= 0 && pulled.push(ev.pulled)));
    expect(pulled).toHaveLength(1);
    expect(sim.gemsTaken).toBe(1);
  });
});

describe('slow time', () => {
  it('slows climb and sideways speed together: the line stays at 45 degrees', () => {
    const sim = new RunSim(shaft([at('slow', 600)]), { power: noPowers() });
    let min = Infinity;
    let slowTicks = 0;
    let ended = 0;
    let prevK = 1;
    run(sim, (s) => s.y > 6000, centred, () => undefined);
    const again = new RunSim(shaft([at('slow', 600)]), { power: noPowers() });
    while (again.y < 6000) {
      const { x, y } = again;
      const k = again.timeK;
      const v = again.speed;
      const ev = again.step(centred(again));
      expect(Math.abs(again.x - x)).toBeCloseTo(again.y - y, 9);
      expect(again.y - y).toBeCloseTo(v * DT, 9);
      expect(Math.abs(k - prevK)).toBeLessThan(0.02); // eased, never a jolt
      prevK = k;
      if (k < 1) slowTicks++;
      min = Math.min(min, k);
      if (ev.slowEnded) ended++;
    }
    expect(min).toBeCloseTo(SLOW_K, 9);
    expect(slowTicks).toBe(4 * TICK_HZ);
    expect(ended).toBe(1);
    expect(again.timeK).toBe(1);
    expect([again.x, again.y, again.t]).toEqual([sim.x, sim.y, sim.t]);
  });

  it('the shaft clock falls behind with the climb: every bar is where it would have been', () => {
    const base = buildEndless(5, { segments: 40 }).track;
    expect(base.bars.length).toBeGreaterThan(5);
    const heights = base.bars.map((b) => b.y);
    /** Bar positions as the spark (made unhittable) reaches each bar's height. */
    const atBars = (t: Track, power?: ReturnType<typeof noPowers>): { x: number[]; ticks: number } => {
      const sim = new RunSim({ ...t, wy: Float64Array.from([-900, 1e6]), lx: Float64Array.from([-1e6, -1e6]), rx: Float64Array.from([1e6, 1e6]), blocks: [], bars: [], gems: [] }, power ? { power } : {});
      const x: number[] = [];
      while (x.length < heights.length) {
        sim.step(sim.x < START_X);
        if (sim.y >= heights[x.length]!) x.push(barCentre(base.bars[x.length]!, sim.t));
      }
      return { x, ticks: sim.tick };
    };
    const plain = atBars(base);
    const powers = heights.slice(0, -1).filter((_, i) => i % 3 === 0).map((y) => at('slow', y - 300));
    const slow = atBars({ ...base, powers }, noPowers());
    expect(slow.ticks).toBeGreaterThan(plain.ticks + 100);
    plain.x.forEach((x, i) => expect(Math.abs(slow.x[i]! - x), `bar ${i}`).toBeLessThan(5));
  });

  it('a plan for the shaft still flies it when slow time runs in the middle (same line, by height)', () => {
    const { track } = buildEndless(12, { segments: 14 });
    const plan = solve(prepare(track), { minClear: 6, minHoldTicks: K_REF })!;
    const sim = new RunSim({ ...track, powers: [at('slow', 5000), at('slow', 12_000)] }, { power: { ...noPowers(), slow: 3 } });
    let low = Infinity;
    // Pickups are taken wherever the line passes: move them onto it.
    const line = new RunSim(track);
    for (const p of sim.track.powers!) {
      while (line.y < p.y) line.step(plan.held[line.tick] === 1);
      p.x = line.x;
    }
    let taken = 0;
    while (sim.alive && !sim.finished) {
      const ev = sim.step(plan.held[Math.min(plan.held.length - 1, Math.round(sim.clock))] === 1);
      if (ev.power) taken++;
      low = Math.min(low, sim.clearance);
    }
    expect(taken).toBe(2);
    expect(sim.finished).toBe(true);
    expect(low).toBeGreaterThan(0);
  }, 30_000);

  it('taking another while it runs starts the time again without a jump', () => {
    const sim = new RunSim(shaft([at('slow', 600), at('slow', 1200)]), { power: noPowers() });
    let prev = 1;
    let slowTicks = 0;
    run(sim, (s) => s.y > 6000, centred, () => {
      expect(Math.abs(sim.timeK - prev)).toBeLessThan(0.02);
      prev = sim.timeK;
      if (prev < 1) slowTicks++;
    });
    expect(slowTicks).toBeGreaterThan(5 * TICK_HZ);
    expect(slowTicks).toBeLessThan(8 * TICK_HZ);
  });

  it('planning ahead from the middle of slow time is exact (the autopilot)', () => {
    const { track } = buildEndless(21, { segments: 30, powers: true });
    const sim = new RunSim({ ...track, powers: [at('slow', 6000)] }, { power: noPowers() });
    const first = solve(prepare(track, { toTick: 2400 }), { minClear: 4, minHoldTicks: K_REF })!;
    const line = new RunSim(track);
    while (line.y < 6000) line.step(first.held[line.tick] === 1);
    sim.track.powers![0]!.x = line.x;
    while (sim.power!.slow === 0) sim.step(first.held[sim.tick] === 1);
    for (let i = 0; i < 100; i++) sim.step(first.held[Math.round(sim.clock)] === 1);
    expect(sim.timeK).toBeCloseTo(SLOW_K, 6);
    const p = prepareFrom(sim, 900);
    expect(p.tl.n).toBe(900);
    const held = sim.dir === 1 ? 1 : 0;
    const plan = solve(p, { minClear: 2, minHoldTicks: K_REF, from: { tick: 0, x: sim.x, held, since: K_REF } })!;
    for (let j = 0; j < 900; j++) {
      sim.step(plan.held[j] === 1);
      expect(sim.y).toBe(p.tl.y[j + 1]);
      expect(sim.t).toBe(p.tl.t[j + 1]);
      expect(sim.clearance).toBeGreaterThanOrEqual(2);
    }
    expect(sim.timeK).toBe(1);
  }, 30_000);
});

describe('a run with powers', () => {
  const fly = (sim: RunSim, ticks: number, out: number[]): void => {
    for (let j = 0; j < ticks && sim.alive; j++) {
      const ev = sim.step(centred(sim, START_X + 25));
      out.push(sim.x, sim.y, sim.t, ev.power ? 1 : 0, ev.gem, sim.power!.guard, sim.power!.magnet, sim.power!.slow);
    }
  };
  const track = (): Track => {
    const powers = [at('magnet', 900), at('shield', 1300), at('slow', 1500), at('shield', 2600), at('slow', 5200), at('magnet', 6500)];
    return shaft(powers, {
      edit: (b) => {
        for (let k = 0; k < 24; k++) b.addGem(START_X + (k % 2 ? 180 : -180), 800 + k * 400);
        for (let k = 0; k < 6; k++) b.addBlock(START_X + 56, 3200 + k * 900, 50);
      },
    });
  };

  it('repeats exactly, and goes on exactly from a clone', () => {
    const a: number[] = [];
    const b: number[] = [];
    fly(new RunSim(track(), { power: noPowers() }), 3000, a);
    const sim = new RunSim(track(), { power: noPowers() });
    fly(sim, 500, b);
    expect(sim.power!.slow).toBeGreaterThan(0); // cloned in the middle of it
    const copy = sim.clone();
    const rest: number[] = [];
    fly(sim, 2500, rest);
    expect([...b, ...rest]).toEqual(a);
    const again: number[] = [];
    fly(copy, 2500, again);
    expect(again).toEqual(rest);
  });

  it('carries its powers over to a longer build', () => {
    const short = buildEndless(3, { segments: 40, powers: true }).track;
    const long = buildEndless(3, { segments: 80, powers: true }).track;
    const sim = new RunSim(short, { power: noPowers() });
    sim.power!.taken[0] = 1;
    sim.power!.take('shield');
    sim.power!.take('magnet');
    sim.setTrack(long);
    expect(sim.power!.taken).toHaveLength(long.powers!.length);
    expect(Array.from(sim.power!.taken.slice(0, 2))).toEqual([1, 0]);
    expect(sim.power!.shield).toBe(true);
    expect(sim.power!.left('magnet')).toBe(1);
  });
});

describe('upgrades', () => {
  it('three per power, each dearer and better than the last', () => {
    for (const k of POWERS) {
      expect(POWER_COSTS[k]).toHaveLength(POWER_MAX);
      for (let l = 1; l <= POWER_MAX; l++) {
        const a = powerStats(k, l - 1);
        const b = powerStats(k, l);
        expect(b.seconds, k).toBeGreaterThan(a.seconds);
        expect(b.reach).toBeGreaterThanOrEqual(a.reach);
        if (l > 1) expect(POWER_COSTS[k][l - 1]!).toBeGreaterThan(POWER_COSTS[k][l - 2]!);
      }
    }
    expect([powerStats('magnet', 0).seconds, powerStats('slow', 0).seconds]).toEqual([8, 4]);
  });

  it('are paid in gems, one level at a time, until the power is full', () => {
    const d = defaults();
    expect(powerLevels(d)).toEqual({ shield: 0, magnet: 0, slow: 0 });
    d.gems = POWER_COSTS.magnet[0]! - 1;
    expect(buyPower(d, 'magnet')).toBe('poor');
    expect(d.power.magnet).toBe(0);
    d.gems = POWER_COSTS.magnet.reduce((a, b) => a + b, 0) + 7;
    for (let l = 0; l < POWER_MAX; l++) {
      expect(upgradeCost(d, 'magnet')).toBe(POWER_COSTS.magnet[l]);
      expect(buyPower(d, 'magnet')).toBe('bought');
    }
    expect(d.gems).toBe(7);
    expect(upgradeCost(d, 'magnet')).toBeNull();
    d.gems = 1e6;
    expect(buyPower(d, 'magnet')).toBe('max');
    expect(d.gems).toBe(1e6);
    expect(d.power).toEqual({ shield: 0, magnet: 3, slow: 0 });
  });
});
