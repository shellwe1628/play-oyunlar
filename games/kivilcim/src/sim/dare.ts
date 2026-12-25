/**
 * Dares between friends (pure): which numbers this game puts into a challenge code
 * (@oyun/core challenge.ts) and what a run says about one. Modes, never to be reused:
 *   0  Endless   score = height in metres
 *   1  Dive      score = height in metres
 * The seed is the shaft's: both players get the same walls, bars, gems and power-ups. Nothing here
 * pays anything: a code can be typed up by hand, so the number in it is only a line to pass.
 */
import { CHALLENGE_MAX, type Challenge } from '@oyun/core/pure';

export type DareMode = 'endless' | 'dive';
const MODES: readonly DareMode[] = ['endless', 'dive'];

/** px of climb per metre shown. */
export const PX_PER_M = 10;

export interface Dare {
  mode: DareMode;
  seed: number;
  /** Height to beat (m). */
  height: number;
}

/** A challenge as this game plays it; null for another game's, or a mode this build does not know. */
export function dareFrom(c: Challenge): Dare | null {
  const mode = MODES[c.mode];
  if (c.game !== 'kivilcim' || !mode) return null;
  return { mode, seed: c.seed, height: c.score };
}

export function challengeOf(d: Dare): Challenge {
  return { game: 'kivilcim', mode: MODES.indexOf(d.mode), seed: d.seed, score: Math.min(CHALLENGE_MAX, d.height) };
}

export const isDareMode = (mode: string): mode is DareMode => (MODES as readonly string[]).includes(mode);

export interface DareResult {
  state: 'won' | 'tie' | 'lost';
  /** Metres above or below the friend's height. */
  by: number;
}

export function dareResult(d: Dare, height: number): DareResult {
  const by = height - d.height;
  return { state: by > 0 ? 'won' : by < 0 ? 'lost' : 'tie', by: Math.abs(by) };
}

/** The line to cross to have passed a height of m metres (px): the first height that shows more. */
export const lineOver = (m: number): number => (m + 1) * PX_PER_M;
