/**
 * One match room (pure: no Cloudflare, no clock, no sockets of its own). It seats two players, runs
 * the arena's referee on every turn they send, passes the turn of whoever is too slow and ends the
 * match of whoever stays away. `Host` is what it stands on: worker.ts in the cloud, a fake in the tests.
 *
 * Nothing a phone sends is believed: a turn counts only when it is that seat's turn and the referee
 * accepts it. Health, wind, energy and the winner are always the referee's.
 *
 * The room is one JSON object (`RoomSave`): a server that slept or moved picks it up where it was.
 */
import { readToServer, type Card, type ErrCode, type RoomPhase, type RoomView, type Seat, type ToPhone, type ToServer } from '@oyun/core/net';
import { ARENA, digest, forfeit, newArena, play, readAction, replay, showTime, type Action, type ArenaState } from '../../../games/okcu/src/sim/arena';

export const ROOM = {
  /** what a slow line may cost a player beyond the turn's clock, ms */
  grace: 5000,
  /** a player who lost the line has this long to come back */
  away: 30_000,
  /** an open private room waits for the friend; a matched pair must both arrive */
  waitPrivate: 10 * 60_000,
  waitMatched: 15_000,
  /** after a match: time for a rematch */
  over: 90_000,
  /** no match is longer */
  most: 40 * 60_000,
  /** messages a connection may send: a bucket of so many, refilled so many a second */
  burst: 20,
  perSecond: 4,
  emoteGap: 1200,
} as const;

interface Chair {
  key: string;
  card: Card;
  here: boolean;
  /** when the line was lost */
  since: number;
}
export interface RoomSave {
  matched: boolean;
  born: number;
  phase: RoomPhase;
  seed: number;
  log: Action[];
  left: Seat | null;
  chairs: [Chair | null, Chair | null];
  again: [boolean, boolean];
  /** the moment the turn passes (play), or the room closes (wait, over) */
  due: number;
}

export interface Host {
  now(): number;
  seed(): number;
  send(conn: string, m: ToPhone): void;
  close(conn: string): void;
  save(s: RoomSave): void;
  /** call `alarm` at this time (one at a time, the last one counts) */
  wake(at: number): void;
  /** the room is done: forget everything */
  drop(): void;
}

export const newRoom = (matched: boolean, now: number): RoomSave => ({
  matched, born: now, phase: 'wait', seed: 0, log: [], left: null, chairs: [null, null], again: [false, false], due: now + (matched ? ROOM.waitMatched : ROOM.waitPrivate),
});

export class Room {
  private arena: ArenaState | null;
  /** connection → seat; and what each connection may still send */
  private readonly seats = new Map<string, Seat>();
  private readonly bucket = new Map<string, { n: number; at: number }>();
  private readonly emoted: [number, number] = [0, 0];
  private gone = false;

  constructor(private readonly host: Host, private readonly s: RoomSave, conns: Iterable<[string, Seat]> = []) {
    this.arena = s.phase === 'wait' ? null : replay(s.seed, s.log);
    if (this.arena && s.left !== null) forfeit(this.arena, s.left);
    for (const [c, seat] of conns) this.seats.set(c, seat);
  }

  seatOf(conn: string): Seat | undefined {
    return this.seats.get(conn);
  }

  message(conn: string, text: unknown): void {
    if (this.gone) return this.refuse(conn, 'none');
    if (!this.allow(conn)) return this.refuse(conn, 'busy');
    const m = readToServer(text);
    if (!m) return this.refuse(conn, 'bad');
    if (m.t === 'hello') return this.hello(conn, m);
    const seat = this.seats.get(conn);
    if (seat === undefined) return this.refuse(conn, 'bad');
    if (m.t === 'act') this.act(seat, m.n, m.a);
    else if (m.t === 'emote') this.emote(seat, m.e);
    else if (m.t === 'again') this.rematch(seat);
    else this.leave(conn, seat);
  }

  /** A connection ended. */
  closed(conn: string): void {
    this.bucket.delete(conn);
    const seat = this.seats.get(conn);
    if (seat === undefined) return;
    this.seats.delete(conn);
    const c = this.s.chairs[seat];
    if (!c || this.gone) return;
    if (this.s.phase === 'over') return this.goHome(seat);
    c.here = false;
    c.since = this.host.now();
    if (this.s.phase === 'play') this.tell(other(seat), { t: 'foe', here: false, ms: ROOM.away });
    this.keep();
  }

  alarm(): void {
    if (this.gone) return;
    const now = this.host.now();
    const { s } = this;
    if (s.phase !== 'play') {
      if (now >= s.due) return this.end(s.phase === 'wait' ? 'nobody' : 'none');
      return this.keep();
    }
    const lost = ([0, 1] as const).filter((i) => !s.chairs[i]!.here && now >= s.chairs[i]!.since + ROOM.away).sort((a, b) => s.chairs[a]!.since - s.chairs[b]!.since);
    if (lost.length > 0) return this.quit(lost[0]!);
    if (now >= s.born + ROOM.most) return this.quit(this.arena!.side);
    if (now >= s.due) return this.turn({ pass: true });
    this.keep();
  }

  // ------------------------------------------------------------------------------------------

  private hello(conn: string, m: Extract<ToServer, { t: 'hello' }>): void {
    if (m.v !== ARENA.version) return this.refuse(conn, 'old');
    const { chairs } = this.s;
    if (this.seats.has(conn)) return this.refuse(conn, 'bad');
    let seat = chairs.findIndex((c) => c?.key === m.key);
    const back = seat >= 0;
    if (!back) seat = this.s.phase === 'wait' ? chairs.findIndex((c) => c === null) : -1;
    if (seat < 0) return this.refuse(conn, 'full');
    const at = seat as Seat;
    // the same player on a new line: the old one is dead or a second window
    for (const [c, i] of this.seats) if (i === at) {
      this.seats.delete(c);
      this.refuse(c, 'moved');
    }
    this.seats.set(conn, at);
    if (back) {
      chairs[at]!.here = true;
      if (this.s.phase === 'play') this.tell(other(at), { t: 'foe', here: true, ms: 0 });
    } else chairs[at] = { key: m.key, card: m.card, here: true, since: 0 };
    // (whoever opened the room may be away, sending the code to the friend: it starts when both are here)
    if (this.s.phase === 'wait' && chairs[0]?.here && chairs[1]?.here) return this.begin();
    if (this.s.phase === 'wait' && !back && chairs[other(at)]) this.show(other(at));
    this.show(at);
    this.keep();
  }

  private begin(): void {
    const { s } = this;
    s.phase = 'play';
    s.seed = this.host.seed() >>> 0;
    s.log = [];
    s.left = null;
    s.again = [false, false];
    s.born = this.host.now();
    this.arena = newArena(s.seed);
    // (the introduction is shown first)
    s.due = s.born + 4000 + ARENA.clock * 1000 + ROOM.grace;
    this.show(0);
    this.show(1);
    this.keep();
  }

  private act(seat: Seat, n: number, raw: unknown): void {
    const { s, arena } = this;
    if (s.phase !== 'play' || !arena) return;
    // (sent twice over a shaky line)
    if (n < s.log.length) return;
    const a = n === s.log.length && arena.side === seat ? readAction(arena, raw) : null;
    // passing is the server's word, not the player's
    if (!a || 'pass' in a) return this.show(seat);
    this.turn(a);
  }

  private turn(a: Action): void {
    const { s } = this;
    const arena = this.arena!;
    const r = play(arena, a);
    const n = s.log.length;
    s.log.push(a);
    s.due = this.host.now() + Math.ceil(showTime(r) * 1000) + ARENA.clock * 1000 + ROOM.grace;
    const m: ToPhone = { t: 'act', n, a, d: digest(arena), ms: s.due - this.host.now() };
    this.tell(0, m);
    this.tell(1, m);
    if (arena.winner >= 0) this.over();
    this.keep();
  }

  private quit(seat: Seat): void {
    forfeit(this.arena!, seat);
    this.s.left = seat;
    this.tell(0, { t: 'left', seat });
    this.tell(1, { t: 'left', seat });
    this.over();
    this.keep();
  }

  private over(): void {
    this.s.phase = 'over';
    this.s.due = this.host.now() + ROOM.over;
  }

  private emote(seat: Seat, e: number): void {
    const now = this.host.now();
    if (this.s.phase === 'wait' || now < this.emoted[seat] + ROOM.emoteGap) return;
    this.emoted[seat] = now;
    this.tell(other(seat), { t: 'emote', seat, e });
  }

  private rematch(seat: Seat): void {
    const { s } = this;
    if (s.phase !== 'over' || !s.chairs[other(seat)]?.here) return;
    s.again[seat] = true;
    if (s.again[0] && s.again[1]) return this.begin();
    this.tell(other(seat), { t: 'again', seat });
    this.keep();
  }

  private leave(conn: string, seat: Seat): void {
    if (this.s.phase === 'play') {
      this.quit(seat);
      this.goHome(seat);
    } else if (this.s.phase === 'wait') this.end('none');
    else this.goHome(seat);
    this.host.close(conn);
  }

  /** After a match: this player is gone for good; with both gone the room is. */
  private goHome(seat: Seat): void {
    const c = this.s.chairs[seat];
    for (const [conn, i] of this.seats) if (i === seat) this.seats.delete(conn);
    if (c?.here) {
      c.here = false;
      this.tell(other(seat), { t: 'bye' });
    }
    if (!this.s.chairs[other(seat)]?.here) this.end('none');
    else this.keep();
  }

  private end(code: ErrCode): void {
    for (const c of [...this.seats.keys()]) this.refuse(c, code);
    this.seats.clear();
    this.gone = true;
    this.host.drop();
  }

  private view(seat: Seat): RoomView {
    const { s } = this;
    const foe = s.chairs[other(seat)];
    return { t: 'room', seat, phase: s.phase, seed: s.seed, log: s.log, left: s.left, ms: Math.max(0, s.due - this.host.now()), foe: foe ? { ...foe.card, here: foe.here } : null, again: s.again };
  }
  private show(seat: Seat): void {
    this.tell(seat, this.view(seat));
  }
  private tell(seat: Seat, m: ToPhone): void {
    for (const [c, i] of this.seats) if (i === seat) this.host.send(c, m);
  }
  private refuse(conn: string, code: ErrCode): void {
    this.host.send(conn, { t: 'err', code });
    this.host.close(conn);
    this.closed(conn);
  }

  private allow(conn: string): boolean {
    const now = this.host.now();
    const b = this.bucket.get(conn) ?? { n: ROOM.burst, at: now };
    b.n = Math.min(ROOM.burst, b.n + ((now - b.at) / 1000) * ROOM.perSecond) - 1;
    b.at = now;
    this.bucket.set(conn, b);
    return b.n >= 0;
  }

  private keep(): void {
    if (this.gone) return;
    const { s } = this;
    this.host.save(s);
    let at = s.due;
    if (s.phase === 'play') for (const c of s.chairs) if (c && !c.here) at = Math.min(at, c.since + ROOM.away);
    this.host.wake(at);
  }
}
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
