/**
 * A match as this phone plays it, against the computer or over the line. It holds the truth (the
 * referee's state after every turn heard) and hands each turn to the stage once (`hooks.turn`); the
 * stage acts it out in its own time. After a lost line or a disagreement the server's log decides:
 * the turns the stage has not seen are handed over, or the whole match is shown again (`hooks.reset`).
 */
import type { Card, ErrCode, RoomView, Seat, ToPhone } from '@oyun/core/net';
import { createRng, type Rng } from '@oyun/core/rng';
import { botAction, BOTS, digest, forfeit, newArena, play, readAction, replay, type Action, type ArenaState } from '@sim/arena';
import { newKey, openLine, type Line } from './line';

export interface Foe extends Card {
  here: boolean;
}
export interface MatchHooks {
  /** a match begins, or must be shown from here (`quick`: it is under way) */
  reset(s: ArenaState, me: Seat, quick: boolean): void;
  /** a turn to act out */
  turn(a: Action): void;
  /** the match ended without a turn: `seat` gave up or stayed away */
  left(seat: Seat): void;
  /** something the screen shows changed: the foe's line, ours, the rematch */
  change(): void;
  emote(seat: Seat, e: number): void;
  /** it is over for good, or it never came to be */
  failed(code: ErrCode | 'line'): void;
}
export interface Match {
  readonly kind: 'cpu' | 'net';
  readonly me: Seat;
  readonly foe: Foe | null;
  /** this phone's line */
  readonly up: boolean;
  /** who asked for a rematch */
  readonly again: readonly [boolean, boolean];
  /** the other one went home (after the match) */
  readonly gone: boolean;
  /** ms the foe has to come back, from `awayAt` (performance.now) */
  readonly awayUntil: number;
  /** ms left of the turn when this phone came back into it, null: a whole turn */
  readonly turnUntil: number | null;
  /** this phone's turn; false when it was not allowed */
  send(a: Action): boolean;
  emote(e: number): void;
  rematch(): void;
  /** gives up a running match, or goes home after it */
  leave(): void;
  /** the stage waits for a turn (called every frame while it does): the computer thinks, the clock runs out */
  waiting(real: number, clock: number): void;
}

const copy = (s: ArenaState): ArenaState => structuredClone(s);
const fresh = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

// ---------------------------------------------------------------- against the computer

export function cpuMatch(level: number, foe: Card, hooks: MatchHooks, seed = fresh()): Match {
  const skill = BOTS[Math.max(0, Math.min(BOTS.length - 1, level))]!;
  let s = newArena(seed);
  let rng: Rng = createRng(seed ^ 0x51f0);
  let think = 0;
  let over = false;
  const begin = (n: number): void => {
    s = newArena(n);
    rng = createRng(n ^ 0x51f0);
    think = 0;
    hooks.reset(copy(s), 0, false);
  };
  const turn = (a: Action): boolean => {
    const ok = readAction(s, a);
    if (!ok) return false;
    play(s, ok);
    think = 0;
    hooks.turn(ok);
    return true;
  };
  queueMicrotask(() => {
    if (!over) begin(seed);
  });
  return {
    kind: 'cpu',
    me: 0,
    foe: { ...foe, here: true },
    up: true,
    again: [false, false],
    gone: false,
    awayUntil: 0,
    turnUntil: null,
    send: (a) => s.side === 0 && turn(a),
    emote: () => undefined,
    rematch: () => begin(fresh()),
    leave() {
      over = true;
      if (s.winner < 0) {
        forfeit(s, 0);
        hooks.left(0);
      }
    },
    waiting(real, clock) {
      if (s.winner >= 0) return;
      if (s.side === 0) {
        if (clock <= 0) turn({ pass: true });
        return;
      }
      if (think <= 0) think = rng.range(1.3, 2.9);
      think -= real;
      if (think <= 0) turn(botAction(s, skill, rng));
    },
  };
}

// ---------------------------------------------------------------- over the line

/** ms the server gives beyond the clock a player sees (apps/online ROOM.grace) */
const GRACE = 5000;
/** calls in a row that go nowhere before this phone gives up */
const TRIES = 14;

export interface NetMatch extends Match {
  /** nobody has joined yet */
  readonly waits: boolean;
}

export function netMatch(room: string, card: Card, hooks: MatchHooks, key = newKey()): NetMatch {
  let s: ArenaState | null = null;
  let log: Action[] = [];
  let seed = -1;
  let me: Seat = 0;
  let foe: Foe | null = null;
  let up = false;
  let again: [boolean, boolean] = [false, false];
  let gone = false;
  let awayUntil = 0;
  let turnUntil: number | null = null;
  let ended = false;
  let left: Seat | null = null;

  const fail = (code: ErrCode | 'line'): void => {
    if (ended) return;
    ended = true;
    line.close();
    hooks.failed(code);
  };
  const apply = (a: Action): void => {
    play(s!, a);
    log.push(a);
    turnUntil = null;
    hooks.turn(a);
  };
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

  function view(m: RoomView): void {
    me = m.seat;
    foe = m.foe;
    again = [...m.again];
    awayUntil = foe && !foe.here ? performance.now() + 30_000 : 0;
    if (m.phase === 'wait') return hooks.change();
    const theirs = m.log as Action[];
    const known = s !== null && seed === m.seed && log.slice(0, theirs.length).every((a, i) => same(a, theirs[i]));
    if (known && log.length === theirs.length + 1 && m.phase === 'play' && m.left === null) {
      // our last turn was lost on the way: it is said again
      line.say({ t: 'act', n: theirs.length, a: log.at(-1) });
    } else if (known && theirs.length >= log.length && theirs.length - log.length <= 2) {
      for (const a of theirs.slice(log.length)) apply(a);
    } else {
      const now = replay(m.seed, theirs);
      if (!now) return fail('old');
      s = now;
      seed = m.seed;
      log = [...theirs];
      left = null;
      gone = false;
      hooks.reset(copy(s), me, theirs.length > 0);
      if (theirs.length > 0) turnUntil = performance.now() + m.ms - GRACE;
    }
    if (m.left !== null && left === null) {
      left = m.left;
      forfeit(s!, left);
      hooks.left(left);
    }
    hooks.change();
  }

  function message(m: ToPhone): void {
    switch (m.t) {
      case 'room':
        return view(m);
      case 'act': {
        if (!s) return;
        if (m.n === log.length - 1) {
          // our own, heard back
          if (digest(s) !== m.d) line.again();
          return;
        }
        const a = m.n === log.length ? readAction(s, m.a) : null;
        if (!a) {
          // out of step: the whole match is asked for with a new hello
          if (m.n >= log.length) line.again();
          return;
        }
        apply(a);
        if (digest(s) !== m.d) {
          seed = -1;
          line.again();
        }
        return;
      }
      case 'foe':
        if (foe) foe.here = m.here;
        awayUntil = m.here ? 0 : performance.now() + m.ms;
        return hooks.change();
      case 'left':
        if (!s || left !== null) return;
        left = m.seat;
        forfeit(s, left);
        return hooks.left(left);
      case 'emote':
        return hooks.emote(m.seat, m.e);
      case 'again':
        again[m.seat] = true;
        return hooks.change();
      case 'bye':
        gone = true;
        return hooks.change();
      case 'err':
        // (after the match the room simply closes)
        if (m.code === 'none' && s && s.winner >= 0) {
          gone = true;
          ended = true;
          line.close();
          return hooks.change();
        }
        return fail(m.code);
      default:
    }
  }

  const line: Line = openLine(`room/${room}`, key, card, {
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
    get again() {
      return again;
    },
    get gone() {
      return gone;
    },
    get awayUntil() {
      return awayUntil;
    },
    get turnUntil() {
      return turnUntil;
    },
    get waits() {
      return s === null;
    },
    send(raw) {
      if (!s || ended || s.side !== me) return false;
      const a = readAction(s, raw);
      if (!a || 'pass' in a) return false;
      const n = log.length;
      apply(a);
      // (with the line down it is said when the server shows it does not know it: `view`)
      line.say({ t: 'act', n, a });
      return true;
    },
    emote(e) {
      line.say({ t: 'emote', e });
    },
    rematch() {
      if (gone) return;
      again[me] = true;
      line.say({ t: 'again' });
      hooks.change();
    },
    leave() {
      if (ended) return;
      ended = true;
      line.say({ t: 'leave' });
      if (s && s.winner < 0) {
        forfeit(s, me);
        hooks.left(me);
      }
      // (the goodbye goes out before the line closes)
      window.setTimeout(() => line.close(), 300);

    },
    waiting: () => undefined,
  };
}

// ---------------------------------------------------------------- finding one

export interface Search {
  cancel(): void;
}

/** Waits in the server's line for an opponent. */
export function quickMatch(card: Card, on: { found(room: string, key: string): void; failed(code: ErrCode | 'line'): void }): Search {
  const key = newKey();
  let over = false;
  const line = openLine('quick', key, card, {
    message(m) {
      if (over) return;
      if (m.t === 'go') {
        over = true;
        line.close();
        on.found(m.id, key);
      } else if (m.t === 'err') {
        over = true;
        line.close();
        on.failed(m.code);
      }
    },
    state(up, tries) {
      if (over || up || tries < 4) return;
      over = true;
      line.close();
      on.failed('line');
    },
  });
  return {
    cancel() {
      over = true;
      line.close();
    },
  };
}

/** A new private room: its code, or null when the server cannot be reached. */
export async function openRoom(server: string): Promise<string | null> {
  try {
    const r = await fetch(`${server.replace(/^ws/, 'http')}/v1/okcu/room`, { method: 'POST', signal: AbortSignal.timeout(8000) });
    const v = (await r.json()) as { id?: unknown };
    return r.ok && typeof v.id === 'string' ? v.id : null;
  } catch {
    return null;
  }
}

