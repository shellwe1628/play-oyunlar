import { describe, expect, it } from 'vitest';
import { LAYERS } from '../../src/sim/data';
import { median, runPolicy } from './policy';

/**
 * The skill tree is a bonus, not a new curve: a player who spends every core the moment it is
 * earned must still meet the same windows as pacing.test.ts asks of one who never opens the tree.
 */
const h = (s: number | null | undefined): number => (s === null || s === undefined ? Infinity : s / 3600);

describe.each(['fast', 'casual'] as const)('pacing with the skill tree: %s player', (profile) => {
  const short = Array.from({ length: 20 }, (_, i) => runPolicy(i + 1, 25, profile, { skills: true }));
  const long = [1, 2].map((s) => runPolicy(s, profile === 'fast' ? 420 : 840, profile, { every: 60, skills: true }));

  it('the first twenty minutes stay lively and layers do not open early by much', () => {
    for (const r of short) expect(r.maxGap, `seed ${r.seed}`).toBeLessThanOrEqual(60);
    expect(median(short.map((r) => r.unlockAt[2] ?? Infinity)) / 60).toBeGreaterThanOrEqual(3);
  });

  it('the first expedition still takes hours (fast 4-6.5 h, casual 10-13.5 h)', () => {
    for (const r of long) {
      console.warn(`${profile} with tree, seed ${r.seed}: expedition at ${h(r.expeditionsAt[0]).toFixed(2)} h`);
      expect(h(r.expeditionsAt[0])).toBeGreaterThanOrEqual(profile === 'fast' ? 4 : 10);
      expect(h(r.expeditionsAt[0])).toBeLessThanOrEqual(profile === 'fast' ? 6.5 : 13.5);
      expect(r.unlockAt[LAYERS.length - 1]).not.toBeNull();
    }
  });
});
