/**
 * One match of turns: the arena's referee on every turn the phones send, passing the turn of whoever
 * is too slow. What it shares with every other room is in seats.ts.
 *
 * Nothing a phone sends is believed: a turn counts only when it is that seat's turn and the referee
 * accepts it. Health, wind, energy and the winner are always the referee's.
 */
import type { RoomView, Seat, ToPhone, ToServer } from '@oyun/core/net';
import { ARENA, digest, forfeit, newArena, play, readAction, replay, showTime, type Action, type ArenaState } from '../../../games/okcu/src/sim/arena';
import { newSeats, ROOM, Seats, type Host, type SeatsSave } from './seats';

export interface RoomSave extends SeatsSave {
  seed: number;
  log: Action[];
  left: Seat | null;
}
export const newRoom = (matched: boolean, now: number): RoomSave => ({ ...newSeats('okcu', matched, now), seed: 0, log: [], left: null });

export class Room extends Seats<RoomSave> {
  private arena: ArenaState | null;

  constructor(host: Host<RoomSave>, s: RoomSave, conns: Iterable<[string, Seat]> = []) {
    super(host, s, ARENA.version, ROOM.away, conns);
    this.arena = s.phase === 'wait' ? null : replay(s.seed, s.log);
    if (this.arena && s.left !== null) forfeit(this.arena, s.left);
  }

  protected begin(): void {
    const { s } = this;
    s.seed = this.host.seed() >>> 0;
    s.log = [];
    s.left = null;
    this.arena = newArena(s.seed);
    // (the introduction is shown first)
    s.due = s.born + 4000 + ARENA.clock * 1000 + ROOM.grace;
  }

  protected played(seat: Seat, m: ToServer): void {
    const { s, arena } = this;
    if (m.t !== 'act' || !arena) return;
    // (sent twice over a shaky line)
    if (m.n < s.log.length) return;
    const a = m.n === s.log.length && arena.side === seat ? readAction(arena, m.a) : null;
    // passing is the server's word, not the player's
    if (!a || 'pass' in a) return this.show(seat);
    this.turn(a);
  }

  protected time(): void {
    this.turn({ pass: true });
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

  protected quit(seat: Seat): void {
    forfeit(this.arena!, seat);
    this.s.left = seat;
    this.tell(0, { t: 'left', seat });
    this.tell(1, { t: 'left', seat });
    this.over();
    this.keep();
  }

  protected slow(): Seat {
    return this.arena!.side;
  }

  protected view(seat: Seat): RoomView {
    const { s } = this;
    return { t: 'room', seat, phase: s.phase, seed: s.seed, log: s.log, left: s.left, ms: Math.max(0, s.due - this.host.now()), foe: this.foe(seat), again: s.again };
  }
}
