/**
 * Challenges the app was opened with (@oyun/core challenge.ts). Listening starts once, with the
 * game; the last one waits here until the title shows it, whatever screen is up meanwhile.
 */
import { watchChallenges } from '@oyun/core/pure';
import { dareFrom, type Dare } from './sim/dare';

let waiting: Dare | null = null;
/** The player has been told that one waits (away from the title). */
let told = false;

export function listenForDares(): void {
  watchChallenges('kivilcim', (c) => {
    const d = dareFrom(c);
    if (!d) return;
    waiting = d;
    told = false;
  });
}

export const dareWaiting = (): boolean => waiting !== null;

/** True once for each challenge that came in: say that it waits on the title. */
export function dareToTell(): boolean {
  if (!waiting || told) return false;
  told = true;
  return true;
}

/** The waiting challenge, for the title: it is shown once. */
export function takeDare(): Dare | null {
  const d = waiting;
  waiting = null;
  return d;
}
