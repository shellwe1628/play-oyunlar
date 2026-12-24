/**
 * One live race (Fosil, Kıvılcım): the referee of packages/core/src/net/race.ts on the scores two
 * phones report, each report passed on to the other one. What it shares with every room: seats.ts.
 */
import type { RaceView, Seat, ToServer } from '@oyun/core/net';
import { RACES, RaceRef, type RaceGame, type RaceSave } from '@oyun/core/race';
import { newSeats, other, ROOM, Seats, type Host, type SeatsSave } from './seats';

export interface RaceRoomSave extends SeatsSave {
  game: RaceGame;
  race: RaceSave | null;
}
export const newRaceRoom = (game: RaceGame, matched: boolean, now: number): RaceRoomSave => ({ ...newSeats(game, matched, now), game, race: null });

export class RaceRoom extends Seats<RaceRoomSave> {
  private ref: RaceRef | null;
  /** when the reports were last written down (a lost second or two of a race is no loss) */
  private kept = 0;

  constructor(host: Host<RaceRoomSave>, s: RaceRoomSave, conns: Iterable<[string, Seat]> = []) {
    super(host, s, RACES[s.game].version, ROOM.awayRace, conns);
    this.ref = s.race ? new RaceRef(RACES[s.game], s.race) : null;
  }

  protected begin(): void {
    const rules = RACES[this.s.game];
    this.s.race = RaceRef.fresh(rules, this.host.seed(), this.host.now());
    this.ref = new RaceRef(rules, this.s.race);
    this.s.due = this.s.race.stopAt;
  }

  protected played(seat: Seat, m: ToServer): void {
    if (m.t !== 'at' || !this.ref) return;
    const now = this.host.now();
    if (!this.ref.at(seat, m.r, m.s, m.e, now)) return;
    this.tell(other(seat), { t: 'at', r: m.r, s: m.s, x: m.x, e: m.e });
    if (this.settle(now)) return;
    if (m.e || now - this.kept > 3000) {
      this.kept = now;
      this.keep();
    }
  }

  protected time(now: number): void {
    if (!this.settle(now)) this.keep();
  }

  private settle(now: number): boolean {
    const { ref, s } = this;
    if (!ref!.settle(now, () => this.host.seed())) return false;
    s.due = ref!.s.stopAt;
    if (ref!.s.winner !== -1) this.over();
    this.show(0);
    this.show(1);
    this.keep();
    return true;
  }

  protected quit(seat: Seat): void {
    this.ref!.forfeit(seat);
    this.over();
    this.show(0);
    this.show(1);
    this.keep();
  }

  protected slow(): Seat {
    return 0;
  }

  protected view(seat: Seat): RaceView {
    const { s, ref } = this;
    const now = this.host.now();
    return { t: 'race', seat, phase: s.phase, race: ref?.view ?? null, start: ref ? ref.s.startAt - now : 0, stop: ref ? ref.s.stopAt - now : 0, foe: this.foe(seat), again: s.again };
  }
}
