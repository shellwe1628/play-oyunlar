import { CHALLENGE_MAX, decodeChallenge, encodeChallenge } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SAVE_SEED, play } from './duelPlayer';
import { DigSim } from '../../src/sim/dig';
import { LAYERS } from '../../src/sim/data';
import { layerFossils, rollProbabilities } from '../../src/sim/loot';
import { DUEL, DUEL_MODE, DuelSim, fossilPoints, TOP_POINTS } from '../../src/sim/duel';

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe('the challenge dig', () => {
  it('same seed, same play: same blocks, finds and score', () => {
    for (const seed of [0, 1, 77, CHALLENGE_MAX]) {
      const a = play(seed, { rate: 7, aim: 0.6, player: 5 });
      const b = play(seed, { rate: 7, aim: 0.6, player: 5 });
      expect(b.score).toBe(a.score);
      expect(b.finds.map((f) => f.fossil.id)).toEqual(a.finds.map((f) => f.fossil.id));
    }
  });

  it('the ground does not depend on how you play: hardness, gold, spots and draws are the seed`s', () => {
    // two players who break at the same luck get the same fossils from the same blocks
    const slow = play(4242, { rate: 4, aim: 0, player: 1 });
    const fast = play(4242, { rate: 9, aim: 0, player: 2 });
    expect(fast.blocks).toBeGreaterThan(slow.blocks);
    expect(fast.finds.slice(0, slow.finds.length).map((f) => f.fossil.id)).toEqual(slow.finds.map((f) => f.fossil.id));
    // and different seeds are different ground
    expect(new Set(Array.from({ length: 200 }, (_, s) => new DuelSim(s).layer)).size).toBe(LAYERS.length);
  });

  it('nothing of the save goes in and nothing but the best comes out', () => {
    const sim = new DigSim(DEFAULT_SAVE_SEED);
    const before = sim.toSave();
    const d = play(9, { rate: 8, aim: 0.8, player: 3 });
    expect(sim.noteDuel(d.score)).toBe(true);
    expect(sim.noteDuel(d.score)).toBe(false);
    expect(sim.noteDuel(d.score - 1)).toBe(false);
    expect({ ...sim.toSave(), duel: null, lastSeen: 0 }).toEqual({ ...before, duel: null, lastSeen: 0 });
    expect(sim.duel).toEqual({ best: d.score, plays: 3 });
  });

  it('speed counts, aim counts, and the numbers stay small and readable', () => {
    const seeds = Array.from({ length: 60 }, (_, i) => i * 977 + 5);
    const of = (rate: number, aim: number): number => median(seeds.map((s) => play(s, { rate, aim, player: s }).score));
    const casual = of(5, 0.35);
    const quick = of(8, 0.35);
    const sharp = of(5, 0.9);
    const both = of(8, 0.9);
    process.stdout.write(`duel medians: casual ${casual}, quick ${quick}, sharp ${sharp}, both ${both}; best find ${TOP_POINTS}\n`);
    expect(quick).toBeGreaterThan(casual * 1.15);
    expect(sharp).toBeGreaterThan(casual * 1.3);
    expect(both).toBeGreaterThan(Math.max(quick, sharp) * 1.1);
    expect(casual).toBeGreaterThan(300);
    expect(both).toBeLessThan(10_000);
  });

  it('the score always fits the code', () => {
    const d = play(3, { rate: 60, aim: 1, player: 1 });
    expect(d.score).toBeLessThanOrEqual(CHALLENGE_MAX);
    const code = encodeChallenge({ game: 'fosil', mode: DUEL_MODE, seed: d.seed, score: d.score });
    expect(decodeChallenge(code)).toEqual({ game: 'fosil', mode: DUEL_MODE, seed: d.seed, score: d.score });
  });

  it('the clock waits for the first tap and stops everything at 60 seconds', () => {
    const d = new DuelSim(1);
    d.tick(30);
    expect(d.left).toBe(DUEL.seconds);
    d.tap({ x: 0, y: 0 });
    let ended = 0;
    for (let i = 0; i < 700; i++) if (d.tick(0.1).ended) ended++;
    expect(ended).toBe(1);
    expect(d.over).toBe(true);
    const score = d.score;
    for (let i = 0; i < 50; i++) expect(d.tap({ x: 0.5, y: 0.5 }).over).toBe(true);
    expect(d.score).toBe(score);
  });

  it('a missed weak spot starts the streak over; a rarer fossil is worth more', () => {
    const d = new DuelSim(12);
    d.tap(d.spot!);
    expect(d.streak).toBe(1);
    expect(d.luck).toBeCloseTo(1 + DUEL.luck);
    d.tick(DUEL.gap + 0.01);
    expect(d.spot).not.toBeNull();
    expect(d.tick(DUEL.life + 0.01).missed).toBe(true);
    expect(d.streak).toBe(0);
    expect(fossilPoints({ odds: 100 } as never)).toBe(30);
    expect(fossilPoints({ odds: 10_000 } as never)).toBe(300);
  });

  it('draws are fair: at luck 1 the printed odds hold over many seeds', () => {
    // every tier's share against the exact table (each seed is one layer, so per block and seed)
    const got = [0, 0, 0];
    const want = [0, 0, 0];
    let n = 0;
    for (let s = 0; s < 600; s++) {
      const d = play(s, { rate: 8, aim: 0, player: 1 });
      const p = rollProbabilities(d.layer, 1);
      const table = layerFossils(d.layer);
      for (const f of d.finds) {
        n++;
        const i = (t: number): number => Math.min(2, t);
        got[i(f.fossil.tier)]! += 1;
        table.forEach((x, k) => (want[i(x.tier)]! += p[k]!));
      }
    }
    expect(n).toBeGreaterThan(15_000);
    const chi = got.reduce((sum, g, i) => sum + (g - want[i]!) ** 2 / want[i]!, 0);
    expect(chi).toBeLessThan(13.8); // two degrees of freedom, 1 in 1,000
  });
});
