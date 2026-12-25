import { describe, expect, it } from 'vitest';
import { LAYERS } from '../../src/sim/data';
import { BONE_TOTAL } from '../../src/sim/skeletons';
import { median, runPolicy, type PacingMetrics } from './policy';

/**
 * The skeletons are a side quest, not a new curve: somebody who builds them, whether in passing or
 * by going back for every bone, must still meet the same windows as pacing.test.ts asks of one who
 * never enters the hall (the numbers here are copied from there, on purpose).
 */
const h = (s: number | null | undefined): number => (s === null || s === undefined ? Infinity : s / 3600);
const giants = (r: PacingMetrics): string => Object.entries(r.giantsAt).map(([k, v]) => `${k} ${h(v).toFixed(1)}`).join(', ');

describe.each([
  { profile: 'fast', bones: 'place', skills: false },
  { profile: 'fast', bones: 'hunt', skills: true },
  { profile: 'casual', bones: 'place', skills: false },
  { profile: 'casual', bones: 'hunt', skills: false },
  { profile: 'casual', bones: 'place', skills: true },
  { profile: 'casual', bones: 'hunt', skills: true },
] as const)('pacing with skeletons: $profile player, $bones, skill tree $skills', ({ profile, bones, skills }) => {
  const fast = profile === 'fast';
  const short = Array.from({ length: 12 }, (_, i) => runPolicy(i + 1, 40, profile, { bones, skills }));
  const long = [1, 2].map((s) => runPolicy(s, fast ? 600 : 900, profile, { every: 60, bones, skills }));

  it('the first bone comes within minutes, the first skeleton within the first hour', () => {
    const first = short.map((r) => (r.bonesAt[0] ?? Infinity) / 60);
    const n40 = short.map((r) => r.bonesAt.length);
    console.warn(`${profile} ${bones} skills ${skills}: first bone median ${median(first).toFixed(1)} min (last ${Math.max(...first).toFixed(1)}), ${median(n40)} bones in 40 min`);
    expect(median(first)).toBeLessThanOrEqual(5);
    expect(Math.max(...first)).toBeLessThanOrEqual(12);
    if (bones === 'hunt') expect(median(short.map((r) => r.giantsAt.mammoth ?? Infinity)) / 60).toBeLessThanOrEqual(60);
  });

  it('the first minutes stay lively', () => {
    for (const r of short) expect(r.maxGap, `seed ${r.seed}`).toBeLessThanOrEqual(60);
    for (const r of short) expect((r.unlockAt[2] ?? Infinity) / 60, `seed ${r.seed}`).toBeLessThanOrEqual(fast ? 12 : 15);
  });

  it('the first expedition still takes hours (fast 4-6.5 h, casual 10-13.5 h)', () => {
    for (const r of long) {
      console.warn(`${profile} ${bones} skills ${skills}, seed ${r.seed}: expedition at ${h(r.expeditionsAt[0]).toFixed(2)} h; ${r.bonesAt.length}/${BONE_TOTAL} bones; ${giants(r)}`);
      expect(h(r.expeditionsAt[0])).toBeGreaterThanOrEqual(fast ? 4 : 10);
      expect(h(r.expeditionsAt[0])).toBeLessThanOrEqual(fast ? 6.5 : 13.5);
      expect(r.unlockAt[LAYERS.length - 1]).not.toBeNull();
    }
  });
});
