import { CHALLENGE_MAX, challengeFromUrl, challengeSeed, challengeUrl, decodeChallenge, encodeChallenge } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { challengeOf, dareFrom, dareResult, lineOver } from '../../src/sim/dare';
import { buildEndless } from '../../src/sim/endless';
import { trackPrint } from '../../src/sim/ghost';

describe('a dare', () => {
  it('Endless is mode 0 and Dive mode 1, for good', () => {
    expect(challengeOf({ mode: 'endless', seed: 5, height: 657 })).toEqual({ game: 'kivilcim', mode: 0, seed: 5, score: 657 });
    expect(challengeOf({ mode: 'dive', seed: 5, height: 657 })).toEqual({ game: 'kivilcim', mode: 1, seed: 5, score: 657 });
  });

  it('comes out of its link as it went in: the same mode, height and shaft', () => {
    for (const seed of [0, 1, 123_456, CHALLENGE_MAX, challengeSeed(2 ** 31 - 2)]) {
      for (const mode of ['endless', 'dive'] as const) {
        const d = { mode, seed, height: 1204 };
        const back = dareFrom(challengeFromUrl(challengeUrl(challengeOf(d)))!)!;
        expect(back).toEqual(d);
        const build = (s: number): number => trackPrint(buildEndless(s, { segments: 30, dive: mode === 'dive', powers: true }).track);
        expect(build(back.seed)).toBe(build(seed));
      }
    }
  });

  it('is nothing for another game or a mode this build does not know', () => {
    expect(dareFrom({ game: 'okcu', mode: 0, seed: 1, score: 5 })).toBeNull();
    expect(dareFrom({ game: 'kivilcim', mode: 2, seed: 1, score: 5 })).toBeNull();
  });

  it('a height above what a code holds is sent as the highest it holds', () => {
    expect(decodeChallenge(encodeChallenge(challengeOf({ mode: 'endless', seed: 1, height: 9e9 })))!.score).toBe(CHALLENGE_MAX);
  });

  it('is won by a metre, tied by none, and says how much was missing', () => {
    const d = { mode: 'endless', seed: 1, height: 657 } as const;
    expect(dareResult(d, 700)).toEqual({ state: 'won', by: 43 });
    expect(dareResult(d, 657)).toEqual({ state: 'tie', by: 0 });
    expect(dareResult(d, 600)).toEqual({ state: 'lost', by: 57 });
    // the line hangs where the height shown becomes more than the friend's
    expect(Math.floor((lineOver(657) - 0.01) / 10)).toBe(657);
    expect(Math.floor(lineOver(657) / 10)).toBe(658);
  });
});
