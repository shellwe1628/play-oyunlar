/**
 * The computer in a live race: it digs the very same ground (sim/duel.ts) with a person's hands. It
 * sees a mark late, passes some by, strikes beside others and needs a breath between two blocks, so
 * its score is one a player could reach. The whole minute is dug when the race is set up; during the
 * race it is only read.
 */
import type { RaceBot } from '@oyun/core/racer';
import { createRng } from '@oyun/core/pure';
import { DUEL, DuelSim } from './duel';

interface Hands {
  /** s between two taps, give or take a quarter */
  gap: number;
  /** s from a mark coming up to the strike at it */
  notice: number;
  /** chance to go for a mark at all, and that the strike lands on it */
  goes: number;
  lands: number;
  /** s lost at every new block */
  breath: number;
  /** usual score (median over many grounds): what the level says about itself */
  par: number;
}

export const BOTS: readonly Hands[] = [
  { gap: 0.34, notice: 0.95, goes: 0.3, lands: 0.6, breath: 0.35, par: 400 },
  { gap: 0.24, notice: 0.7, goes: 0.55, lands: 0.75, breath: 0.24, par: 600 },
  { gap: 0.18, notice: 0.5, goes: 0.8, lands: 0.85, breath: 0.16, par: 870 },
  { gap: 0.135, notice: 0.36, goes: 0.95, lands: 0.93, breath: 0.1, par: 1200 },
];

/** Beside the block's marks wherever they are: a plain strike. */
const PLAIN = { x: 0, y: 0 };

/** Every moment the score changed: s into the dig, score, blocks. */
function dig(seed: number, h: Hands, level: number): [number, number, number][] {
  const d = new DuelSim(seed);
  const rng = createRng(d.seed).fork(`bot:${level}`);
  const about = (s: number): number => s * rng.range(0.75, 1.25);
  const log: [number, number, number][] = [[0, 0, 0]];
  d.begin();
  let mark: DuelSim['spot'] = null;
  /** when it strikes at the mark; Infinity: it lets it pass */
  let at = Infinity;
  for (let t = about(h.notice); t < DUEL.seconds; t += about(h.gap)) {
    d.runTo(t);
    if (d.spot !== mark) {
      mark = d.spot;
      at = mark && rng.chance(h.goes) ? t + about(h.notice) : Infinity;
    }
    const aims = mark !== null && t >= at;
    const lands = aims && rng.chance(h.lands);
    // a strike that went beside it: look again
    if (aims && !lands) at = t + about(h.notice);
    if (d.tap(lands ? mark! : PLAIN).broke) {
      log.push([t, d.score, d.blocks]);
      t += about(h.breath);
    }
  }
  return log;
}

export function duelBot(level: number): RaceBot {
  const i = Math.max(0, Math.min(BOTS.length - 1, Math.floor(level)));
  return (seed) => {
    const log = dig(seed, BOTS[i]!, i);
    return (t) => {
      let k = log.length - 1;
      while (k > 0 && log[k]![0] > t) k--;
      return { s: log[k]![1], x: log[k]![2], e: t >= DUEL.seconds };
    };
  };
}
