/**
 * The referee of a live race (pure): two players on the same seed at the same moment, round after
 * round. It knows only scores and times: what is dug or flown is the game's own business. The server
 * (apps/online/src/race.ts) runs it for two phones, a phone runs it for a race against the computer.
 *
 * A score is what the phone says it is, held to what is possible: it never falls, it never passes
 * `max`, and it cannot grow faster than `rate` allows. That is enough for a friendly race, and all
 * it is used for: a race pays nothing and stands on no board.
 */
import type { NetGame, Seat } from './protocol';

export interface RaceRules {
  /** raise it when an old app and a new one no longer race on the same ground */
  version: number;
  /** rounds to win, and rounds played at most (ties) */
  need: number;
  rounds: number;
  /** s a round may last; it ends earlier once both are done */
  seconds: number;
  /** the round is won the moment one is done and the other has passed that score */
  outlast: boolean;
  /** highest score of a round, and how much a second can bring at most */
  max: number;
  rate: number;
  /** ms from a round's end to the start of the next one, countdown included; and before the first */
  rest: number;
  intro: number;
}

export type RaceGame = Exclude<NetGame, 'okcu'>;
export const RACES: Readonly<Record<RaceGame, RaceRules>> = {
  // one dig of 60 s (games/fosil/src/sim/duel.ts); one lucky fossil can be worth thousands
  fosil: { version: 1, need: 1, rounds: 1, seconds: 60, outlast: false, max: 0xfffff, rate: Infinity, rest: 0, intro: 6500 },
  // best of three climbs in the endless shaft; score = metres
  kivilcim: { version: 1, need: 2, rounds: 5, seconds: 150, outlast: true, max: 60_000, rate: 160, rest: 6500, intro: 6500 },
};
/** s the clock is generous: a slow line, a phone whose clock started late */
export const RACE_SLACK = 3;

export interface RaceState {
  round: number;
  seed: number;
  score: [number, number];
  done: [boolean, boolean];
  wins: [number, number];
  /** the round before this one (or the last, when the race is over); winner -1: nobody */
  last: { score: [number, number]; winner: Seat | -1 } | null;
  /** the race's winner; -1: it runs, 2: a draw */
  winner: Seat | -1 | 2;
  /** who gave up or stayed away */
  left: Seat | null;
}
/** (times are the referee's own: ms of whatever clock it is given) */
export interface RaceSave extends RaceState {
  startAt: number;
  stopAt: number;
}

export class RaceRef {
  constructor(readonly rules: RaceRules, readonly s: RaceSave) {}

  static fresh(rules: RaceRules, seed: number, now: number): RaceSave {
    const startAt = now + rules.intro;
    return { round: 0, seed: seed >>> 0, score: [0, 0], done: [false, false], wins: [0, 0], last: null, winner: -1, left: null, startAt, stopAt: startAt + (rules.seconds + RACE_SLACK) * 1000 };
  }

  /** What the phones get: everything but the times. */
  get view(): RaceState {
    const { round, seed, score, done, wins, last, winner, left } = this.s;
    return { round, seed, score: [...score], done: [...done], wins: [...wins], last, winner, left };
  }

  /** A score comes in: false when it does not count. */
  at(seat: Seat, round: number, score: number, end: boolean, now: number): boolean {
    const { s, rules } = this;
    if (s.winner !== -1 || round !== s.round || s.done[seat] || now < s.startAt - 1000 * RACE_SLACK) return false;
    const most = Math.min(rules.max, rules.rate === Infinity ? rules.max : Math.max(0, (now - s.startAt) / 1000 + RACE_SLACK) * rules.rate);
    if (!Number.isInteger(score) || score < s.score[seat] || score > most) return false;
    s.score[seat] = score;
    if (end) s.done[seat] = true;
    return true;
  }

  /** Ends the round when it is decided: true when it did. `seed` is asked for the next one. */
  settle(now: number, seed: () => number): boolean {
    const { s, rules } = this;
    if (s.winner !== -1) return false;
    const [a, b] = s.score;
    const [da, db] = s.done;
    const passed = rules.outlast && ((da && !db && b > a) || (db && !da && a > b));
    if (!passed && !(da && db) && now < s.stopAt) return false;
    const winner = a > b ? 0 : b > a ? 1 : -1;
    s.last = { score: [a, b], winner };
    if (winner >= 0) s.wins[winner as Seat] += 1;
    const [wa, wb] = s.wins;
    if (Math.max(wa, wb) >= rules.need || s.round + 1 >= rules.rounds) {
      s.winner = wa > wb ? 0 : wb > wa ? 1 : 2;
      return true;
    }
    s.round += 1;
    s.seed = seed() >>> 0;
    s.score = [0, 0];
    s.done = [false, false];
    s.startAt = now + rules.rest;
    s.stopAt = s.startAt + (rules.seconds + RACE_SLACK) * 1000;
    return true;
  }

  forfeit(seat: Seat): void {
    if (this.s.winner !== -1) return;
    this.s.left = seat;
    this.s.winner = seat === 0 ? 1 : 0;
  }
}
