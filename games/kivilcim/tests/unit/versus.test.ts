import { challengeSeed } from '@oyun/core/pure';
import { RACES } from '@oyun/core/race';
import { describe, expect, it } from 'vitest';
import { climbBot } from '../../src/sim/bot';
import { SHAFT_W, TICK_HZ } from '../../src/sim/constants';
import { kinematics } from '../../src/sim/solver';
import { heightM, screenX, shaftX, versusTrack } from '../../src/sim/versus';

const RULES = RACES.kivilcim;

/** A whole round of the computer, asked ten times a second as core does. */
function round(level: number, seed: number, n = 0): { s: number; x: number; e: boolean }[] {
  const at = climbBot(level)(seed, n);
  const out = [];
  for (let i = 0; i <= RULES.seconds * 10; i++) {
    const a = at(i / 10);
    out.push(a);
    if (a.e) break;
  }
  return out;
}
const median = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

describe('the shaft of a round', () => {
  it('is the same for both phones, whatever 32-bit seed the server draws, and longer than any round', () => {
    for (const seed of [0, 1, 77_777, 0x7fff_ffff, 0xffff_ffff]) {
      const a = versusTrack(seed).track;
      versusTrack(seed + 1);
      expect(versusTrack(seed).track).toEqual(a);
      // (the scene keeps the seed it was given in the builder's own range)
      expect(versusTrack(challengeSeed(seed)).track).toEqual(a);
      expect(a.powers!.length).toBeGreaterThan(3);
      expect(a.gems).toHaveLength(0);
      const k = kinematics(a, RULES.seconds * TICK_HZ);
      expect(k.n).toBe(RULES.seconds * TICK_HZ);
      // and nobody climbs faster than the referee believes
      expect(Math.max(...k.v) / 10).toBeLessThan(RULES.rate);
    }
  });

  it('a place in it survives the way over the line', () => {
    expect(screenX(-5)).toBe(0);
    expect(screenX(SHAFT_W + 5)).toBe(9999);
    for (const x of [0, 13, 360.4, 700]) expect(shaftX(screenX(x))).toBeCloseTo(x, 0);
    expect([heightM(-3), heightM(9.9), heightM(1234)]).toEqual([0, 0, 123]);
  });
});

describe('the computer rival', () => {
  it('flies the same climb again for the same seed, round and level', () => {
    expect(round(1, 42)).toEqual(round(1, 42));
    expect(round(1, 42, 1)).not.toEqual(round(1, 42));
  });

  it('only climbs, stays in the shaft, and ends', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const flight = round(seed % 4, seed * 991);
      const { track } = versusTrack(seed * 991);
      flight.forEach((a, i) => {
        expect(Number.isInteger(a.s)).toBe(true);
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x).toBeLessThanOrEqual(9999);
        if (i) expect(a.s).toBeGreaterThanOrEqual(flight[i - 1]!.s);
      });
      expect(flight.at(-1)!.e || flight.length === RULES.seconds * 10 + 1).toBe(true);
      expect(flight.at(-1)!.s * 10).toBeLessThan(track.length);
    }
  });

  it('gets better level by level, and even the best one falls in most rounds', () => {
    const heights = [0, 1, 2, 3].map((level) => Array.from({ length: 24 }, (_, i) => round(level, 7919 * i + 5).at(-1)!));
    const mid = heights.map((h) => median(h.map((a) => a.s)));
    console.warn(`computer rival, middle heights: ${mid.join(' · ')} m`);
    expect(mid[0]).toBeGreaterThan(60);
    expect(mid[0]).toBeLessThan(180);
    for (let l = 1; l < 4; l++) expect(mid[l]).toBeGreaterThan(mid[l - 1]! * 1.2);
    expect(mid[3]).toBeLessThan(2500);
    expect(heights[3]!.filter((a) => a.e).length).toBeGreaterThanOrEqual(20);
  }, 60_000);
});
