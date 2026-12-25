/**
 * A live race as one phone sees it, over the line or against the computer: the same `Race` either
 * way. The game draws its round from `hooks.round` on, says where it is with `report`, and hears
 * where the other one is. Times are seconds of the race's own clock (`now()`): over the line that
 * clock never stops, against the computer it stands still while the game is paused.
 */
import { newKey, openLine, type Line, type Place } from './line';
import type { Card, ErrCode, RaceView, Seat, ToPhone } from './protocol';
import { RaceRef, type RaceRules, type RaceState } from './race';

export interface Sample {
  /** score, and where on the screen (0 … 9999, whatever the game makes of it) */
  s: number;
  x: number;
  /** this player's round is over */
  e: boolean;
}
export interface RaceHooks {
  /** a round begins at `start` (race clock, s); in the past when this phone comes back into it */
  round(r: { n: number; seed: number; start: number }): void;
  foe(at: Sample): void;
  /** a round is decided (winner -1: nobody); the next `round`, or `over`, follows at once */
  scored(last: { score: [number, number]; winner: Seat | -1 }, wins: readonly [number, number]): void;
  /** the race is decided (2: a draw); `left`: who gave up or stayed away */
  over(winner: Seat | 2, left: Seat | null): void;
  /** something the screen shows changed: a line, the rematch, the other player */
  change(): void;
  emote(seat: Seat, e: number): void;
  /** it is over for good, or it never came to be */
  failed(code: ErrCode | 'line'): void;
}
export interface Race {
  readonly kind: 'cpu' | 'net';
  readonly me: Seat;
  readonly foe: (Card & { here: boolean }) | null;
  readonly up: boolean;
  readonly wins: readonly [number, number];
  readonly again: readonly [boolean, boolean];
  /** the other one went home (after the race) */
  readonly gone: boolean;
  /** nobody has joined yet (a private room) */
  readonly waits: boolean;
  now(): number;
  /** where this phone is; send it as often as you like, the line gets what it needs */
  report(at: Sample): void;
  emote(e: number): void;
  rematch(): void;
  /** gives up a running race, or goes home after it */
  leave(): void;
  /** every frame, while the game is not paused */
  tick(real: number): void;
}

/** How the computer does on this ground: its place at `t` seconds into the round. */
export type RaceBot = (seed: number, round: number) => (t: number) => Sample;

/** ms between two reports over the line */
const GAP = 200;
const TRIES = 12;

// ---------------------------------------------------------------- over the line

export function netRace(place: Place, room: string, card: Card, hooks: RaceHooks, key = newKey()): Race {
  let me: Seat = 0;
  let foe: (Card & { here: boolean }) | null = null;
  let up = false;
  let wins: [number, number] = [0, 0];
  let again: [boolean, boolean] = [false, false];
  let gone = false;
  let ended = false;
  let race: RaceState | null = null;
  /** the round on the screen, as "seed:round"; the results already told */
  let shown = '';
  let told = -1;
  let decided = false;
  let mine: Sample = { s: 0, x: 0, e: false };
  let sent = -GAP;
  let unsent = false;

  const now = (): number => performance.now() / 1000;
  const fail = (code: ErrCode | 'line'): void => {
    if (ended) return;
    ended = true;
    line.close();
    hooks.failed(code);
  };
  const say = (): void => {
    if (!race || race.winner !== -1) return;
    unsent = !line.say({ t: 'at', r: race.round, s: mine.s, x: mine.x, e: mine.e });
    if (!unsent) sent = performance.now();
  };

  function view(m: RaceView): void {
    me = m.seat;
    foe = m.foe;
    again = [...m.again];
    const was = race;
    race = m.race;
    if (!race) return hooks.change();
    wins = [...race.wins];
    // a rematch starts from nothing
    if (was && was.winner !== -1 && race.winner === -1) {
      told = -1;
      decided = false;
      gone = false;
    }
    const closed = race.winner !== -1 && race.left === null ? race.round : race.round - 1;
    if (race.last && closed > told) {
      told = closed;
      hooks.scored(race.last, wins);
    }
    if (race.winner !== -1) {
      if (!decided) {
        decided = true;
        hooks.over(race.winner, race.left);
      }
      return hooks.change();
    }
    const id = `${race.seed}:${race.round}`;
    if (id !== shown) {
      shown = id;
      mine = { s: 0, x: 0, e: false };
      hooks.round({ n: race.round, seed: race.seed, start: now() + m.start / 1000 });
    } else if (mine.s > race.score[me] || (mine.e && !race.done[me])) say();
    const o: Seat = me === 0 ? 1 : 0;
    if (race.score[o] > 0 || race.done[o]) hooks.foe({ s: race.score[o], x: -1, e: race.done[o] });
    hooks.change();
  }

  function message(m: ToPhone): void {
    switch (m.t) {
      case 'race':
        return view(m);
      case 'at':
        if (race && m.r === race.round && race.winner === -1) hooks.foe({ s: m.s, x: m.x, e: m.e });
        return;
      case 'foe':
        if (foe) foe.here = m.here;
        return hooks.change();
      case 'emote':
        return hooks.emote(m.seat, m.e);
      case 'again':
        again[m.seat] = true;
        return hooks.change();
      case 'bye':
        gone = true;
        return hooks.change();
      case 'err':
        // (after the race the room simply closes)
        if (m.code === 'none' && decided) {
          gone = true;
          ended = true;
          line.close();
          return hooks.change();
        }
        return fail(m.code);
      default:
    }
  }

  const line: Line = openLine(place, `room/${room}`, key, card, {
    message,
    state(on, tries) {
      up = on;
      if (!on && tries >= TRIES) return fail('line');
      hooks.change();
    },
  });

  return {
    kind: 'net',
    get me() {
      return me;
    },
    get foe() {
      return foe;
    },
    get up() {
      return up;
    },
    get wins() {
      return wins;
    },
    get again() {
      return again;
    },
    get gone() {
      return gone;
    },
    get waits() {
      return race === null;
    },
    now,
    report(at) {
      if (ended || !race || race.winner !== -1 || mine.e) return;
      const news = at.e || at.s !== mine.s || at.x !== mine.x;
      mine = { s: Math.max(mine.s, Math.floor(at.s)), x: Math.max(0, Math.min(9999, Math.round(at.x))), e: at.e };
      if (at.e || (news && performance.now() - sent >= GAP)) say();
      else unsent ||= news;
    },
    emote(e) {
      line.say({ t: 'emote', e });
    },
    rematch() {
      if (gone || ended) return;
      again[me] = true;
      line.say({ t: 'again' });
      hooks.change();
    },
    leave() {
      if (ended) return;
      ended = true;
      line.say({ t: 'leave' });
      // (the goodbye goes out before the line closes)
      setTimeout(() => line.close(), 300);
    },
    tick() {
      if (unsent && !ended && performance.now() - sent >= GAP) say();
    },
  };
}

// ---------------------------------------------------------------- against the computer

const fresh = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export function cpuRace(rules: RaceRules, foe: Card, bot: RaceBot, hooks: RaceHooks, seed: () => number = fresh): Race {
  let clock = 0;
  let over = false;
  let ref = new RaceRef(rules, RaceRef.fresh(rules, seed(), 0));
  let rival = bot(ref.s.seed, 0);
  let heard = -1;

  const round = (): void => {
    rival = bot(ref.s.seed, ref.s.round);
    heard = -1;
    hooks.round({ n: ref.s.round, seed: ref.s.seed, start: ref.s.startAt / 1000 });
  };
  const settle = (): void => {
    if (!ref.settle(clock * 1000, seed)) return;
    hooks.scored(ref.s.last!, ref.s.wins);
    if (ref.s.winner !== -1) hooks.over(ref.s.winner, null);
    else round();
  };
  queueMicrotask(() => {
    if (!over) round();
  });
  return {
    kind: 'cpu',
    me: 0,
    foe: { ...foe, here: true },
    up: true,
    get wins() {
      return ref.s.wins;
    },
    again: [false, false],
    gone: false,
    waits: false,
    now: () => clock,
    report(at) {
      if (!over && ref.at(0, ref.s.round, Math.max(ref.s.score[0], Math.floor(at.s)), at.e, clock * 1000)) settle();
    },
    emote: () => undefined,
    rematch() {
      ref = new RaceRef(rules, RaceRef.fresh(rules, seed(), clock * 1000));
      round();
    },
    leave() {
      over = true;
    },
    tick(real) {
      if (over || ref.s.winner !== -1) return;
      clock += Math.min(0.25, real);
      const t = clock - ref.s.startAt / 1000;
      if (t >= 0 && !ref.s.done[1] && (heard < 0 || t - heard >= 0.1)) {
        heard = t;
        const a = rival(t);
        const s = Math.max(ref.s.score[1], Math.floor(a.s));
        if (ref.at(1, ref.s.round, s, a.e, clock * 1000)) hooks.foe({ s, x: a.x, e: a.e });
      }
      settle();
    },
  };
}
