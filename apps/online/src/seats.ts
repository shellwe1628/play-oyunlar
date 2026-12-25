/**
 * What every room does, whatever is played in it (pure: no Cloudflare, no clock, no sockets of its
 * own): two chairs, coming and going, lost lines, emotes, the rematch, the end. `Host` is what it
 * stands on: worker.ts in the cloud, a fake in the tests. room.ts plays turns, race.ts races.
 *
 * A room is one JSON object (`SeatsSave`): a server that slept or moved picks it up where it was.
 */
import { readToServer, type Card, type ErrCode, type NetGame, type RoomPhase, type Seat, type ToPhone, type ToServer } from '@oyun/core/net';

export const ROOM = {
  /** what a slow line may cost a player beyond the turn's clock, ms */
  grace: 5000,
  /** a player who lost the line has this long to come back; in a race nobody waits for long */
  away: 30_000,
  awayRace: 12_000,
  /** an open private room waits for the friend; a matched pair must both arrive */
  waitPrivate: 10 * 60_000,
  waitMatched: 15_000,
  /** after a match: time for a rematch */
  over: 90_000,
  /** no match is longer */
  most: 40 * 60_000,
  /** messages a connection may send: a bucket of so many, refilled so many a second */
  burst: 24,
  perSecond: 7,
  emoteGap: 1200,
} as const;

interface Chair {
  key: string;
  card: Card;
  here: boolean;
  /** when the line was lost */
  since: number;
}
export interface SeatsSave {
  game: NetGame;
  matched: boolean;
  born: number;
  phase: RoomPhase;
  chairs: [Chair | null, Chair | null];
  again: [boolean, boolean];
  /** the moment the turn passes or the round stops (play), or the room closes (wait, over) */
  due: number;
}

export interface Host<S extends SeatsSave = SeatsSave> {
  now(): number;
  seed(): number;
  send(conn: string, m: ToPhone): void;
  close(conn: string): void;
  save(s: S): void;
  /** call `alarm` at this time (one at a time, the last one counts) */
  wake(at: number): void;
  /** the room is done: forget everything */
  drop(): void;
}

export const newSeats = (game: NetGame, matched: boolean, now: number): SeatsSave => ({
  game, matched, born: now, phase: 'wait', chairs: [null, null], again: [false, false], due: now + (matched ? ROOM.waitMatched : ROOM.waitPrivate),
});

export abstract class Seats<S extends SeatsSave> {
  /** connection → seat; and what each connection may still send */
  private readonly seats = new Map<string, Seat>();
  private readonly bucket = new Map<string, { n: number; at: number }>();
  private readonly emoted: [number, number] = [0, 0];
  private gone = false;

  constructor(protected readonly host: Host<S>, protected readonly s: S, private readonly version: number, private readonly away: number, conns: Iterable<[string, Seat]>) {
    for (const [c, seat] of conns) this.seats.set(c, seat);
  }

  // ---- what is played

  /** both are here: it starts */
  protected abstract begin(): void;
  /** a player's word during the match */
  protected abstract played(seat: Seat, m: ToServer): void;
  /** `due` has come during the match */
  protected abstract time(now: number): void;
  /** this seat gives up, or stayed away */
  protected abstract quit(seat: Seat): void;
  /** whose fault it is that a match goes on for ever */
  protected abstract slow(): Seat;
  protected abstract view(seat: Seat): ToPhone;

  // ---- from the outside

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
    if (m.t === 'emote') this.emote(seat, m.e);
    else if (m.t === 'again') this.rematch(seat);
    else if (m.t === 'leave') this.leave(conn, seat);
    else if (this.s.phase === 'play') this.played(seat, m);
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
    if (this.s.phase === 'play') this.tell(other(seat), { t: 'foe', here: false, ms: this.away });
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
    const lost = ([0, 1] as const).filter((i) => !s.chairs[i]!.here && now >= s.chairs[i]!.since + this.away).sort((a, b) => s.chairs[a]!.since - s.chairs[b]!.since);
    if (lost.length > 0) return this.quit(lost[0]!);
    if (now >= s.born + ROOM.most) return this.quit(this.slow());
    if (now >= s.due) return this.time(now);
    this.keep();
  }

  // ---- for the match

  protected over(): void {
    this.s.phase = 'over';
    this.s.due = this.host.now() + ROOM.over;
  }
  protected show(seat: Seat): void {
    this.tell(seat, this.view(seat));
  }
  protected tell(seat: Seat, m: ToPhone): void {
    for (const [c, i] of this.seats) if (i === seat) this.host.send(c, m);
  }
  protected foe(seat: Seat): (Card & { here: boolean }) | null {
    const c = this.s.chairs[other(seat)];
    return c ? { ...c.card, here: c.here } : null;
  }
  protected keep(): void {
    if (this.gone) return;
    const { s } = this;
    this.host.save(s);
    let at = s.due;
    if (s.phase === 'play') for (const c of s.chairs) if (c && !c.here) at = Math.min(at, c.since + this.away);
    this.host.wake(at);
  }

  // ------------------------------------------------------------------------------------------

  private hello(conn: string, m: Extract<ToServer, { t: 'hello' }>): void {
    if (m.v !== this.version) return this.refuse(conn, 'old');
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
    if (this.s.phase === 'wait' && chairs[0]?.here && chairs[1]?.here) return this.start();
    if (this.s.phase === 'wait' && !back && chairs[other(at)]) this.show(other(at));
    this.show(at);
    this.keep();
  }

  private start(): void {
    const { s } = this;
    s.phase = 'play';
    s.again = [false, false];
    s.born = this.host.now();
    this.begin();
    this.show(0);
    this.show(1);
    this.keep();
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
    if (s.again[0] && s.again[1]) return this.start();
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
}
export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
