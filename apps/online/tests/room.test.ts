import type { Seat, ToPhone } from '@oyun/core/net';
import { NET, readCode, readToServer } from '@oyun/core/net';
import { createRng } from '@oyun/core/rng';
import { describe, expect, it } from 'vitest';
import { ARENA, BOTS, botAction, digest, forfeit, play, readAction, replay, type Action, type ArenaState } from '../../../games/okcu/src/sim/arena';
import { Lobby } from '../src/lobby';
import { newRoom, Room, type RoomSave } from '../src/room';
import { ROOM } from '../src/seats';

/** The room and the lobby on a fake cloud: a clock moved by hand, sockets that are lists. */
class Cloud {
  t = 1_000_000;
  seed = 7;
  saved: RoomSave | null = null;
  at = Infinity;
  dropped = false;
  readonly inbox = new Map<string, ToPhone[]>();
  readonly shut = new Set<string>();
  room: Room;

  constructor(matched = true) {
    this.saved = newRoom(matched, this.t);
    this.at = this.saved.due;
    this.room = this.make();
  }
  private make(conns: [string, Seat][] = []): Room {
    return new Room(
      {
        now: () => this.t,
        seed: () => this.seed++,
        send: (c, m) => void (this.inbox.get(c) ?? this.inbox.set(c, []).get(c)!).push(JSON.parse(JSON.stringify(m)) as ToPhone),
        close: (c) => void this.shut.add(c),
        save: (s) => void (this.saved = JSON.parse(JSON.stringify(s)) as RoomSave),
        wake: (at) => void (this.at = at),
        drop: () => {
          this.dropped = true;
          this.at = Infinity;
        },
      },
      JSON.parse(JSON.stringify(this.saved)) as RoomSave,
      conns,
    );
  }
  /** the object sleeps and is built again from what it saved */
  sleep(conns: string[]): void {
    this.room = this.make(conns.flatMap((c): [string, Seat][] => (this.room.seatOf(c) === undefined ? [] : [[c, this.room.seatOf(c)!]])));
  }
  say(conn: string, m: unknown): void {
    this.t += 300;
    this.room.message(conn, typeof m === 'string' ? m : JSON.stringify(m));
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
  last<K extends ToPhone['t']>(conn: string, t: K): Extract<ToPhone, { t: K }> | undefined {
    return (this.inbox.get(conn) ?? []).filter((m): m is Extract<ToPhone, { t: K }> => m.t === t).at(-1);
  }
  count(conn: string, t: ToPhone['t']): number {
    return (this.inbox.get(conn) ?? []).filter((m) => m.t === t).length;
  }
}
const key = (n: number): string => n.toString(16).padStart(32, '0');
const hello = (n: number, v: number = ARENA.version): unknown => ({ t: 'hello', v, key: key(n), card: { name: [n % NET.names[0], 3], look: n % NET.looks } });
const started = (): { c: Cloud; s: () => ArenaState; turn: () => string } => {
  const c = new Cloud();
  c.say('a', hello(1));
  c.say('b', hello(2));
  const s = (): ArenaState => replay(c.saved!.seed, c.saved!.log)!;
  return { c, s, turn: () => (s().side === 0 ? 'a' : 'b') };
};
const nothing: Action = { a: 1400, p: 0, m: 0, use: [] };

describe('room', () => {
  it('seats two and starts; a third is turned away', () => {
    const c = new Cloud();
    c.say('a', hello(1));
    expect(c.last('a', 'room')).toMatchObject({ seat: 0, phase: 'wait', foe: null });
    c.say('b', hello(2));
    expect(c.last('a', 'room')).toMatchObject({ seat: 0, phase: 'play', foe: { name: [2, 3], look: 2, here: true } });
    expect(c.last('b', 'room')).toMatchObject({ seat: 1, phase: 'play', foe: { name: [1, 3] } });
    c.say('x', hello(3));
    expect(c.last('x', 'err')?.code).toBe('full');
    expect(c.shut.has('x')).toBe(true);
    // nobody learns the other's key
    expect(JSON.stringify([...c.inbox.values()])).not.toContain(key(1));
  });

  it('whole matches: both phones hear the same turns and end on the same state, through sleeps and lost lines', () => {
    for (let n = 1; n <= 30; n++) {
      const c = new Cloud();
      c.seed = n * 101;
      c.say('a0', hello(1));
      c.say('b0', hello(2));
      const conn = ['a0', 'b0'];
      const phone = [replay(c.saved!.seed, [])!, replay(c.saved!.seed, [])!];
      const heard = [0, 0];
      const rng = createRng(n);
      const hear = (): void => {
        for (const i of [0, 1]) {
          for (const m of (c.inbox.get(conn[i]!) ?? []).splice(0)) {
            if (m.t === 'room') {
              phone[i] = replay(m.seed, m.log)!;
              heard[i] = m.log.length;
            } else if (m.t === 'act') {
              expect(m.n).toBe(heard[i]!++);
              play(phone[i]!, readAction(phone[i]!, m.a)!);
              expect(digest(phone[i]!)).toBe(m.d);
            }
          }
        }
      };
      hear();
      let lines = 1;
      for (let k = 0; phone[0]!.winner < 0; k++) {
        expect(k).toBeLessThan(200);
        const i = phone[0]!.side;
        if (rng.chance(0.15)) c.sleep(conn);
        if (rng.chance(0.15)) {
          const j = rng.int(0, 1);
          c.room.closed(conn[j]!);
          c.pass(rng.int(100, 9000));
          conn[j] = `${'ab'[j]}${lines++}`;
          c.say(conn[j], hello(j + 1));
          hear();
          continue;
        }
        if (rng.chance(0.06)) c.pass(60_000 + ROOM.grace);
        else {
          const act = { t: 'act', n: heard[i]!, a: botAction(phone[i]!, BOTS[2]!, rng) };
          c.say(conn[i]!, act);
          if (rng.chance(0.2)) c.say(conn[i]!, act);
          c.pass(rng.int(500, 15_000));
        }
        hear();
      }
      expect(digest(phone[0]!)).toBe(digest(phone[1]!));
      expect(c.saved!.phase).toBe('over');
      expect(digest(phone[0]!)).toBe(digest(replay(c.saved!.seed, c.saved!.log)!));
    }
  });

  it('a phone cannot play for the other, out of turn, twice, or pass, and its lies change nothing', () => {
    const { c, s, turn } = started();
    const me = turn();
    const foe = me === 'a' ? 'b' : 'a';
    const seen = c.count(foe, 'room');
    c.say(foe, { t: 'act', n: 0, a: nothing });
    expect(c.saved!.log).toHaveLength(0);
    // out of step: it gets the match again
    expect(c.count(foe, 'room')).toBe(seen + 1);
    for (const a of [{ pass: true }, { ...nothing, p: 5000 }, { ...nothing, m: 900 }, { ...nothing, use: ['comet'] }, null, 'x', { ...nothing, a: 1e99 }]) c.say(me, { t: 'act', n: 0, a });
    expect(c.saved!.log).toHaveLength(0);
    c.pass(8000);
    c.say(me, { t: 'act', n: 0, a: { ...nothing, hp: 99999, winner: 0 } });
    expect(c.saved!.log).toEqual([nothing]);
    c.say(me, { t: 'act', n: 0, a: { ...nothing, a: 700 } });
    c.say(me, { t: 'act', n: 1, a: nothing });
    expect(c.saved!.log).toHaveLength(1);
    expect(s().f.map((f) => f.hp)).toEqual([ARENA.hp, ARENA.hp]);
  });

  it('a slow player passes, and after two passes in a row loses', () => {
    const { c, s } = started();
    const first = s().side;
    c.pass(4000 + ARENA.clock * 1000);
    expect(c.saved!.log).toHaveLength(0);
    c.pass(ROOM.grace + 10);
    expect(c.saved!.log).toEqual([{ pass: true }]);
    c.say(first === 0 ? 'b' : 'a', { t: 'act', n: 1, a: nothing });
    c.pass(120_000);
    // (the other one stopped playing too, but the first lost first)
    expect(s().winner).toBe(first === 0 ? 1 : 0);
    expect(s().cause).toBe('missed');
    expect(c.last('a', 'act')?.d).toBe(digest(s()));
  });

  it('a lost line: back in time goes on, not back in time loses', () => {
    const { c } = started();
    c.room.closed('b');
    expect(c.last('a', 'foe')).toEqual({ t: 'foe', here: false, ms: ROOM.away });
    c.pass(ROOM.away - 1000);
    c.say('b2', hello(2));
    expect(c.last('a', 'foe')?.here).toBe(true);
    expect(c.last('b2', 'room')).toMatchObject({ seat: 1, phase: 'play' });
    c.pass(3000);
    expect(c.saved!.phase).toBe('play');
    c.room.closed('a');
    c.pass(ROOM.away);
    expect(c.last('b2', 'left')?.seat).toBe(0);
    expect(c.saved).toMatchObject({ phase: 'over', left: 0 });
    // the loser comes back late and sees how it ended
    c.say('a2', hello(1));
    const v = c.last('a2', 'room')!;
    const st = replay(v.seed, v.log)!;
    forfeit(st, v.left!);
    expect([v.phase, st.winner]).toEqual(['over', 1]);
  });

  it('the newest line of a player counts', () => {
    const { c } = started();
    c.say('a2', hello(1));
    expect(c.last('a', 'err')?.code).toBe('moved');
    expect(c.shut.has('a')).toBe(true);
    c.room.closed('a');
    expect(c.saved!.chairs[0]!.here).toBe(true);
    expect(c.count('b', 'left')).toBe(0);
  });

  it('giving up, the rematch and going home', () => {
    const { c } = started();
    const seed = c.saved!.seed;
    c.say('a', { t: 'again' });
    expect(c.saved!.again).toEqual([false, false]);
    // a resigns by leaving
    c.say('a', { t: 'leave' });
    expect(c.last('b', 'left')?.seat).toBe(0);
    expect(c.count('b', 'bye')).toBe(1);
    // no rematch with somebody who has gone
    c.say('b', { t: 'again' });
    expect(c.saved!.phase).toBe('over');
    c.say('b', { t: 'leave' });
    expect(c.dropped).toBe(true);

    const d = started().c;
    d.pass(200_000);
    expect(d.saved!.phase === 'over' || d.dropped).toBe(true);
    const e = started().c;
    e.pass((ARENA.clock * 1000 + ROOM.grace + 5000) * 3 + 2000);
    expect(e.saved!.phase).toBe('over');
    e.say('a', { t: 'again' });
    expect(e.last('b', 'again')?.seat).toBe(0);
    e.say('b', { t: 'again' });
    expect(e.saved).toMatchObject({ phase: 'play', log: [], left: null });
    expect(e.saved!.seed).not.toBe(seed);
    expect(e.last('a', 'room')?.phase).toBe('play');
  });

  it('a private room waits while its owner sends the code, then starts with both', () => {
    const c = new Cloud(false);
    c.say('a', hello(1));
    c.room.closed('a');
    c.pass(60_000);
    c.say('b', hello(2));
    expect(c.last('b', 'room')).toMatchObject({ phase: 'wait', foe: { here: false } });
    c.pass(20_000);
    c.say('a2', hello(1));
    expect(c.last('a2', 'room')?.phase).toBe('play');
    c.pass(5000);
    expect(c.saved!.phase).toBe('play');
  });

  it('nobody comes: the room closes itself and forgets', () => {
    const c = new Cloud(true);
    c.say('a', hello(1));
    c.pass(ROOM.waitMatched);
    expect(c.last('a', 'err')?.code).toBe('nobody');
    expect(c.dropped).toBe(true);
    c.say('b', hello(2));
    expect(c.last('b', 'err')?.code).toBe('none');
    const d = started().c;
    d.pass(ROOM.most + 10 * 60_000);
    expect(d.dropped).toBe(true);
  });

  it('an old app, noise and floods', () => {
    const c = new Cloud();
    c.say('o', hello(1, ARENA.version + 1));
    expect(c.last('o', 'err')?.code).toBe('old');
    for (const [i, x] of ['', '{', '[]', 'null', '5', '{"t":"act","n":0}', '{"t":"hello"}', 'x'.repeat(5000), JSON.stringify({ t: 'hello', v: 1, key: 'zz', card: {} })].entries()) {
      c.say(`n${i}`, x);
      expect(c.last(`n${i}`, 'err')?.code, x.slice(0, 30)).toBe('bad');
    }
    const s = started().c;
    for (let i = 0; i < 60; i++) s.room.message('a', JSON.stringify({ t: 'emote', e: 1 }));
    expect(s.inbox.get('a')!.find((m) => m.t === 'err')).toEqual({ t: 'err', code: 'busy' });
    expect(s.count('b', 'emote')).toBe(1);
    expect(s.saved!.chairs[0]!.here).toBe(false);
  });
});

describe('protocol', () => {
  it('reads codes as people type them, and only real ones', () => {
    expect(readCode(' ab c-9kz')).toBe('ABC9KZ');
    for (const bad of ['', 'ABC9K', 'ABC9KZZ', 'ABC0KZ', 'ABCIKZ', '../../x']) expect(readCode(bad)).toBeNull();
  });
  it('a card is numbers of the lists', () => {
    const ok = { t: 'hello', v: 1, key: key(5), card: { name: [0, 23], look: 6 } };
    expect(readToServer(JSON.stringify(ok))).toEqual(ok);
    for (const card of [{ name: ['a', 0], look: 0 }, { name: [0], look: 0 }, { name: [24, 0], look: 0 }, { name: [0, 0], look: NET.looks }, { name: [0, 0] }]) expect(readToServer(JSON.stringify({ ...ok, card }))).toBeNull();
  });
});

describe('lobby', () => {
  const make = (rooms: (string | null)[] = ['r1', 'r2']): { l: Lobby; got: Record<string, ToPhone[]>; shut: string[]; marks: Record<string, string | null> } => {
    const got: Record<string, ToPhone[]> = {};
    const shut: string[] = [];
    const marks: Record<string, string | null> = {};
    const l = new Lobby({ send: (c, m) => void (got[c] ??= []).push(m), close: (c) => void shut.push(c), mark: (c, k) => void (marks[c] = k), open: () => Promise.resolve(rooms.shift() ?? null) }, ARENA.version);
    return { l, got, shut, marks };
  };
  it('pairs the first two and nobody twice', async () => {
    const { l, got } = make();
    await l.message('a', JSON.stringify(hello(1)));
    expect(got.a).toEqual([{ t: 'queue', n: 1 }]);
    await Promise.all(['b', 'c', 'd'].map((c, i) => l.message(c, JSON.stringify(hello(i + 2)))));
    const ids = ['a', 'b', 'c', 'd'].map((c) => got[c]!.find((m) => m.t === 'go')).map((m) => (m?.t === 'go' ? m.id : ''));
    expect(ids).toEqual(['r1', 'r1', 'r2', 'r2']);
    expect(l.waiting).toBe(0);
  });
  it('nobody meets themselves, and whoever left does not wait', async () => {
    const { l, got } = make();
    await l.message('a', JSON.stringify(hello(1)));
    await l.message('a2', JSON.stringify(hello(1)));
    expect(got.a!.at(-1)).toEqual({ t: 'err', code: 'moved' });
    expect(l.waiting).toBe(1);
    l.closed('a2');
    await l.message('b', JSON.stringify(hello(2)));
    expect(got.b).toEqual([{ t: 'queue', n: 1 }]);
    await l.message('o', JSON.stringify(hello(3, 99)));
    expect(got.o).toEqual([{ t: 'err', code: 'old' }]);
  });
  it('says so when no room can be opened', async () => {
    const { l, got } = make([null]);
    await l.message('a', JSON.stringify(hello(1)));
    await l.message('b', JSON.stringify(hello(2)));
    expect(got.a!.at(-1)).toEqual({ t: 'err', code: 'busy' });
    expect(got.b!.at(-1)).toEqual({ t: 'err', code: 'busy' });
  });
});
