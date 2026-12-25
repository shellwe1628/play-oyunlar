import { createRng, createSaveStore, memoryStorage, type Rng } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { ghostOptions } from '../../src/ghosts';
import { saveOptions } from '../../src/save';
import { buildEndless, dailySeed } from '../../src/sim/endless';
import { betterGhost, decodeGhost, encodeGhost, GHOST_CHARS, GHOST_TICKS, GhostRecorder, GROW_AT, noGhosts, replayGhost, trackPrint, type Ghost } from '../../src/sim/ghost';
import { buildLevel, LEVEL_COUNT } from '../../src/sim/levels';
import { noPowers, type PowerLevels } from '../../src/sim/powers';
import { defaults } from '../../src/sim/progress';
import { RunSim } from '../../src/sim/run';
import { K_REF, prepare, solve } from '../../src/sim/solver';
import type { Track } from '../../src/sim/track';

interface Flight {
  sim: RunSim;
  ghost: Ghost | null;
  xs: number[];
  ys: number[];
  shields: number;
  slows: number;
  magnets: number;
  grown: number;
}

/**
 * A clumsy pilot: every few ticks it takes the input that stays clear for longer (looking half a
 * second ahead), and now and then does something else. It dies sooner or later, all over the shaft.
 */
function fly(track: Track, rng: Rng, o: { power?: PowerLevels; slip?: number; grow?: () => Track; held?: Uint8Array; maxTicks?: number } = {}): Flight {
  const sim = new RunSim(track, o.power ? { power: { ...o.power } } : {});
  const rec = new GhostRecorder();
  const f: Flight = { sim, ghost: null, xs: [sim.x], ys: [0], shields: 0, slows: 0, magnets: 0, grown: 0 };
  let held: boolean = false;
  let next = 0;
  while (sim.alive && !sim.finished && sim.tick < (o.maxTicks ?? 40_000)) {
    if (o.held) held = o.held[sim.tick] === 1;
    else if (sim.tick >= next) {
      next = sim.tick + 3 + rng.int(0, 9);
      let best = -1;
      for (let side = 0; side < 2; side++) {
        const h: boolean = side === 0 ? held : !held;
        const c = sim.clone();
        let score: number = 0;
        for (let k = 0; k < 60 && c.alive; k++) {
          c.step(k < 16 ? h : Math.floor((k - 16) / 14) % 2 === 0 ? !h : h);
          score += 1 + Math.min(60, c.clearance) / 200;
        }
        if (score > best) {
          best = score;
          held = h;
        }
      }
      if (rng.next() < (o.slip ?? 0.03)) held = !held;
    }
    rec.push(held);
    const ev = sim.step(held);
    if (ev.shieldBroken) f.shields++;
    if (ev.power === 'slow') f.slows++;
    if (ev.power === 'magnet') f.magnets++;
    f.xs.push(sim.x);
    f.ys.push(sim.y);
    if (o.grow && sim.y >= sim.track.length - GROW_AT) {
      sim.setTrack(o.grow());
      f.grown++;
    }
  }
  f.ghost = rec.take(sim, trackPrint(track));
  return f;
}

/** Through the save's text and back, flown again: the same place at every tick, to the last bit. */
function expectSame(f: Flight, track: Track, name: string, o: Parameters<typeof replayGhost>[3] = {}): void {
  const g = decodeGhost(encodeGhost(f.ghost!));
  expect(g, name).toEqual(f.ghost);
  const path = replayGhost(track, trackPrint(track), g!, o);
  expect(path, `${name} replays`).not.toBeNull();
  expect(path!.length).toBe(f.xs.length);
  expect(path!.endY).toBe(f.sim.y);
  let off = 0;
  for (let k = 0; k < f.xs.length; k++) if (path!.xAt(f.ys[k]!) !== Math.fround(f.xs[k]!)) off++;
  expect(off, `${name}: ticks off the flown line`).toBe(0);
}

describe('a ghost flies the run again, exactly', () => {
  it('every level: a run, wherever it ends', () => {
    const rng = createRng(11);
    for (let id = 1; id <= LEVEL_COUNT; id++) {
      const track = buildLevel(id);
      const f = fly(track, rng.fork(`level ${id}`), { slip: 0.05 });
      expect(f.ghost!.finished).toBe(f.sim.finished);
      expectSame(f, track, `level ${id}`);
    }
  }, 120_000);

  it('finished runs: gates, portals with a mirror twin, a boss', () => {
    for (const id of [1, 34, 50]) {
      const track = buildLevel(id);
      const plan = solve(prepare(track), { minClear: 6, minHoldTicks: K_REF, gems: true })!;
      const f = fly(track, createRng(1), { held: plan.held });
      expect(f.sim.finished, `level ${id}`).toBe(true);
      expect(f.ghost).toMatchObject({ finished: true, gems: 3 });
      expectSame(f, track, `level ${id}`);
    }
  }, 120_000);

  it('the daily shaft', () => {
    const track = buildEndless(dailySeed('2026-12-24')).track;
    for (let k = 0; k < 6; k++) expectSame(fly(track, createRng(k + 1)), track, `daily run ${k}`);
  }, 60_000);

  it('Endless and Dive with power-ups: shield hits, slow time, magnets, upgrades, and a shaft that grew', () => {
    const seen = { shields: 0, slows: 0, magnets: 0, grown: 0 };
    for (let seed = 1; seed <= 24; seed++) {
      const dive = seed % 2 === 0;
      const power: PowerLevels = seed % 3 ? noPowers() : { shield: 3, magnet: 2, slow: 1 };
      const build = (segments: number): Track => buildEndless(seed, { segments, dive, powers: true }).track;
      const grower = (): (() => Track) => {
        let n = 42;
        return () => build((n += 20));
      };
      const track = build(42);
      const f = fly(track, createRng(seed), { power, slip: 0.004, grow: grower(), maxTicks: 14_000 });
      if (f.sim.alive) continue; // a run nobody ended leaves no ghost
      seen.shields += f.shields;
      seen.slows += f.slows;
      seen.magnets += f.magnets;
      seen.grown += f.grown;
      expectSame(f, track, `seed ${seed}`, { power, grow: grower() });
    }
    console.warn(`power runs replayed: ${JSON.stringify(seen)}`);
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
  }, 120_000);

  it('climbs with the player: on a level both are at the same height at every tick, whatever they press', () => {
    const track = buildLevel(41);
    const a = fly(track, createRng(1));
    const b = fly(track, createRng(2));
    const n = Math.min(a.ys.length, b.ys.length);
    expect(a.ys.slice(0, n)).toEqual(b.ys.slice(0, n));
  });
});

describe('what is not a ghost of this shaft is not shown', () => {
  const track = buildLevel(7);
  const f = fly(track, createRng(5));
  const print = trackPrint(track);

  it('another shaft, another build of the level, another input: dropped', () => {
    expect(replayGhost(buildLevel(8), trackPrint(buildLevel(8)), f.ghost!)).toBeNull();
    const moved = buildLevel(7);
    moved.blocks = moved.blocks.map((b, i) => (i === 3 ? { ...b, x: b.x + 0.5 } : b));
    expect(trackPrint(moved)).not.toBe(print);
    const faster = buildLevel(7);
    faster.speed = { ...faster.speed, base: faster.speed.base + 1 };
    expect(trackPrint(faster)).not.toBe(print);
    // the print says yes but the flight ends elsewhere: still dropped
    const runs = [...f.ghost!.runs];
    runs[2]! += 1;
    runs[3]! -= 1;
    expect(replayGhost(track, print, { ...f.ghost!, runs })).toBeNull();
    expect(replayGhost(track, print, { ...f.ghost!, finished: !f.ghost!.finished })).toBeNull();
    expect(replayGhost(track, print, f.ghost!)).not.toBeNull();
  });

  it('what is only drawn does not change the print; seeds and levels all differ', () => {
    const t = buildLevel(42);
    expect(trackPrint({ ...t, twists: [], darks: [], sections: [] })).toBe(trackPrint(t));
    const prints = new Set<number>();
    for (let id = 1; id <= LEVEL_COUNT; id++) prints.add(trackPrint(buildLevel(id)));
    for (let s = 1; s <= 50; s++) prints.add(trackPrint(buildEndless(s, { segments: 12, powers: true }).track));
    expect(prints.size).toBe(LEVEL_COUNT + 50);
  });

  it('a run that was continued, never ended or missed a tick leaves no ghost', () => {
    const rec = new GhostRecorder();
    const sim = new RunSim(track);
    rec.push(false);
    sim.step(false);
    expect(rec.take(sim, print)).toBeNull(); // still flying
    while (sim.alive) {
      rec.push(false);
      sim.step(false);
    }
    expect(rec.take(sim, print)).not.toBeNull();
    rec.spoil();
    expect(rec.take(sim, print)).toBeNull();
    rec.reset();
    expect(rec.take(sim, print)).toBeNull(); // no ticks recorded for this run
  });

  it('an endless run past ten minutes is not kept', () => {
    const rec = new GhostRecorder();
    for (let k = 0; k <= GHOST_TICKS; k++) rec.push(k % 50 < 25);
    expect(rec.take({ tick: GHOST_TICKS + 1, alive: false } as RunSim, 1)).toBeNull();
  });
});

describe('which run is the ghost', () => {
  const g = (o: Partial<Ghost>): Ghost => ({ print: 1, ticks: 100, endX: 1, height: 100, finished: false, gems: 0, misses: 0, runs: [100], ...o });
  it('the furthest, then a finished one, then more gems, then fewer near misses; a tie changes nothing', () => {
    expect(betterGhost(g({}), null)).toBe(true);
    expect(betterGhost(g({ height: 101 }), g({}))).toBe(true);
    expect(betterGhost(g({}), g({}))).toBe(false);
    expect(betterGhost(g({ height: 99, gems: 3 }), g({}))).toBe(false);
    const done = g({ finished: true, gems: 1, misses: 4 });
    expect(betterGhost(done, g({ height: 9999 }))).toBe(true);
    expect(betterGhost(g({ height: 9999 }), done)).toBe(false);
    expect(betterGhost(g({ finished: true, gems: 2, misses: 9 }), done)).toBe(true);
    expect(betterGhost(g({ finished: true, gems: 1, misses: 3 }), done)).toBe(true);
    expect(betterGhost(g({ finished: true, gems: 1, misses: 4 }), done)).toBe(false);
  });
});

describe('the text form', () => {
  const track = buildLevel(3);
  const f = fly(track, createRng(9), { slip: 0 });

  it('is short: a level around 300 characters, a frantic tapper still under the cap', () => {
    const text = encodeGhost(f.ghost!);
    expect(text.length).toBeLessThan(600);
    // ten taps a second for the whole of the longest level (50 s)
    const runs = [0, ...Array.from({ length: 1000 }, () => 6)];
    const mad = encodeGhost({ ...f.ghost!, ticks: 6000, runs });
    expect(mad.length).toBeLessThan(GHOST_CHARS.level);
    expect(decodeGhost(mad, GHOST_CHARS.level)!.runs).toEqual(runs);
  });

  it('refuses anything damaged, too long or made up', () => {
    const ok = encodeGhost(f.ghost!);
    expect(decodeGhost(ok)).not.toBeNull();
    for (const bad of [null, 7, {}, '', 'x', ok.slice(0, -1), `${ok}z`, ok.replace('1.', '2.'), `${ok} `, ok.replace(/\.[^.]*$/, '.'), `1.zzzzzzz.1.1.1.0.0.0.1`, '1.1.0.1.1.0.0.0.0', '1.1.5.1.1.0.0.0.500']) expect(decodeGhost(bad), JSON.stringify(bad)).toBeNull();
    expect(decodeGhost(ok, 20)).toBeNull();
  });
});

describe('the ghost store', () => {
  const track = buildLevel(2);
  const code = encodeGhost(fly(track, createRng(3)).ghost!);

  it('keeps ghosts across a reload and repairs a damaged store without losing the good ones', () => {
    const storage = memoryStorage();
    const a = createSaveStore(ghostOptions(storage, 'test'));
    a.update((d) => {
      d.levels[1] = code;
      d.daily = { date: '2026-12-24', code };
      d.endless = { seed: 77, power: { shield: 1, magnet: 0, slow: 3 }, code };
    });
    const raw = JSON.parse(storage.getItem('oyun:test:ghosts')!) as { v: number; data: Record<string, unknown> };
    expect(createSaveStore(ghostOptions(storage, 'test')).data).toEqual(a.data);
    raw.data.levels = [5, code, 'rubbish', null];
    raw.data.daily = { date: 'today', code };
    raw.data.dive = { seed: -1, code };
    (raw.data.endless as { power: unknown }).power = { shield: 99, slow: 'x' };
    storage.setItem('oyun:test:ghosts', JSON.stringify(raw));
    const b = createSaveStore(ghostOptions(storage, 'test'));
    expect(b.status).toBe('loaded');
    expect(b.data.levels).toEqual(['', code, ...Array.from({ length: LEVEL_COUNT - 2 }, () => '')]);
    expect(b.data.daily).toEqual({ date: '', code: '' });
    expect(b.data.dive).toBeNull();
    expect(b.data.endless).toEqual({ seed: 77, power: { shield: 3, magnet: 0, slow: 0 }, code });
  });

  it('an unreadable store is an empty one', () => {
    for (const text of ['not json', '{"v":1,"data":7}', '{"v":1,"data":{}}']) {
      const s = createSaveStore({ ...ghostOptions(memoryStorage({ 'oyun:test:ghosts': text }), 'test'), onError: () => undefined });
      expect(s.data).toEqual(noGhosts(LEVEL_COUNT));
    }
  });

  it('the save itself: an old one gets the switch turned on and keeps everything; off stays off', () => {
    const old = { ...defaults(), gems: 321, endlessBest: 812 } as Partial<ReturnType<typeof defaults>>;
    old.levels![4] = { best: 63, attempts: 9, gemMask: 2, done: false, stars: 0, bestDate: '2026-12-20' };
    delete old.ghost;
    const storage = memoryStorage({ 'oyun:test:save': JSON.stringify({ v: 3, data: old }) });
    const s = createSaveStore(saveOptions(storage, 'test'));
    expect(s.status).toBe('loaded');
    expect(s.data).toEqual({ ...old, ghost: true });
    s.update((d) => void (d.ghost = false));
    expect(createSaveStore(saveOptions(storage, 'test')).data.ghost).toBe(false);
  });
});
