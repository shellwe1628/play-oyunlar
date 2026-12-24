import { createRng } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { ARENA, BOTS, botAction, digest, newArena, play, readAction, SHOW, showTime, type Action, type ArenaState, type Side } from '../../src/sim/arena';
import { arenaAim, arenaMine, arenaPush, arenaWalk, ownMrad, worldAngle } from '../../src/sim/arenaplay';
import { duelArcher } from '../../src/sim/duel';
import { NO_META } from '../../src/sim/meta';
import { advance, createWorld, takeEvents, type GameEvent, type World } from '../../src/sim/world';

/** The arena on stage (sim/arenaplay.ts): it shows what the referee said, nothing else, and in time. */
const open = (seed: number, me: Side | -1 = -1, quick = false): World => createWorld({ seed, meta: { ...NO_META }, difficulty: 'hard', duel: { kind: 'arena', arena: { s: newArena(seed), me, quick } } });
function until(w: World, ok: () => boolean, out: GameEvent[] = [], max = 20): number {
  let t = 0;
  for (; t < max && !ok(); t += 1 / 60) {
    advance(w, 1 / 60);
    out.push(...takeEvents(w));
  }
  expect(ok(), `stuck in ${w.duel!.stage}`).toBe(true);
  return t;
}
const fighters = (s: ArenaState): number[] => s.f.map((f) => f.hp);

describe('arena on stage', () => {
  it('plays whole matches and ends where the referee ends', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const w = open(seed);
      const twin = newArena(seed);
      const rng = createRng(seed);
      const events: GameEvent[] = [];
      for (let n = 0; twin.winner < 0; n++) {
        until(w, () => w.duel!.stage === 'aim', events);
        // between turns the stage and the referee agree
        expect([w.player.hp, w.enemies[0]!.hp]).toEqual(fighters(twin));
        expect([w.player.anchorX, w.enemies[0]!.anchorX]).toEqual(twin.f.map((f) => f.x));
        expect(w.wind).toBe(twin.wind);
        const act: Action = n === 3 && seed % 5 === 0 ? { pass: true } : readAction(twin, botAction(twin, BOTS[2]!, rng))!;
        const res = play(twin, act);
        arenaPush(w, act);
        advance(w, 1 / 60);
        const took = until(w, () => w.duel!.stage === 'aim' || w.duel!.stage === 'down', events);
        // the server gives the phones this long
        expect(took).toBeLessThanOrEqual(showTime(res) + 0.1);
        expect(digest(w.duel!.arena!.s)).toBe(digest(twin));
      }
      until(w, () => w.phase === 'over', events);
      expect(w.duel!.winner).toBe(twin.winner);
      const loser = duelArcher(w, twin.winner === 0 ? 1 : 0);
      expect(loser.alive).toBe(twin.cause !== 'hp' && twin.cause !== 'fall');
      expect(events.filter((e) => e.t === 'duelDown')).toHaveLength(1);
      for (const a of [w.player, w.enemies[0]!]) for (let i = 0; i < a.body.n; i++) expect(Number.isFinite(a.body.x[i]! + a.body.y[i]!)).toBe(true);
    }
  });
  it('only this phone\'s archer, and only in its turn, can be moved and aimed', () => {
    const s = newArena(2);
    const me = s.side;
    const w = open(2, me);
    expect(arenaMine(w)).toBe(false);
    until(w, () => w.duel!.stage === 'aim');
    expect(arenaMine(w)).toBe(true);
    arenaAim(w, 700, 500);
    arenaWalk(w, 20);
    const a = duelArcher(w, me);
    expect(a.draw).toBe(0.5);
    expect(a.anchorX).toBe(s.f[me].x + 20);
    arenaPush(w, { a: 700, p: 500, m: 20, use: [] });
    expect(arenaMine(w)).toBe(false);
    until(w, () => w.duel!.side !== me && w.duel!.stage === 'aim');
    expect(arenaMine(w)).toBe(false);
    const foe = duelArcher(w, w.duel!.side);
    const was = foe.anchorX;
    arenaWalk(w, 30);
    expect(foe.anchorX).toBe(was);
  });
  it('a turn that is not allowed is not played', () => {
    const w = open(3, -1, true);
    until(w, () => w.duel!.stage === 'aim');
    const before = digest(w.duel!.arena!.s);
    arenaPush(w, { a: 700, p: 99999, m: 0, use: [] });
    advance(w, 0.5);
    expect(digest(w.duel!.arena!.s)).toBe(before);
    expect(w.duel!.stage).toBe('aim');
  });
  it('comes back into a running match with its health and places', () => {
    const s = newArena(8);
    for (let i = 0; i < 4 && s.winner < 0; i++) play(s, readAction(s, botAction(s, BOTS[3]!, createRng(i)))!);
    const w = createWorld({ seed: 8, meta: { ...NO_META }, difficulty: 'hard', duel: { kind: 'arena', arena: { s, me: 0, quick: true } } });
    expect([w.player.hp, w.enemies[0]!.hp]).toEqual(fighters(s));
    expect(w.duel!.stage).toBe('turn');
    expect(until(w, () => w.duel!.stage === 'aim')).toBeLessThan(SHOW.turn + 0.1);
  });
  it('angles go both ways', () => {
    for (const side of [0, 1] as const) for (let a = ARENA.aimMin; a <= ARENA.aimMax; a += 7) expect(ownMrad(side, worldAngle(side, a))).toBe(a);
  });
});
