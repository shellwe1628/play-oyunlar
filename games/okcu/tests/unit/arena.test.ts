import { createRng } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { ARENA, BOTS, botAction, canUse, digest, ENERGY, fly, forfeit, muzzle, newArena, play, POWERS, readAction, replay, sincos, solve, walkRange, type Action, type ArenaState, type BotSkill, type PowerId, type Side } from '../../src/sim/arena';

/** The online match (sim/arena.ts): exact, fair, and closed to made-up moves. */
function match(seed: number, a: BotSkill, b: BotSkill): { s: ArenaState; log: Action[] } {
  const s = newArena(seed);
  const rng = createRng(seed ^ 0x77);
  const log: Action[] = [];
  while (s.winner < 0) {
    const raw = botAction(s, s.side === 0 ? a : b, rng);
    const act = readAction(s, JSON.parse(JSON.stringify(raw)));
    expect(act, JSON.stringify(raw)).not.toBeNull();
    log.push(act!);
    play(s, act!);
    expect(log.length).toBeLessThan(120);
  }
  return { s, log };
}
const shot = (o: Partial<{ a: number; p: number; m: number; use: PowerId[] }> = {}): Action => ({ a: 1400, p: 0, m: 0, use: [], ...o });

describe('arena: exact', () => {
  it('its sine and cosine are right to 1e-14', () => {
    for (let i = ARENA.aimMin - 50; i <= ARENA.aimMax + 50; i++) {
      const [s, c] = sincos(i);
      expect(Math.abs(s - Math.sin(i / 1000))).toBeLessThan(1e-14);
      expect(Math.abs(c - Math.cos(i / 1000))).toBeLessThan(1e-14);
    }
  });
  it('uses no function an engine may round its own way', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../src/sim/arena.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    const used = new Set([...src.matchAll(/Math\.(\w+)/g)].map((m) => m[1]!));
    expect([...used].filter((f) => !['min', 'max', 'floor', 'round', 'abs', 'sqrt', 'imul'].includes(f))).toEqual([]);
    expect(src).not.toMatch(/\*\*|Date|Math\.random/);
  });
  it('a match is its seed and its moves', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { s, log } = match(seed, BOTS[2]!, BOTS[2]!);
      const again = replay(seed, JSON.parse(JSON.stringify(log)) as unknown[])!;
      expect(digest(again)).toBe(digest(s));
      expect(again).toEqual(s);
    }
  });
});

describe('arena: rules', () => {
  it('the two stand far apart on their islands, and every ground can be hit from both sides', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = newArena(seed);
      expect(s.f[1].x - s.f[0].x).toBeGreaterThanOrEqual(1080);
      for (const side of [0, 1] as Side[]) for (const wind of [-300, 0, 300]) {
        const c = { ...structuredClone(s), side, wind };
        expect(solve(c), `seed ${seed} side ${side} wind ${wind}`).not.toBeNull();
      }
    }
  });
  it('never hits its own archer or its own island on the way out', () => {
    const s = newArena(3);
    for (const side of [0, 1] as Side[]) for (let a = 0; a <= ARENA.aimMax; a += 50) {
      const m = muzzle(s, side, a);
      expect(m.y).toBeLessThan(s.ledges[side].y);
      expect(fly(s, side, a, 1000, 0).path.length).toBeGreaterThan(20);
    }
  });
  it('energy: the second to shoot starts with two more, both grow by two up to six', () => {
    const s = newArena(5);
    const a = s.side;
    const b = a === 0 ? 1 : 0;
    expect([s.f[a].energy, s.f[b].energy]).toEqual([...ENERGY.first]);
    const seen: number[] = [];
    for (let i = 0; i < 10; i++) {
      seen.push(s.f[s.side].energy);
      play(s, shot());
    }
    expect(seen).toEqual([1, 3, 3, 5, 5, 6, 6, 6, 6, 6]);
  });
  it('what each power-up does', () => {
    const base = (use: PowerId[], set: (s: ArenaState) => void = () => {}): { s: ArenaState; r: ReturnType<typeof play>; before: ArenaState } => {
      const s = newArena(11);
      s.rocks = [];
      s.wind = 0;
      s.shots = 1;
      s.f[s.side].energy = 6;
      s.f[s.side].rage = 100;
      s.offer = use.filter((x) => x !== 'comet');
      set(s);
      const before = structuredClone(s);
      const act = readAction(s, { ...solve(s, use)!, m: 0, use });
      return { s, r: play(s, act!), before };
    };
    const dmg = (x: { r: ReturnType<typeof play> }): number => x.r.flights.reduce((n, f) => n + f.dmg, 0);
    const plain = dmg(base([]));
    expect(plain).toBeGreaterThan(120);
    expect(dmg(base(['power']))).toBe(Math.floor(plain * 1.5));
    expect(base(['triple']).r.flights).toHaveLength(3);
    expect(dmg(base(['comet']))).toBe(Math.floor(plain * 1.8));
    expect(base(['comet']).s.f[newArena(11).side].rage).toBeLessThan(30);
    const bomb = base(['bomb']);
    expect(bomb.r.flights[0]!.blast).toBeGreaterThan(0);
    expect(dmg(bomb)).toBeGreaterThan(plain);
    const heal = base(['heal'], (s) => { s.f[s.side].hp = 500; });
    expect(heal.r.heal).toBe(170);
    const again = base(['again']);
    expect(again.s.side).toBe(again.before.side);
    expect(again.s.bonus).toBe(true);
    expect(walkRange(again.s)).toEqual([0, 0]);
    expect(canUse(again.s, [again.s.offer[0]!])).toBe(false);
    const ice = base(['ice']);
    expect(ice.s.f[ice.s.side].frozen).toBe(true);
    expect(walkRange(ice.s)).toEqual([0, 0]);
    expect(base(['calm'], (s) => { s.wind = 200; }).r.wind).toBe(0);
    const guard = base([], (s) => { s.f[s.side === 0 ? 1 : 0].shield = true; });
    expect(dmg(guard)).toBe(Math.floor(plain / 2));
    // a shield is up until its owner's next turn
    const up = base(['shield']);
    const owner = up.before.side;
    expect(up.s.f[owner].shield).toBe(true);
    play(up.s, shot());
    expect(up.s.f[owner].shield).toBe(true);
    play(up.s, shot());
    expect(up.s.f[owner].shield).toBe(false);
  });
  it('two turns passed in a row lose, one does not', () => {
    const s = newArena(9);
    const a = s.side;
    play(s, { pass: true });
    play(s, shot());
    play(s, shot());
    expect(s.f[a].missed).toBe(0);
    play(s, shot());
    play(s, { pass: true });
    play(s, shot());
    play(s, { pass: true });
    expect([s.winner, s.cause]).toEqual([a === 0 ? 1 : 0, 'missed']);
    expect(readAction(s, shot())).toBeNull();
  });
  it('a match that nobody can win ends by itself, and giving up ends it too', () => {
    const s = newArena(4);
    let n = 0;
    while (s.winner < 0) {
      play(s, shot());
      n++;
    }
    expect(n).toBe(ARENA.last);
    expect(s.cause).toBe('points');
    const t = newArena(4);
    forfeit(t, 1);
    expect([t.winner, t.cause]).toEqual([0, 'left']);
  });
  it('refuses made-up moves', () => {
    const s = newArena(21);
    const free = s.offer[0]!;
    const absent = POWERS.map((p) => p.id).find((id) => !s.offer.includes(id))!;
    const ok = { a: 700, p: 500, m: 0, use: [] };
    expect(readAction(s, ok)).toEqual(ok);
    for (const bad of [
      null, 5, 'x', [], {}, { ...ok, a: 1e9 }, { ...ok, a: 700.5 }, { ...ok, a: NaN }, { ...ok, a: '700' }, { ...ok, p: -1 }, { ...ok, p: 1001 }, { ...ok, p: Infinity },
      { ...ok, m: ARENA.walk + 1 }, { ...ok, m: -ARENA.walk - 1 }, { ...ok, use: 'power' }, { ...ok, use: [absent] }, { ...ok, use: ['comet'] }, { ...ok, use: [free, free] },
      { ...ok, use: ['constructor'] }, { ...ok, use: [{}] }, { ...ok, use: undefined }, { pass: 1 },
    ]) expect(readAction(s, bad), JSON.stringify(bad)).toBeNull();
    s.f[s.side].energy = 0;
    expect(readAction(s, { ...ok, use: [free] })).toBeNull();
    s.f[s.side].energy = 6;
    s.offer = ['triple', 'bomb', 'power', 'calm'];
    expect(readAction(s, { ...ok, use: ['triple', 'bomb'] })).toBeNull();
    expect(readAction(s, { ...ok, use: ['triple', 'power', 'calm'] })).not.toBeNull();
    // extra fields do not travel on
    expect(readAction(s, { ...ok, hp: 1, __proto__: { x: 1 } })).toEqual(ok);
  });
});

describe('arena: fair', () => {
  const N = 500;
  const run = (a: BotSkill, b: BotSkill): { left: number; first: number; turns: number; causes: Record<string, number> } => {
    let left = 0;
    let first = 0;
    let turns = 0;
    const causes: Record<string, number> = {};
    for (let seed = 1; seed <= N; seed++) {
      const { s } = match(seed * 7919, a, b);
      if (s.winner === 0) left++;
      if (s.winner === s.first) first++;
      turns += s.turn;
      causes[s.cause!] = (causes[s.cause!] ?? 0) + 1;
    }
    return { left: left / N, first: first / N, turns: turns / N, causes };
  };
  it('neither side of the field and neither place in the order decides', () => {
    for (const k of [1, 2]) {
      const r = run(BOTS[k]!, BOTS[k]!);
      if (process.env.ARENA_LOG) console.warn(k, r);
      expect(Math.abs(r.left - 0.5)).toBeLessThan(0.07);
      expect(Math.abs(r.first - 0.5)).toBeLessThan(0.08);
      expect(r.turns).toBeGreaterThan(7);
      expect(r.turns).toBeLessThan(26);
    }
  });
  it('the steadier hand wins, but not always', () => {
    const r = run(BOTS[2]!, BOTS[1]!);
    if (process.env.ARENA_LOG) console.warn('2 v 1', r);
    expect(r.left).toBeGreaterThan(0.6);
    expect(r.left).toBeLessThan(0.93);
  });
});
