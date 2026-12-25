import { describe, expect, it } from 'vitest';
import { climbBot } from '../../src/sim/bot';
import { START_X } from '../../src/sim/constants';
import { LiveFoe } from '../../src/sim/foe';
import { sdf } from '../../src/sim/track';
import { screenX, shaftX, versusTrack } from '../../src/sim/versus';

const SEED = 4711;
const track = versusTrack(SEED).track;

/** A rival's climb as it comes over the line: every `gap` seconds, shown at 60 frames. */
function fly(gap: number, seconds: number, late: (i: number) => number = () => 0): { foe: LiveFoe; steps: number[]; ys: number[] } {
  const bot = climbBot(3)(SEED, 0);
  const foe = new LiveFoe(track, 0, 0.28, 0.1);
  const steps: number[] = [];
  const ys: number[] = [];
  let sent = 0;
  for (let i = 1; i <= seconds * 60; i++) {
    const now = i / 60;
    if (now >= sent * gap + late(sent)) {
      foe.add(bot(sent * gap), now);
      sent++;
    }
    const was = foe.shown;
    foe.update(now, 1 / 60);
    steps.push(foe.shown - was);
    ys.push(foe.shown);
  }
  return { foe, steps, ys };
}

describe('a live rival', () => {
  it('climbs smoothly between five samples a second, never back and never in jumps', () => {
    const { foe, steps } = fly(0.2, 6);
    expect(foe.shown).toBeGreaterThan(1500);
    for (const s of steps) expect(s).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(18);
  });

  it('catches up without a jump when samples come late', () => {
    const { steps } = fly(0.2, 6, (i) => (i % 5 === 4 ? 0.3 : 0));
    for (const s of steps) expect(s).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(28);
  });

  it('is drawn inside the shaft: between two samples it takes the turn with more air', () => {
    const { foe, ys } = fly(0.1, 6);
    const bad = ys.filter((y) => sdf(track, foe.xAt(y), y, 0) < 0).length;
    expect(bad / ys.length).toBeLessThan(0.02);
  });

  it('waits at the foot of the shaft, and stays where it crashed', () => {
    const foe = new LiveFoe(track, 10, 0.14, 0);
    foe.update(9, 0.016);
    expect([foe.shown, foe.xAt(0), foe.metres]).toEqual([0, START_X, 0]);
    foe.add({ s: 12, x: screenX(400), e: false }, 10.3);
    foe.add({ s: 20, x: screenX(420), e: true }, 10.5);
    foe.add({ s: 90, x: 0, e: false }, 10.7);
    for (let i = 0; i < 120; i++) foe.update(10.5 + i / 60, 1 / 60);
    expect([foe.metres, foe.shown, foe.over]).toEqual([20, 200, true]);
    expect(foe.xAt(200)).toBeCloseTo(shaftX(screenX(420)), 5);
    expect(foe.height(99, 500)).toBe(200);
  });

  it('comes back into a race by its height alone', () => {
    const foe = new LiveFoe(track, 0, 0.14, 0);
    foe.add({ s: 10, x: screenX(400), e: false }, 0.3);
    foe.add({ s: 300, x: -1, e: false }, 8);
    foe.update(8.5, 0.016);
    expect(foe.shown).toBe(3000);
    expect(foe.xAt(3000)).toBeCloseTo(400, 0);
  });

  it('guesses its height now from the speed of the climb, for a second at most', () => {
    const foe = new LiveFoe(track, 0, 0.28, 0.1);
    for (let i = 1; i <= 5; i++) foe.add({ s: i * 10, x: 5000, e: false }, i * 0.2);
    expect(foe.height(1, 500)).toBeCloseTo(550, 0);
    expect(foe.height(30, 500)).toBeCloseTo(1000, 0);
  });
});
