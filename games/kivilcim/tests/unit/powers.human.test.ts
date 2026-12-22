import { createRng } from '@oyun/core/pure';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildEndless } from '../../src/sim/endless';
import { humanAttempt, NOISE_S, reference } from '../../src/sim/human';
import { noPowers, POWER_MAX, type PowerLevels } from '../../src/sim/powers';
import { K_REF, prepare, solve } from '../../src/sim/solver';

/**
 * What power-ups do to Endless, by the human model: the same people on the same shafts, without
 * powers, with them, and with every upgrade. The model flies the plain comfort line, so it takes
 * a pickup only when it happens to pass one: a player who aims for them does a little better.
 */
const SEEDS = 24;
const ATTEMPTS = 12;
const full: PowerLevels = { shield: POWER_MAX, magnet: POWER_MAX, slow: POWER_MAX };
/** Steady (the model the levels are tuned with) and clumsier hands. */
const NOISES = [NOISE_S, 0.06];

interface Sum {
  height: number;
  powers: number;
  gems: number;
}
const results = new Map<string, Sum>();

beforeAll(() => {
  const rows = new Map<string, Sum[]>();
  for (let seed = 1; seed <= SEEDS; seed++) {
    const { track } = buildEndless(seed, { segments: 100, twists: false, powers: true });
    const plan = solve(prepare(track, { toTick: 120 * 180 }), { minClear: 0, minHoldTicks: K_REF, comfort: { cap: 120, switchCost: 20 } })!;
    const ref = reference(track, plan.held);
    for (const noiseS of NOISES) {
      for (const [name, power] of [['none', undefined], ['new', noPowers()], ['full', full]] as const) {
        const key = `${noiseS} ${name}`;
        const list = rows.get(key) ?? rows.set(key, []).get(key)!;
        for (let a = 0; a < ATTEMPTS; a++) {
          const r = humanAttempt(track, ref, { rng: createRng(seed * 1000 + a), noiseS, ...(power ? { power } : {}) });
          list.push({ height: (r.progress * track.length) / 10, powers: r.powers, gems: r.gems });
        }
      }
    }
  }
  const mean = (l: Sum[], k: keyof Sum): number => l.reduce((s, r) => s + r[k], 0) / l.length;
  for (const [key, l] of rows) {
    const h = l.map((r) => r.height).sort((a, b) => a - b);
    results.set(key, { height: h[h.length >> 1]!, powers: mean(l, 'powers'), gems: mean(l, 'gems') });
  }
  console.warn('endless by the human model (timing noise, powers)\n' + [...results].map(([k, r]) => `${k.padEnd(10)} median ${r.height.toFixed(0)} m  powers ${r.powers.toFixed(1)}  gems ${r.gems.toFixed(1)}`).join('\n'));
}, 180_000);

describe('power-ups and the endless score', () => {
  const grow = (noise: number, name: string): number => results.get(`${noise} ${name}`)!.height / results.get(`${noise} none`)!.height;

  it('the median run grows by a moderate amount: endless stays hard', () => {
    for (const n of NOISES) {
      expect(grow(n, 'new'), `noise ${n}`).toBeGreaterThan(1.1);
      expect(grow(n, 'new'), `noise ${n}`).toBeLessThan(1.35);
      expect(grow(n, 'full'), `noise ${n}, upgraded`).toBeLessThan(1.45);
    }
  });

  it('upgrades are worth something, but no more than the powers themselves', () => {
    for (const n of NOISES) {
      expect(grow(n, 'full'), `noise ${n}`).toBeGreaterThan(grow(n, 'new'));
      expect(grow(n, 'full') - grow(n, 'new')).toBeLessThan(grow(n, 'new') - 1);
    }
  });

  it('a run meets a few powers, not a stream of them', () => {
    for (const n of NOISES) {
      const r = results.get(`${n} new`)!;
      const perKm = r.powers / (r.height / 1000);
      expect(perKm).toBeGreaterThan(0.4);
      expect(perKm).toBeLessThan(1.4);
    }
  });
});
