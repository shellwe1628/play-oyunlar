import { NET, readToServer, type RaceView, type Seat, type ToPhone } from '@oyun/core/net';
import { RACES, type RaceGame } from '@oyun/core/race';
import { describe, expect, it } from 'vitest';
import { newRaceRoom, RaceRoom, type RaceRoomSave } from '../src/race';
import { ROOM } from '../src/seats';

/** A race room on a fake cloud: a clock moved by hand, sockets that are lists. */
class Cloud {
  t = 5_000_000;
  seed = 7;
  saved: RaceRoomSave;
  at: number;
  dropped = false;
  readonly inbox = new Map<string, ToPhone[]>();
  readonly shut = new Set<string>();
  room: RaceRoom;

  constructor(game: RaceGame, matched = true) {
    this.saved = newRaceRoom(game, matched, this.t);
    this.at = this.saved.due;
    this.room = this.make();
  }
  private make(conns: [string, Seat][] = []): RaceRoom {
    return new RaceRoom(
      {
        now: () => this.t,
        seed: () => this.seed++,
        send: (c, m) => void (this.inbox.get(c) ?? this.inbox.set(c, []).get(c)!).push(JSON.parse(JSON.stringify(m)) as ToPhone),
        close: (c) => void this.shut.add(c),
        save: (s) => void (this.saved = JSON.parse(JSON.stringify(s)) as RaceRoomSave),
        wake: (at) => void (this.at = at),
        drop: () => {
          this.dropped = true;
          this.at = Infinity;
        },
      },
      JSON.parse(JSON.stringify(this.saved)) as RaceRoomSave,
      conns,
    );
  }
  sleep(conns: string[]): void {
    this.room = this.make(conns.flatMap((c): [string, Seat][] => (this.room.seatOf(c) === undefined ? [] : [[c, this.room.seatOf(c)!]])));
  }
  say(conn: string, m: unknown): void {
    this.t += 200;
    this.room.message(conn, JSON.stringify(m));
  }
  pass(ms: number): void {
    const end = this.t + ms;
    while (this.at <= end) {
      this.t = Math.max(this.t, this.at);
      this.at = Infinity;
      this.room.alarm();
    }
    this.t = end;
  }
  all<K extends ToPhone['t']>(conn: string, t: K): Extract<ToPhone, { t: K }>[] {
    return (this.inbox.get(conn) ?? []).filter((m): m is Extract<ToPhone, { t: K }> => m.t === t);
  }
  view(conn: string): RaceView {
    return this.all(conn, 'race').at(-1)!;
  }
}
const key = (n: number): string => n.toString(16).padStart(32, '0');
const hello = (n: number, game: RaceGame, v = RACES[game].version): unknown => ({ t: 'hello', v, key: key(n), card: { name: [n, 3], look: n % NET.looks } });
const at = (r: number, s: number, e = false, x = 50): unknown => ({ t: 'at', r, s, x, e });
const race = (game: RaceGame): Cloud => {
  const c = new Cloud(game);
  c.say('a', hello(1, game));
  c.say('b', hello(2, game));
  c.pass(RACES[game].intro);
  return c;
};

describe('race room', () => {
  it('starts both on the same seed at the same moment', () => {
    const c = new Cloud('fosil');
    c.say('a', hello(1, 'fosil'));
    expect(c.view('a')).toMatchObject({ phase: 'wait', race: null, foe: null, seat: 0 });
    c.say('b', hello(2, 'fosil'));
    const [a, b] = [c.view('a'), c.view('b')];
    expect(a.race).toEqual(b.race);
    expect([a.seat, b.seat, a.start, b.start]).toEqual([0, 1, RACES.fosil.intro, RACES.fosil.intro]);
    expect(a.foe).toMatchObject({ name: [2, 3], here: true });
  });

  it('passes scores on and lets the higher one win', () => {
    const c = race('fosil');
    c.say('a', at(0, 40));
    c.say('b', at(0, 90));
    expect(c.all('b', 'at')).toEqual([{ t: 'at', r: 0, s: 40, x: 50, e: false }]);
    expect(c.all('a', 'at')).toEqual([{ t: 'at', r: 0, s: 90, x: 50, e: false }]);
    c.pass(57_000);
    c.say('a', at(0, 400, true));
    expect(c.view('a').phase).toBe('play');
    c.say('b', at(0, 390, true));
    expect(c.view('b')).toMatchObject({ phase: 'over', race: { winner: 0, wins: [1, 0], last: { score: [400, 390], winner: 0 } } });
  });

  it('stops a round nobody ends, and calls a draw a draw', () => {
    const c = race('fosil');
    c.say('a', at(0, 70));
    c.say('b', at(0, 70));
    c.pass(80_000);
    expect(c.view('a')).toMatchObject({ phase: 'over', race: { winner: 2 } });
  });

  it('believes no score that falls, jumps, comes late or for another round', () => {
    const c = race('kivilcim');
    c.say('a', at(0, 200));
    c.say('a', at(0, 100));
    c.say('a', at(1, 300));
    c.say('a', at(0, 50_000));
    expect(c.all('b', 'at').map((m) => m.s)).toEqual([200]);
    c.say('a', at(0, 250, true));
    c.say('a', at(0, 300));
    expect(c.all('b', 'at').map((m) => m.s)).toEqual([200, 250]);
    expect(readToServer(JSON.stringify(at(0, -1)))).toBeNull();
    expect(readToServer(JSON.stringify(at(0, 1.5)))).toBeNull();
    expect(readToServer(JSON.stringify({ t: 'at', r: 0, s: 1, x: 0 }))).toBeNull();
  });

  it('gives a climb to whoever outlasts the other, best of three', () => {
    const c = race('kivilcim');
    const seeds = [c.view('a').race!.seed];
    c.say('a', at(0, 120, true));
    c.say('b', at(0, 119));
    expect(c.view('b').race!.round).toBe(0);
    c.say('b', at(0, 121));
    expect(c.view('a').race).toMatchObject({ round: 1, wins: [0, 1], last: { winner: 1 }, score: [0, 0], done: [false, false] });
    seeds.push(c.view('a').race!.seed);
    // (what was still on the way from the old round is nothing)
    c.say('b', at(0, 140, true));
    expect(c.view('a').race!.done).toEqual([false, false]);
    c.pass(RACES.kivilcim.rest);
    c.say('b', at(1, 90, true));
    c.say('a', at(1, 91));
    expect(c.view('a').race).toMatchObject({ round: 2, wins: [1, 1] });
    c.pass(RACES.kivilcim.rest);
    c.say('a', at(2, 60, true));
    c.say('b', at(2, 60, true));
    expect(c.view('a').race).toMatchObject({ round: 3, wins: [1, 1], last: { winner: -1 } });
    c.pass(RACES.kivilcim.rest);
    c.say('b', at(3, 60, true));
    c.say('a', at(3, 70));
    expect(c.view('b')).toMatchObject({ phase: 'over', race: { winner: 0, wins: [2, 1] } });
    expect(new Set(seeds).size).toBe(2);
  });

  it('a lost line comes back into the running round, or loses', () => {
    const c = race('kivilcim');
    c.say('a', at(0, 100));
    c.room.closed('a');
    expect(c.all('b', 'foe').at(-1)).toMatchObject({ here: false, ms: ROOM.awayRace });
    c.pass(6000);
    c.say('a2', hello(1, 'kivilcim'));
    const v = c.view('a2');
    expect(v).toMatchObject({ seat: 0, phase: 'play', race: { round: 0 } });
    expect(v.start).toBeLessThan(-6000);
    c.say('a2', at(0, 220));
    expect(c.all('b', 'at').at(-1)!.s).toBe(220);
    c.room.closed('b');
    c.pass(ROOM.awayRace);
    expect(c.view('a2')).toMatchObject({ phase: 'over', race: { winner: 0, left: 1 } });
  });

  it('survives a sleep, a rematch and a goodbye', () => {
    const c = race('fosil');
    c.say('a', at(0, 30));
    c.pass(3500);
    c.say('a', at(0, 60));
    c.sleep(['a', 'b']);
    c.say('b', at(0, 10, true));
    c.say('a', at(0, 80, true));
    expect(c.view('a').race).toMatchObject({ winner: 0, last: { score: [80, 10] } });
    c.say('a', { t: 'again' });
    expect(c.all('b', 'again')).toHaveLength(1);
    c.say('b', { t: 'again' });
    expect(c.view('b')).toMatchObject({ phase: 'play', race: { round: 0, winner: -1, wins: [0, 0] } });
    c.say('b', { t: 'leave' });
    expect(c.view('a')).toMatchObject({ phase: 'over', race: { winner: 0, left: 1 } });
    c.say('a', { t: 'leave' });
    expect(c.dropped).toBe(true);
  });

  it('turns away a move of the arena, other rules, a third player and a flood', () => {
    const c = race('fosil');
    c.say('a', { t: 'act', n: 0, a: { a: 1, p: 1, m: 0, use: [] } });
    expect(c.view('a').race!.winner).toBe(-1);
    c.say('x', hello(3, 'fosil', 99));
    expect(c.all('x', 'err')).toEqual([{ t: 'err', code: 'old' }]);
    c.say('y', hello(4, 'fosil'));
    expect(c.all('y', 'err')).toEqual([{ t: 'err', code: 'full' }]);
    for (let i = 1; i < 80; i++) c.room.message('b', JSON.stringify(at(0, i)));
    expect(c.all('b', 'err')[0]).toEqual({ t: 'err', code: 'busy' });
    expect(c.shut.has('b')).toBe(true);
  });
});
