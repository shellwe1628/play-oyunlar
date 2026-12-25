import { createRng } from '@oyun/core/pure';
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOT_ELITE, BOT_REST, botStop, CAREFUL, playRun, STARTER, type Profile } from '../../src/sim/aimbot';
import { CARDS, type CardId } from '../../src/sim/cards';
import { CHAPTERS, chapterStart, ENDLESS_WAVE, levelOf, stageOf, STAGES } from '../../src/sim/chapters';
import { NO_META } from '../../src/sim/meta';
import { drawStops, eliteLevels, ROUTE, ROUTE_STAGES, routeAfter, routeMarks, stopParams, STOP_IDS, withElite, type StopId } from '../../src/sim/routes';
import type { Difficulty } from '../../src/sim/waves';
import { WEAPON_IDS } from '../../src/sim/weapons';
import {
  addExtraCard,
  advance,
  createWorld,
  jumpToWave,
  pickCard,
  pickRoute,
  reachedWave,
  reroll,
  revive,
  stagesCleared,
  summarize,
  takeEvents,
  type GameEvent,
  type World,
} from '../../src/sim/world';

function run(w: World, seconds: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    advance(w, 1 / 60);
    all.push(...takeEvents(w));
  }
  return all;
}

function of<T extends GameEvent['t']>(ev: GameEvent[], t: T): Extract<GameEvent, { t: T }>[] {
  return ev.filter((e) => e.t === t) as Extract<GameEvent, { t: T }>[];
}

const map = (seed: number, difficulty: Difficulty = 'hard'): World => createWorld({ seed, difficulty, routes: true });

/** Clears the wave being played (its archers just go) and steps to the card pick. */
function clearNow(w: World): GameEvent[] {
  const ev: GameEvent[] = [];
  for (let i = 0; i < 40 && w.phase === 'play'; i++) {
    for (const e of w.enemies) e.alive = false;
    ev.push(...run(w, 1 / 60));
  }
  for (let i = 0; i < 600 && w.phase === 'clear'; i++) ev.push(...run(w, 1 / 60));
  return ev;
}

/** A world standing at the fork after `wave`, with the wanted stops on offer. */
function atFork(seed: number, wave: number, offer: StopId[] = ['elite', 'chest', 'fight'], difficulty: Difficulty = 'hard'): World {
  const w = map(seed, difficulty);
  jumpToWave(w, wave);
  w.player.hp = w.player.maxHp;
  clearNow(w);
  expect(w.phase).toBe('cards');
  pickCard(w, 0);
  expect(w.phase).toBe('route');
  w.route!.offer = offer;
  takeEvents(w);
  return w;
}

const take = (w: World, stop: StopId): boolean => pickRoute(w, w.route!.offer.indexOf(stop));

/** every wave a fork leads to */
const FORKED = Array.from({ length: CHAPTERS }, (_, c) => ROUTE_STAGES.map((s) => chapterStart(c) + s)).flat();

describe('the map is opt-in', () => {
  it('no option, a mode or a daily modifier: no map, and pickRoute does nothing', () => {
    for (const w of [
      createWorld({ seed: 1, difficulty: 'hard' }),
      createWorld({ seed: 1 }),
      createWorld({ seed: 1, difficulty: 'hard', routes: true, mode: 'blitz' }),
      createWorld({ seed: 1, difficulty: 'hard', routes: true, mode: 'bossrush' }),
      createWorld({ seed: 1, difficulty: 'hard', routes: true, mod: 'wind' }),
    ]) {
      expect(w.route).toBeNull();
      expect(pickRoute(w, 0)).toBe(false);
    }
    const w = createWorld({ seed: 1, difficulty: 'hard' });
    jumpToWave(w, 2);
    clearNow(w);
    pickCard(w, 0);
    expect([w.phase, w.wave]).toEqual(['play', 3]);
  });

  it('always fighting is the same run, step for step, as one without the map', { timeout: 120_000 }, () => {
    for (const seed of [1, 2, 3]) {
      const trace = (routes: boolean) => {
        const out: string[] = [];
        let forks = 0;
        const fight = (w: World) => {
          forks += 1;
          return w.route!.offer.indexOf('fight');
        };
        const r = playRun(seed, createRng(40 + seed), CAREFUL, {
          difficulty: 'hard',
          wlevel: 8,
          maxTime: 150,
          ...(routes ? { routes: fight } : {}),
          events: (ev, w) => {
            for (const e of ev) {
              if (e.t === 'route' || e.t === 'stop') continue;
              const { stop: _stop, ...rest } = e as GameEvent & { stop?: StopId };
              out.push(JSON.stringify(rest));
            }
            out.push(`${w.time}|${w.player.hp}|${w.player.body.x[0]}|${w.enemies.map((e) => `${e.id}:${e.type}:${e.hp}:${e.body.x[0]}:${e.body.y[0]}`).join()}`);
          },
        });
        return { out, forks, r };
      };
      const off = trace(false);
      const on = trace(true);
      expect(on.forks).toBeGreaterThanOrEqual(2);
      expect(on.out.length).toBe(off.out.length);
      expect(on.out.findIndex((l, i) => l !== off.out[i])).toBe(-1);
      expect(on.r).toEqual(off.r);
    }
  });
});

describe('the fork', () => {
  it('opens after stages 2 and 5 of every chapter, after the card pick, never in endless', () => {
    const forks = Array.from({ length: ENDLESS_WAVE + 2 * STAGES }, (_, i) => i + 1).filter(routeAfter);
    expect(forks.length).toBe(2 * CHAPTERS);
    for (const wv of forks) expect(ROUTE_STAGES).toContain(stageOf(wv).stage);
    expect(Math.max(...forks)).toBeLessThan(ENDLESS_WAVE);
    // the stage after a fork is an ordinary one: no elite of its own, no boss
    for (const wv of FORKED) expect([4, STAGES]).not.toContain(stageOf(wv).stage);
  });

  it('two of the three stops and the fight; the world waits; the pick is announced and leads to the next wave', () => {
    const w = map(4);
    jumpToWave(w, 5);
    clearNow(w);
    expect(w.phase).toBe('cards');
    takeEvents(w);
    pickCard(w, 0);
    expect(w.phase).toBe('route');
    expect(w.wave).toBe(5);
    const offer = [...w.route!.offer];
    expect(offer.length).toBe(3);
    expect(offer[2]).toBe('fight');
    expect(offer).toEqual(STOP_IDS.filter((id) => offer.includes(id)));
    expect(of(takeEvents(w), 'route')).toEqual([{ t: 'route', wave: 6, chapter: 0, stage: 6, offer }]);
    // as in the card pick, the next wave already counts as reached
    expect(reachedWave(w)).toBe(6);
    expect(stagesCleared(w)).toBe(5);
    const hp = w.player.hp;
    run(w, 20);
    expect([w.phase, w.player.hp]).toEqual(['route', hp]);
    expect(pickCard(w, 0)).toBe(false);
    expect(pickRoute(w, 3)).toBe(false);
    expect(pickRoute(w, -1)).toBe(false);
    expect(w.phase).toBe('route');
    const stop = offer[1]!;
    expect(pickRoute(w, 1)).toBe(true);
    expect([w.phase, w.wave, w.route!.offer.length]).toEqual(['play', 6, 0]);
    const ev = takeEvents(w);
    expect(of(ev, 'stop')).toEqual([{ t: 'stop', stop, wave: 6, chapter: 0, stage: 6 }]);
    expect(of(ev, 'waveStart')[0]).toMatchObject({ wave: 6, stop });
    expect(pickRoute(w, 0)).toBe(false);
  });

  it('every stop is offered; in good health the rest is the rarer one, with the same draws from the stream', () => {
    const share = (health: number, id: StopId) => {
      const r = createRng(9);
      let n = 0;
      for (let i = 0; i < 3000; i++) if (drawStops(r, health).includes(id)) n++;
      return { share: n / 3000, state: r.getState() };
    };
    for (const id of ['elite', 'chest', 'rest'] as const) expect(share(0.5, id).share).toBeCloseTo(2 / 3, 1);
    expect(share(1, 'rest').share).toBeCloseTo(0.4, 1);
    expect(share(1, 'elite').share).toBeCloseTo(0.8, 1);
    expect(share(1, 'rest').state).toBe(share(0.5, 'rest').state);
  });

  it('no stop skips or repeats a wave, and the chapter, the best wave and the run chest count as ever', () => {
    for (const stop of STOP_IDS) {
      const w = atFork(6, 9, ['elite', 'rest', 'fight']);
      if (stop === 'chest') w.route!.offer = ['chest', 'rest', 'fight'];
      take(w, stop);
      expect([w.wave, w.chapter, w.stage]).toEqual([10, 1, 3]);
      expect(reachedWave(w)).toBe(10);
      expect(summarize(w).chapterStage[1]).toBe(3);
      while (w.phase !== 'cards') clearNow(w);
      expect(reachedWave(w)).toBe(11);
      while ((w.phase as string) === 'cards') pickCard(w, 0);
      expect([w.wave, w.phase]).toEqual([11, 'play']);
      expect(w.route!.now).toBeNull();
    }
  });

  it('a run with every card maxed still comes to its forks', () => {
    const w = map(3);
    for (const [id, c] of Object.entries(CARDS)) for (let i = 0; i < c.max; i++) w.cards.push(id as CardId);
    jumpToWave(w, 2);
    clearNow(w);
    expect(w.phase).toBe('route');
    take(w, 'fight');
    expect(w.wave).toBe(3);
  });

  it('the run remembers its stops for the progress track', () => {
    const w = atFork(5, 2);
    expect(routeMarks(w.route, 0)).toEqual([null, null, null, null, null, null, null]);
    take(w, 'chest');
    jumpToWave(w, 5);
    clearNow(w);
    pickCard(w, 0);
    take(w, 'fight');
    expect(w.route!.log).toEqual([
      { wave: 3, chapter: 0, stage: 3, stop: 'chest' },
      { wave: 6, chapter: 0, stage: 6, stop: 'fight' },
    ]);
    expect(routeMarks(w.route, 0)).toEqual([null, null, 'chest', null, null, 'fight', null]);
    expect(routeMarks(w.route, 1)).toEqual(Array(STAGES).fill(null));
    expect(routeMarks(null, 0)).toEqual(Array(STAGES).fill(null));
  });
});

describe('elite', () => {
  it('one archer comes as an elite, everyone a little stronger, the gold worth more', () => {
    for (const wave of FORKED) {
      const plain = atFork(7, wave - 1);
      take(plain, 'fight');
      const w = atFork(7, wave - 1);
      take(w, 'elite');
      expect(w.route!.now).toBe('elite');
      const c = stageOf(wave).chapter;
      expect(w.level).toBeCloseTo(levelOf(wave, 'hard') + eliteLevels(c), 9);
      expect(w.enemies.length).toBe(plain.enemies.length);
      expect(w.enemies.filter((e) => e.type === 'elite').length, `wave ${wave}`).toBe(1);
      expect(plain.enemies.some((e) => e.type === 'elite')).toBe(false);
      w.enemies.forEach((e, i) => expect(e.maxHp, `wave ${wave} archer ${i}`).toBeGreaterThan(plain.enemies[i]!.maxHp));
      expect(of(takeEvents(w), 'waveStart')[0]).toMatchObject({ elite: true, stop: 'elite' });
      const clear = (x: World) => of(clearNow(x), 'waveClear')[0]!.coins;
      expect(Math.abs(clear(w) - clear(plain) * ROUTE.eliteCoins), `wave ${wave}`).toBeLessThanOrEqual(1.2);
    }
    for (let c = 1; c < CHAPTERS; c++) expect(eliteLevels(c)).toBeGreaterThanOrEqual(eliteLevels(c - 1));
  });

  it('the elite takes the place of the nearest archer the stage can spare, and always somebody’s', () => {
    expect(withElite(['shield', 'archer', 'archer'], [300, 500, 200])).toEqual(['shield', 'archer', 'elite']);
    expect(withElite(['healer', 'archer', 'jumper'], [100, 500, 400])).toEqual(['healer', 'archer', 'elite']);
    expect(withElite(['turtle', 'healer'], [500, 300])).toEqual(['turtle', 'elite']);
  });

  it('clearing it gives two card picks, the second a fresh offer of three', () => {
    const w = atFork(8, 9);
    take(w, 'elite');
    clearNow(w);
    expect(w.phase).toBe('cards');
    addExtraCard(w);
    takeEvents(w);
    const held = w.cards.length;
    pickCard(w, 0);
    expect(w.phase).toBe('cards');
    expect([w.wave, w.offer.length, w.offerExtra]).toEqual([10, 3, false]);
    expect(of(takeEvents(w), 'cards')).toEqual([{ t: 'cards', treasure: false, extra: true }]);
    pickCard(w, 0);
    expect([w.phase, w.wave, w.cards.length]).toEqual(['play', 11, held + 2]);
    clearNow(w);
    pickCard(w, 0);
    expect(w.wave).toBe(12);
  });
});

describe('chest', () => {
  it('one archer more and two treasure chests in reach on every stage a fork leads to; the wave waits for the extra archer', () => {
    for (const difficulty of ['hard', 'classic'] as const) {
      for (const wave of FORKED) {
        const at = `${difficulty} wave ${wave}`;
        const offer: StopId[] = ['chest', 'rest', 'fight'];
        const plain = atFork(9, wave - 1, offer, difficulty);
        take(plain, 'fight');
        const own = plain.props.filter((p) => p.active && p.kind === 'chest').length;
        const w = atFork(9, wave - 1, offer, difficulty);
        take(w, 'chest');
        const n = plain.enemies.length;
        expect(w.enemies.length + w.route!.reserve, at).toBe(n + ROUTE.chestArchers);
        // the stage itself is the same one
        expect(w.enemies.slice(0, n).map((e) => e.type), at).toEqual(plain.enemies.map((e) => e.type));
        const chests = w.props.filter((p) => p.active && p.kind === 'chest');
        expect(chests.length, at).toBe(own + ROUTE.chests);
        expect(new Set(chests.map((p) => `${p.x},${p.pivotY}`)).size, at).toBe(chests.length);
        for (const p of chests) expect(p.pivotY - p.w, at).toBeGreaterThan(w.ceiling);
        expect(w.objective === null ? plain.objective : w.objective.limit, at).toBe(w.objective === null ? null : plain.objective!.limit + 5);
        if (w.route!.reserve === 0) continue;
        // a full field: the first fall makes room for the archer still to come
        run(w, 1);
        expect(w.enemies.length, at).toBe(n);
        const free = w.enemies[0]!.ledge;
        w.enemies[0]!.alive = false;
        const ev = run(w, 1.5);
        const e = w.enemies[n]!;
        expect(of(ev, 'reinforce'), at).toHaveLength(1);
        expect([e.type, e.ledge, e.alive, w.route!.reserve], at).toEqual(['archer', free, true, 0]);
        expect(e.brain, at).not.toBe('spawn');
      }
    }
  });

  it('a whole field falling at once does not end the wave before the extra archer came', () => {
    // chapter 2, stage 6: four archers on four ledges
    const w = atFork(9, 12, ['chest', 'rest', 'fight']);
    take(w, 'chest');
    run(w, 1);
    expect(w.route!.reserve).toBe(1);
    for (const e of w.enemies) e.alive = false;
    run(w, 1);
    expect(w.phase).toBe('play');
    expect(w.enemies.filter((e) => e.alive).length).toBe(1);
    w.enemies[w.enemies.length - 1]!.alive = false;
    run(w, 0.1);
    expect(w.phase).toBe('clear');
  });
});

describe('rest', () => {
  it('gives health back at once; the next offer, and only that one, has two cards', () => {
    const w = atFork(10, 2, ['elite', 'rest', 'fight']);
    w.player.hp = 20;
    take(w, 'rest');
    expect(w.player.hp).toBe(20 + Math.round(w.player.maxHp * ROUTE.restHeal));
    expect(of(takeEvents(w), 'heal')[0]?.amount).toBe(Math.round(w.player.maxHp * ROUTE.restHeal));
    const ev = clearNow(w);
    expect(of(ev, 'cards')).toEqual([{ t: 'cards', treasure: false, lean: true }]);
    expect(w.offer.length).toBe(2);
    // a reroll and the rewarded card work on the short offer
    expect(reroll(w)).toBe(true);
    expect(w.offer.length).toBe(2);
    expect(addExtraCard(w)).toBe(true);
    expect(w.offer.length).toBe(3);
    pickCard(w, 0);
    clearNow(w);
    expect(w.offer.length).toBe(3);
  });

  it('never above the health bar', () => {
    const w = atFork(10, 2, ['elite', 'rest', 'fight']);
    take(w, 'rest');
    expect(w.player.hp).toBe(w.player.maxHp);
  });
});

describe('a revive on a chosen stage', () => {
  it('keeps the stop and what it still owes', () => {
    const w = atFork(11, 12, ['elite', 'chest', 'fight']);
    take(w, 'elite');
    w.player.hp = 0.01;
    for (let i = 0; i < 90 * 60 && w.phase !== 'over'; i++) run(w, 1 / 60);
    expect(w.phase).toBe('over');
    expect(revive(w)).toBe(true);
    expect(w.route!.now).toBe('elite');
    w.player.hp = w.player.maxHp;
    clearNow(w);
    expect(w.phase).toBe('cards');
    pickCard(w, 0);
    expect(w.phase).toBe('cards');
  });
});

describe('the texts’ numbers', () => {
  it('come from the rules', () => {
    expect(stopParams('elite')).toEqual({ cards: ROUTE.eliteCards, gold: Math.round((ROUTE.eliteCoins - 1) * 100) });
    expect(stopParams('chest')).toEqual({ archers: ROUTE.chestArchers, chests: ROUTE.chests });
    expect(stopParams('rest')).toEqual({ heal: ROUTE.restHeal * 100, cards: ROUTE.restCards });
    expect(stopParams('fight')).toEqual({});
  });
});

describe('the scripted player’s choice', () => {
  it('hurt it rests, in good health it dares the elite, else the chest; the fight when its wish is not there', () => {
    const choice = (health: number, offer: StopId[]) => {
      const w = map(1);
      w.route!.offer = offer;
      w.player.hp = w.player.maxHp * health;
      return offer[botStop(w)];
    };
    const [low, mid, high] = [BOT_REST - 0.1, (BOT_REST + BOT_ELITE) / 2, 1];
    expect(choice(low, ['elite', 'rest', 'fight'])).toBe('rest');
    expect(choice(low, ['elite', 'chest', 'fight'])).toBe('fight');
    expect(choice(mid, ['elite', 'chest', 'fight'])).toBe('chest');
    expect(choice(mid, ['elite', 'rest', 'fight'])).toBe('rest');
    expect(choice(high, ['elite', 'chest', 'fight'])).toBe('elite');
    expect(choice(high, ['chest', 'rest', 'fight'])).toBe('chest');
  });
});

describe('every stop can be played through', () => {
  it('a player kept alive clears each chapter by each stop, no stage gets stuck', { timeout: 300_000 }, () => {
    for (const stop of ['elite', 'chest', 'rest'] as const) {
      for (let c = 0; c < CHAPTERS; c++) {
        const until = chapterStart(c) + STAGES - 1;
        const r = playRun(20 + c, createRng(700 + c), CAREFUL, {
          difficulty: 'hard',
          meta: { ...NO_META, wlevel: 14 },
          startChapter: c,
          untilWave: until,
          god: true,
          maxTime: 500,
          routes: (w) => {
            w.route!.offer = [stop, 'fight'];
            return 0;
          },
        });
        expect(r.reached, `${stop} chapter ${c + 1}`).toBeGreaterThanOrEqual(until);
      }
    }
  });
});

describe('balance: a fork is a choice, not a gift and not a trap', () => {
  const note = (line: string) => {
    if (process.env.OKCU_BALANCE) appendFileSync(process.env.OKCU_BALANCE, `${line}\n`);
  };
  /** `stop` where it is offered, else the fight; null: `botStop` */
  const always = (stop: StopId) => (w: World) => {
    const i = w.route!.offer.indexOf(stop);
    return i >= 0 ? i : w.route!.offer.indexOf('fight');
  };
  const play = (name: string, p: Profile, wlevel: number, seeds: number, stop: StopId | null) => {
    let reached = 0;
    let coins = 0;
    let time = 0;
    for (let s = 1; s <= seeds; s++) {
      const r = playRun(s, createRng(9000 + s), p, { difficulty: 'hard', meta: { ...NO_META, wlevel }, maxTime: 900, routes: stop ? always(stop) : true });
      reached += r.reached / seeds;
      coins += r.coins;
      time += r.time;
    }
    const perMin = (60 * coins) / time;
    note(`routes ${name} L${wlevel} ${stop ?? 'rule'}: reached ${reached.toFixed(1)}, ${perMin.toFixed(0)} coins/min`);
    return { reached, perMin };
  };

  it('choosing by health gets about as far as always fighting, and earns more', { timeout: 600_000 }, () => {
    for (const [name, p, wlevel, seeds] of [['careful', CAREFUL, 1, 32], ['careful', CAREFUL, 6, 32], ['starter', STARTER, 6, 48]] as const) {
      const fight = play(name, p, wlevel, seeds, 'fight');
      const rule = play(name, p, wlevel, seeds, null);
      const at = `${name} L${wlevel}: ${rule.reached.toFixed(1)} vs ${fight.reached.toFixed(1)}`;
      expect(rule.reached / fight.reached, at).toBeGreaterThanOrEqual(0.8);
      expect(rule.reached / fight.reached, at).toBeLessThanOrEqual(1.2);
      expect(rule.perMin / fight.perMin, at).toBeGreaterThanOrEqual(1);
      expect(rule.perMin / fight.perMin, at).toBeLessThanOrEqual(1.5);
    }
  });

  it('a new player still clears chapter 1 with any weapon (the balance target without the map)', { timeout: 300_000 }, () => {
    for (const weapon of WEAPON_IDS) {
      const reached = Array.from({ length: 8 }, (_, i) => playRun(i + 1, createRng(1001 + i), CAREFUL, { difficulty: 'hard', meta: { ...NO_META, weapon }, untilWave: chapterStart(1), routes: true }).reached);
      note(`routes ch1 ${weapon} L1 ${JSON.stringify(reached)}`);
      expect(reached.filter((r) => r >= chapterStart(1)).length, `${weapon}: ${reached.join(',')}`).toBeGreaterThanOrEqual(6);
    }
  });

  it('no single stop, taken every time, is the answer or a mistake', { timeout: 600_000 }, () => {
    const fight = play('careful', CAREFUL, 3, 32, 'fight');
    for (const stop of ['elite', 'chest', 'rest'] as const) {
      const r = play('careful', CAREFUL, 3, 32, stop);
      const at = `${stop}: ${r.reached.toFixed(1)} vs ${fight.reached.toFixed(1)}`;
      expect(r.reached / fight.reached, at).toBeGreaterThanOrEqual(0.75);
      expect(r.reached / fight.reached, at).toBeLessThanOrEqual(1.25);
    }
  });
});
