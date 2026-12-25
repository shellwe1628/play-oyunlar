import { createRng } from '@oyun/core/pure';
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARELESS, planDuelShot, STARTER, type Profile } from '../../src/sim/aimbot';
import { DUEL_RIVALS, freshArsenal, freshDuelSave, repairArsenal, repairDuelSave } from '../../src/sim/arsenal';
import { arenaPaid, beginDuel, DUEL, DUEL_PAID_PER_DAY, duelArcher, duelCanAim, duelCanShoot, duelPaidLeft, finishArena, finishDuel, groundFor, human, nextRival, ownAngle, rivalOpen, RIVALS, skipDuel, type DuelOptions, type Side } from '../../src/sim/duel';
import { freshSave, NO_META, type SaveData } from '../../src/sim/meta';
import { progressScore } from '../../src/sim/progress';
import { repairSave } from '../../src/save';
import { advance, aimAt, canShoot, createWorld, effectiveAngle, playerOrigin, shoot, takeEvents, type GameEvent, type World } from '../../src/sim/world';

/** The duel (sim/duel.ts): its rules, its fairness, the computer's rivals and what it leaves in the save. */
const note = (line: string): void => {
  if (process.env.OKCU_BALANCE) appendFileSync(process.env.OKCU_BALANCE, `${line}\n`);
};
const DAY = '2026-12-20';
const NEXT = '2026-12-21';
/** a player who takes care, and one who does not */
const GOOD: Profile = { ...STARTER, angleError: 0.06, powerError: 0.1 };
const WILD: Profile = { ...CARELESS, angleError: 0.14, powerError: 0.3 };

const duel = (seed: number, o: DuelOptions = { kind: 'two' }): World => createWorld({ seed, meta: { ...NO_META }, difficulty: 'hard', duel: o });

function step(w: World, seconds: number, out: GameEvent[] = []): GameEvent[] {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
    advance(w, 1 / 60);
    out.push(...takeEvents(w));
  }
  return out;
}
/** on to the next moment a person may shoot (or the end) */
function toAim(w: World, out: GameEvent[] = []): GameEvent[] {
  for (let i = 0; i < 60 * 60 && !duelCanShoot(w) && w.phase !== 'over'; i++) step(w, 1 / 60, out);
  return out;
}
/** an arrow into the ground at the shooter's feet: a turn spent on nothing */
function waste(w: World): void {
  const right = w.duel!.side === 1;
  expect(shoot(w, right ? Math.PI - 0.9 : 0.9, 0)).toBe(true);
}
const PERFECT: Profile = { ...STARTER, heads: false, angleError: 0, powerError: 0 };
const hitShot = (w: World): void => {
  const s = planDuelShot(w, createRng(1), PERFECT);
  expect(shoot(w, s.angle, s.power)).toBe(true);
};

interface Round {
  first: Side;
  winner: Side;
  time: number;
  golden: boolean;
}
/** a whole match by scripted hands (`b` a number: against that rival), `think` seconds before each shot */
function match(seed: number, a: Profile, b: Profile | number, think = 2.5): { w: World; rounds: Round[] } {
  const w = duel(seed, typeof b === 'number' ? { kind: 'rival', rival: b } : { kind: 'two' });
  const rng = createRng(seed ^ 0x5bd1);
  const rounds: Round[] = [];
  let began = 0;
  let wait = think;
  for (let i = 0; i < 60 * 600 && w.phase !== 'over'; i++) {
    const d = w.duel!;
    if (duelCanShoot(w)) {
      wait -= 1 / 60;
      if (wait <= 0) {
        const s = planDuelShot(w, rng, d.side === 0 ? a : (b as Profile));
        shoot(w, s.angle, s.power);
        wait = think;
      }
    }
    advance(w, 1 / 60);
    for (const e of takeEvents(w)) {
      if (e.t === 'duelRound') began = w.time;
      if (e.t === 'duelDown') rounds.push({ first: d.first, winner: e.winner, time: w.time - began, golden: d.golden });
    }
  }
  expect(w.phase).toBe('over');
  return { w, rounds };
}

describe('duel rules', () => {
  it('waits in the lobby until it is begun, then intro, round, turn, aim', () => {
    const w = duel(3, { kind: 'rival', rival: 0, lobby: true });
    step(w, 5);
    expect(w.duel!.stage).toBe('lobby');
    expect(canShoot(w)).toBe(false);
    expect(skipDuel(w)).toBe(false);
    expect(beginDuel(w)).toBe(true);
    expect(beginDuel(w)).toBe(false);
    expect(w.duel!.stage).toBe('intro');
    expect(skipDuel(w)).toBe(true);
    expect(w.duel!.stage).toBe('round');
    const ev = toAim(w);
    expect(ev.filter((e) => e.t === 'duelTurn')).toHaveLength(1);
    expect(w.duel!.stage).toBe('aim');
    // the player opens against the computer
    expect(w.duel!.side).toBe(0);
  });

  it('gives one shot a turn and the turn to the other side after it', () => {
    const w = duel(4);
    toAim(w);
    const first = w.duel!.side;
    waste(w);
    expect(canShoot(w)).toBe(false);
    expect(shoot(w, -0.6, 0.5)).toBe(false);
    toAim(w);
    expect(w.duel!.side).toBe(first === 0 ? 1 : 0);
    expect(w.duel!.shots[first]).toBe(1);
  });

  it('has the same archer, bow and damage on both sides', () => {
    const w = duel(5, { kind: 'rival', rival: 4 });
    const [a, b] = [duelArcher(w, 0), duelArcher(w, 1)];
    expect([a.hp, a.maxHp, a.scale]).toEqual([b.hp, b.maxHp, b.scale]);
    expect(w.meta).toEqual(NO_META);
    // a head and anything else, or three hits on the body, are a knockout; no single arrow is
    expect(DUEL.damage.head).toBeLessThan(DUEL.hp);
    expect(DUEL.damage.head + DUEL.damage.leg).toBeGreaterThanOrEqual(DUEL.hp);
    expect(DUEL.damage.body * 2).toBeLessThan(DUEL.hp);
    expect(DUEL.damage.body * 3).toBeGreaterThanOrEqual(DUEL.hp);
  });

  it('aims the right archer as the mirror image of the left one', () => {
    // two worlds alike but for who shoots: the mirrored pull gives the mirrored string, limits included
    let left: World | null = null;
    let right: World | null = null;
    for (let s = 1; s < 60 && !(left && right); s++) {
      const w = duel(s);
      toAim(w);
      if (w.duel!.side === 0) left ??= w;
      else right ??= w;
    }
    for (const own of [-2.4, -1.2, -0.5, 0, 0.6, 1.4]) {
      aimAt(left!, own, 0.6);
      aimAt(right!, Math.PI - own, 0.6);
      expect(ownAngle(duelArcher(right!, 1), duelArcher(right!, 1).aim)).toBeCloseTo(ownAngle(duelArcher(left!, 0), duelArcher(left!, 0).aim), 9);
      expect(duelArcher(right!, 1).draw).toBe(duelArcher(left!, 0).draw);
      const a = playerOrigin(left!, effectiveAngle(left!, own));
      const b = playerOrigin(right!, effectiveAngle(right!, Math.PI - own));
      expect(b.x - duelArcher(right!, 1).stanceX).toBeCloseTo(-(a.x - duelArcher(left!, 0).stanceX), 6);
    }
  });

  it('never lets a person aim for the computer', () => {
    const w = duel(6, { kind: 'rival', rival: 0 });
    toAim(w);
    waste(w);
    for (let i = 0; i < 600 && !(w.duel!.side === 1 && w.duel!.stage === 'aim'); i++) step(w, 1 / 60);
    expect(human(w.duel!, 1)).toBe(false);
    expect(duelCanAim(w)).toBe(false);
    expect(shoot(w, -2.5, 0.5)).toBe(false);
  });

  it('takes the shot from a side that lets the clock run out', () => {
    const w = duel(7);
    toAim(w);
    const side = w.duel!.side;
    const ev = step(w, DUEL.clock + 0.1);
    expect(ev.filter((e) => e.t === 'duelLate')).toEqual([{ t: 'duelLate', side }]);
    toAim(w);
    expect(w.duel!.side).not.toBe(side);
  });

  it('ends every round: golden arrow after three shots each, the islands close in, then points', () => {
    const w = duel(8);
    const ev: GameEvent[] = [];
    let shots = 0;
    let gap = Infinity;
    while (w.duel!.round === 0 && w.duel!.roundWinner < 0 && shots < 60) {
      toAim(w, ev);
      if (w.duel!.roundWinner >= 0) break;
      if (w.duel!.golden) {
        const g = w.enemies[0]!.anchorX - w.player.anchorX;
        expect(g).toBeLessThan(gap);
        gap = Math.min(gap, g + 0.01);
        if (g <= DUEL.nearest + 1) gap = Infinity;
      }
      waste(w);
      shots += 1;
      for (let i = 0; i < 60 * 8 && !duelCanShoot(w) && w.duel!.roundWinner < 0; i++) step(w, 1 / 60, ev);
    }
    expect(shots).toBe(DUEL.shots * 2 + DUEL.golden * 2);
    expect(ev.filter((e) => e.t === 'duelGolden')).toHaveLength(1);
    // nobody was hit: the round goes to the one who had not opened it
    const down = ev.find((e) => e.t === 'duelDown');
    expect(down).toMatchObject({ cause: 'points', winner: w.duel!.first === 0 ? 1 : 0 });
  });

  it('makes any hit of the golden arrow a knockout', () => {
    const w = duel(9);
    toAim(w);
    while (!w.duel!.golden) {
      waste(w);
      toAim(w);
    }
    const side = w.duel!.side;
    hitShot(w);
    const ev = step(w, 3);
    expect(ev.some((e) => e.t === 'hit' && e.ko)).toBe(true);
    expect(w.duel!.roundWinner === side || w.duel!.wins[side] === 1).toBe(true);
  });

  it('weakens the first arrow of a round, and only that one', () => {
    const w = duel(10);
    toAim(w);
    hitShot(w);
    const one = step(w, 2.2).find((e) => e.t === 'hit');
    toAim(w);
    hitShot(w);
    const two = step(w, 2.2).find((e) => e.t === 'hit');
    if (one?.t !== 'hit' || two?.t !== 'hit') throw new Error('a perfect shot missed');
    expect(one.dmg).toBe(Math.round(DUEL.damage[one.part] * DUEL.opening));
    expect(two.dmg).toBe(DUEL.damage[two.part]);
  });

  it('is won by two rounds; the opener changes for round two', () => {
    for (let s = 20; s < 30; s++) {
      const { w, rounds } = match(s, GOOD, GOOD);
      const d = w.duel!;
      expect(Math.max(...d.wins)).toBe(DUEL.wins);
      expect(d.wins[d.winner as Side]).toBe(DUEL.wins);
      expect(rounds.length).toBe(d.wins[0] + d.wins[1]);
      expect(rounds[0]!.first).toBe(d.starter);
      expect(rounds[1]!.first).not.toBe(d.starter);
    }
  });

  it('varies the ground: an open field first, something new every round, inside the picture', () => {
    const seen = new Set<string>();
    for (let s = 1; s <= 60; s++) {
      const rng = createRng(s);
      for (let r = 0; r < 3; r++) {
        const g = groundFor(rng, r);
        seen.add(g.id);
        expect(g.id === 'open').toBe(r === 0);
        expect(DUEL.leftX + g.dist + 78).toBeLessThanOrEqual(960);
        expect(g.id === 'wind' || g.id === 'storm').toBe(g.wind !== 0);
      }
    }
    expect(seen.size).toBe(7);
  });

  it('plays the same match again from the same seed', () => {
    const a = match(41, GOOD, 2);
    const b = match(41, GOOD, 2);
    expect(b.rounds).toEqual(a.rounds);
    expect(b.w.time).toBe(a.w.time);
  });

  it('leaves every other world without a duel', () => {
    const w = createWorld({ seed: 3, difficulty: 'hard' });
    expect(w.duel).toBeNull();
    expect(beginDuel(w)).toBe(false);
    expect(skipDuel(w)).toBe(false);
  });
});

describe('duel fairness and rivals (scripted players)', { timeout: 300_000 }, () => {
  it('gives whoever begins the match no edge, and keeps rounds short', () => {
    for (const [name, p] of [['careful', GOOD], ['careless', WILD]] as const) {
      const N = 120;
      let starter = 0;
      let left = 0;
      let first = 0;
      const rounds: Round[] = [];
      for (let s = 1; s <= N; s++) {
        const m = match(s, p, p);
        if (m.w.duel!.winner === m.w.duel!.starter) starter += 1;
        if (m.w.duel!.winner === 0) left += 1;
        rounds.push(...m.rounds);
      }
      for (const r of rounds) if (r.first === r.winner) first += 1;
      const times = rounds.map((r) => r.time).sort((a, b) => a - b);
      const mean = times.reduce((a, b) => a + b, 0) / times.length;
      note(`duel ${name} mirror: starter wins ${starter}/${N}, left ${left}/${N}, first shooter ${first}/${rounds.length} rounds, round ${mean.toFixed(1)} s, max ${times[times.length - 1]!.toFixed(0)} s, golden ${rounds.filter((r) => r.golden).length}`);
      // (three standard deviations of a fair coin at this N are 14 points)
      expect(Math.abs(starter / N - 0.5)).toBeLessThan(0.14);
      expect(Math.abs(left / N - 0.5)).toBeLessThan(0.14);
      expect(first / rounds.length).toBeGreaterThan(0.38);
      expect(first / rounds.length).toBeLessThan(0.72);
      expect(mean).toBeGreaterThan(12);
      expect(mean).toBeLessThan(35);
      expect(times[times.length - 1]).toBeLessThan(90);
    }
  });

  it('has rivals of rising skill, each to be beaten by a careful player, the last hard for a careless one', () => {
    const N = 50;
    const rate = (p: Profile, r: number): number => {
      let n = 0;
      for (let s = 1; s <= N; s++) if (match(s, p, r).w.duel!.winner === 0) n += 1;
      return n / N;
    };
    const good = RIVALS.map((_, r) => rate(GOOD, r));
    const wild = RIVALS.map((_, r) => rate(WILD, r));
    note(`duel rivals careful ${good.join(' ')} careless ${wild.join(' ')}`);
    expect(good[0]).toBeGreaterThan(0.9);
    expect(wild[0]).toBeGreaterThan(0.65);
    expect(good[4]).toBeGreaterThan(0.5);
    expect(good[4]).toBeLessThan(0.85);
    expect(wild[4]).toBeLessThan(0.4);
    expect(wild[4]).toBeGreaterThan(0.08);
    // (neighbours may swap by chance at this N; two steps apart may not)
    for (let r = 0; r + 2 < RIVALS.length; r++) {
      expect(good[r + 2]!).toBeLessThan(good[r]!);
      expect(wild[r + 2]!).toBeLessThan(wild[r]!);
    }
  });
});

describe('duel save', () => {
  /** a finished duel against `rival`, won by `winner` */
  const over = (rival: number, winner: Side, kind: 'rival' | 'two' = 'rival'): World => {
    const w = duel(1, kind === 'two' ? { kind } : { kind, rival });
    w.phase = 'over';
    w.duel!.winner = winner;
    w.duel!.wins = winner === 0 ? [2, 1] : [1, 2];
    return w;
  };
  const save = (): SaveData => freshSave();

  it('counts a win, pays the first three of a day, and gives a wooden chest once per rival', () => {
    const d = save();
    const coins = d.coins;
    expect([0, 1, 2, 3, 4].map((r) => rivalOpen(d.arsenal.duel, r))).toEqual([true, false, false, false, false]);
    const one = finishDuel(d, over(0, 0), DAY)!;
    expect(one).toMatchObject({ winner: 0, coins: RIVALS[0]!.coins, first: true, opened: 1 });
    expect(d.arsenal.duel.wins).toEqual([1, 0, 0, 0, 0]);
    expect(d.arsenal.chests).toEqual(['wood']);
    expect(rivalOpen(d.arsenal.duel, 1)).toBe(true);
    expect(nextRival(d.arsenal.duel)).toBe(1);
    for (let i = 1; i < DUEL_PAID_PER_DAY; i++) expect(finishDuel(d, over(0, 0), DAY)).toMatchObject({ coins: RIVALS[0]!.coins, first: false });
    expect(duelPaidLeft(d, DAY)).toBe(0);
    expect(finishDuel(d, over(0, 0), DAY)!.coins).toBe(0);
    expect(d.coins - coins).toBe(DUEL_PAID_PER_DAY * RIVALS[0]!.coins);
    expect(duelPaidLeft(d, NEXT)).toBe(DUEL_PAID_PER_DAY);
    // the clock set back does not pay again (shop.ts storedDayHolds)
    finishDuel(d, over(0, 0), NEXT);
    expect(duelPaidLeft(d, DAY)).toBeLessThan(DUEL_PAID_PER_DAY);
  });

  it('writes nothing for two players, a loss, a test run or a duel still going', () => {
    const d = save();
    const before = JSON.stringify(d);
    expect(finishDuel(d, over(0, 0, 'two'), DAY)).toMatchObject({ coins: 0, first: false, opened: -1 });
    expect(finishDuel(d, over(0, 1), DAY)).toMatchObject({ winner: 1, coins: 0 });
    expect(finishDuel(d, over(0, 0), DAY, false)).toMatchObject({ coins: RIVALS[0]!.coins, first: true });
    expect(finishDuel(d, duel(2), DAY)).toBeNull();
    expect(finishDuel(d, createWorld({ seed: 1 }), DAY)).toBeNull();
    expect(JSON.stringify(d)).toBe(before);
  });

  it('raises no record, chapter, rank or streak', () => {
    const d = save();
    const { coins: _c, arsenal: _a, ...rest } = structuredClone(d);
    const score = progressScore(d).total;
    finishDuel(d, over(0, 0), DAY);
    const { coins: _c2, arsenal: _a2, ...after } = structuredClone(d);
    expect(after).toEqual(rest);
    expect(progressScore(d).total).toBe(score);
  });

  it('repairs what an old or broken save holds', () => {
    expect(DUEL_RIVALS).toBe(RIVALS.length);
    expect(repairDuelSave(undefined)).toEqual(freshDuelSave());
    expect(repairDuelSave('x')).toEqual(freshDuelSave());
    expect(repairDuelSave({ wins: [3, -1, 'a', 2.9, NaN, 7], day: 5, paid: 99 })).toMatchObject({ wins: [3, 0, 0, 0, 0], day: '' }); // (a gap ends the ladder)
    const good = { wins: [4, 2, 1, 0, 0], day: DAY, paid: 2, arena: 6 };
    expect(repairDuelSave(good)).toEqual(good);
    // (1.2 knew no arena)
    expect(repairDuelSave({ wins: [4, 2, 1, 0, 0], day: DAY, paid: 2 })).toEqual({ ...good, arena: 0 });
    expect(repairDuelSave({ ...good, arena: -3 }).arena).toBe(0);
    // a save from before the duel keeps everything and gets an empty ladder
    const old = structuredClone(freshSave()) as unknown as { arsenal: Record<string, unknown>; coins: number; best: number };
    old.coins = 777;
    old.best = 12;
    delete old.arsenal.duel;
    const fixed = repairSave(old as unknown as SaveData);
    expect(fixed.coins).toBe(777);
    expect(fixed.best).toBe(12);
    expect(fixed.arsenal.duel).toEqual(freshDuelSave());
    expect(repairArsenal(freshArsenal()).duel).toEqual(freshDuelSave());
  });

  it('an arena win is counted always and paid while the day still pays, together with the duel', () => {
    const save = freshSave();
    const from = save.coins;
    let paid = 0;
    while (arenaPaid(save, DAY, 10) > 0) {
      expect(finishArena(save, DAY, 10)).toBe(10);
      paid += 1;
      expect(paid).toBeLessThan(50);
    }
    expect(duelPaidLeft(save, DAY)).toBe(0);
    expect(finishArena(save, DAY, 10)).toBe(0);
    expect([save.coins - from, save.arsenal.duel.arena]).toEqual([paid * 10, paid + 1]);
    expect(finishArena(save, '2099-01-01', 60)).toBe(60);
  });
});
