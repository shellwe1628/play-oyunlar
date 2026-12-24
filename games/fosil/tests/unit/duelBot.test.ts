import { describe, expect, it } from 'vitest';
import { play } from './duelPlayer';
import { DUEL, DuelSim } from '../../src/sim/duel';
import { BOTS, duelBot } from '../../src/sim/duelBot';

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const seeds = Array.from({ length: 80 }, (_, i) => i * 7919 + 3);
const end = (level: number, seed: number): number => duelBot(level)(seed, 0)(DUEL.seconds).s;

describe('the computer in a live race', () => {
  it('is the same on the same ground, whatever the order it is asked in', () => {
    for (const seed of seeds.slice(0, 10)) {
      const a = duelBot(2)(seed, 0);
      const b = duelBot(2)(seed, 0);
      const times = [60, 12.3, 45, 0, 30.05];
      expect(times.map((t) => a(t))).toEqual([...times].reverse().map((t) => b(t)).reverse());
    }
  });

  it('starts at nothing, never falls, and is done at 60 s', () => {
    for (let level = 0; level < BOTS.length; level++) {
      const at = duelBot(level)(seeds[level]!, 0);
      expect(at(0)).toEqual({ s: 0, x: 0, e: false });
      let last = at(0);
      for (let t = 0; t < DUEL.seconds; t += 0.1) {
        const now = at(t);
        expect(now.s).toBeGreaterThanOrEqual(last.s);
        expect(now.x).toBeGreaterThanOrEqual(last.x);
        expect(now.e).toBe(false);
        last = now;
      }
      expect(at(DUEL.seconds).e).toBe(true);
      expect(last.s).toBeGreaterThan(0);
    }
  });

  it('gets better level by level, and each level scores about what it says', () => {
    const m = BOTS.map((_, level) => median(seeds.map((s) => end(level, s))));
    process.stdout.write(`bot medians: ${m.join(', ')}\n`);
    for (let i = 1; i < m.length; i++) expect(m[i]!).toBeGreaterThan(m[i - 1]! * 1.2);
    BOTS.forEach((b, i) => expect(Math.abs(m[i]! / b.par - 1)).toBeLessThan(0.08));
  });

  it('easy loses to a casual player, master beats a quick one more often than not', () => {
    const beats = (level: number, rate: number, aim: number): number => seeds.filter((s) => play(s, { rate, aim, player: s }).score > end(level, s)).length / seeds.length;
    expect(beats(0, 5, 0.35)).toBeGreaterThan(0.85);
    expect(beats(3, 8, 0.35)).toBeLessThan(0.4);
    // but it can be beaten
    expect(beats(3, 8, 0.9)).toBeGreaterThan(0.25);
  });

  it('a score is one the ground gives: blocks and points add up', () => {
    const s = duelBot(3)(99, 0)(DUEL.seconds);
    const perfect = play(99, { rate: 12, aim: 1, player: 1 });
    expect(s.x).toBeLessThan(perfect.blocks);
    expect(s.s).toBeGreaterThan(s.x * DUEL.block);
  });
});

describe('a dig on a race`s clock', () => {
  it('runs without a tap once begun, and ends at 60 s however the clock is read', () => {
    const smooth = new DuelSim(5);
    const jumps = new DuelSim(5);
    smooth.runTo(10);
    expect(smooth.left).toBe(DUEL.seconds);
    smooth.begin();
    jumps.begin();
    let ended = 0;
    for (let t = 0; t < 60; t += 0.016) if (smooth.runTo(t).ended) ended++;
    for (const t of [3, 2, 31, 59.99]) if (jumps.runTo(t).ended) ended++;
    expect(ended).toBe(0);
    expect(smooth.left).toBeGreaterThan(0);
    expect(jumps.left).toBeCloseTo(0.01, 6);
    expect(smooth.runTo(60).ended).toBe(true);
    expect(jumps.runTo(75).ended).toBe(true);
    expect([smooth.left, jumps.left]).toEqual([0, 0]);
    expect(jumps.runTo(80).ended).toBe(false);
  });

  it('a phone back from the background has passed the marks it missed', () => {
    const d = new DuelSim(12);
    d.begin();
    d.tap(d.spot!);
    expect(d.streak).toBe(1);
    expect(d.runTo(20).missed).toBe(true);
    expect(d.streak).toBe(0);
  });
});
