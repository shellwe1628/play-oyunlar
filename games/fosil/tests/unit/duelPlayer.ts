import { createRng } from '@oyun/core/pure';
import { DuelSim } from '../../src/sim/duel';

export const DEFAULT_SAVE_SEED = 7;

/** A simple player of the challenge dig: `rate` taps a second, goes for a weak spot with chance `aim`. */
export function play(seed: number, p: { rate: number; aim: number; player: number }): DuelSim {
  const d = new DuelSim(seed);
  const rng = createRng(p.player + 1000);
  let goes = rng.next() < p.aim;
  // going for a spot takes a moment: eye and finger need about a third of a second
  let react = 0.35;
  d.tap({ x: 0, y: 0 });
  while (!d.over) {
    const dt = 1 / p.rate;
    react -= dt;
    if (d.tick(dt).appeared) {
      goes = rng.next() < p.aim;
      react = 0.35;
    }
    d.tap(d.spot && goes && react <= 0 ? d.spot : { x: 0, y: 0 });
  }
  return d;
}
