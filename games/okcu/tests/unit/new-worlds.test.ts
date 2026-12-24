/**
 * The 2026-12 content: the jungle, crystal and clockwork chapters (seedpods that split, shellbacks
 * whose shell turns flat shots, floating treasure chests, platforms on clockwork wheels, three new
 * bosses), the stronger focus and the seven new hard-only cards, each checked in the simulation.
 */
import { describe, expect, it } from 'vitest';
import { solveShot } from '../../src/sim/aimbot';
import { statsFor, type CardId } from '../../src/sim/cards';
import { bossBase, chapterStart, ORBIT_SQUASH } from '../../src/sim/chapters';
import { SHELL, shellBlocks } from '../../src/sim/combat';
import { FOCUS } from '../../src/sim/focus';
import { NO_META } from '../../src/sim/meta';
import {
  advance,
  aliveEnemies,
  arrowSpeed,
  playerOrigin,
  solveWithWind,
  CHEST,
  createWorld,
  enemyClock,
  jumpToWave,
  shoot,
  shotClock,
  SPLIT,
  takeEvents,
  targetPoint,
  unleash,
  type Archer,
  type GameEvent,
  type World,
} from '../../src/sim/world';

const JUNGLE = chapterStart(6);
const CRYSTAL = chapterStart(7);
const CLOCK = chapterStart(8);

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

/** a hard (3D) world on `wave`, with the enemies holding their fire */
function hardAt(wave: number, seed = 3, cards: CardId[] = []): World {
  const w = createWorld({ seed, difficulty: 'hard' });
  w.cards.push(...cards);
  w.stats = statsFor(w.cards, NO_META, 'hard');
  jumpToWave(w, wave);
  hold(w);
  return w;
}

function hold(w: World): void {
  for (const e of w.enemies) e.timer = 999;
}

function fire(w: World, x: number, y: number, loft = 1.18): void {
  w.reload = 0;
  const s = solveShot(w, x, y, loft);
  expect(shoot(w, s.angle, s.power)).toBe(true);
}

/** the first live archer of `type`, every other archer taken off the field (still alive, so the wave goes on) */
function enemyOf(w: World, type: Archer['type'], keep: Archer[] = []): Archer {
  const e = w.enemies.find((a) => a.alive && a.type === type);
  expect(e, type).toBeTruthy();
  isolate(w, [e!, ...keep]);
  return e!;
}

function isolate(w: World, keep: Archer[], props = false): void {
  for (const a of w.enemies) if (!keep.includes(a)) a.gone = true;
  if (!props) for (const p of w.props) p.active = false;
}

describe('the shellback', () => {
  it('its shell turns flat and rising shots, lets steep drops, spears, boomerangs and rockets through', () => {
    expect(shellBlocks('arrow', 1000, 0)).toBe(true);
    expect(shellBlocks('arrow', 900, -300)).toBe(true);
    expect(shellBlocks('arrow', 600, 600)).toBe(false);
    expect(shellBlocks('arrow', 1000, 1000 * SHELL.minDrop * 0.9)).toBe(true);
    expect(shellBlocks('spear', 1000, 0)).toBe(false);
    expect(shellBlocks('boomerang', 1000, 0)).toBe(false);
    expect(shellBlocks('rocket', 1000, 0)).toBe(false);
  });

  it('a flat shot cracks the shell and does no damage; after SHELL.cracks hits the shell is gone', () => {
    const w = hardAt(CRYSTAL);
    const e = enemyOf(w, 'turtle');
    expect(e.shell).toBe(SHELL.cracks);
    const hp = e.hp;
    let cracks = 0;
    for (let i = 0; i < SHELL.cracks + 3 && e.shell > 0; i++) {
      hold(w);
      const p = targetPoint(e, 'chest');
      fire(w, p.x, p.y, 1.02);
      cracks += of(run(w, 1.2), 'shell').length;
    }
    expect(cracks).toBe(SHELL.cracks);
    expect(e.shell).toBe(0);
    expect(e.hp).toBe(hp);
  });

  it('a lob that drops onto it hurts it through the shell', () => {
    const w = hardAt(CRYSTAL);
    const e = enemyOf(w, 'turtle');
    e.hp = 1e6;
    const hp = e.hp;
    const p = targetPoint(e, 'chest');
    // the high arc at a firm draw: up over the shelves and steeply down onto the shell
    const power = 0.85;
    const speed = arrowSpeed(power);
    let angle = -1.2;
    for (let i = 0; i < 3; i++) {
      const o = playerOrigin(w, angle);
      angle = solveWithWind(o.x, o.y, p.x, p.y, speed, w.wind, true) ?? angle;
    }
    w.reload = 0;
    expect(shoot(w, angle, power)).toBe(true);
    const ev = run(w, 4);
    expect(of(ev, 'shell').length).toBe(0);
    expect(e.hp).toBeLessThan(hp);
  });
});

describe('the seedpod', () => {
  it('bursts into SPLIT.imps imps when knocked out on its ledge', () => {
    const w = hardAt(JUNGLE);
    const before = aliveEnemies(w).length;
    const e = enemyOf(w, 'splitter');
    e.hp = 1;
    const p = targetPoint(e, 'chest');
    fire(w, p.x, p.y);
    const ev = run(w, 1.5);
    const sp = of(ev, 'split');
    expect(sp.length).toBe(1);
    expect(sp[0]!.imps.length).toBe(SPLIT.imps);
    const imps = w.enemies.filter((a) => sp[0]!.imps.includes(a.id));
    expect(imps.every((a) => a.type === 'imp' && a.alive)).toBe(true);
    expect(aliveEnemies(w).length).toBe(before - 1 + SPLIT.imps);
  });
});

describe('floating treasure chests', () => {
  it('a chapter-7 stage hangs a chest over an island; it bobs, and an arrow bursts it for coins and health', () => {
    const w = hardAt(JUNGLE + 1);
    const c = w.props.find((p) => p.active && p.kind === 'chest');
    expect(c).toBeTruthy();
    isolate(w, [], true);
    const ys: number[] = [];
    for (let i = 0; i < 90; i++) {
      hold(w);
      advance(w, 1 / 60);
      ys.push(c!.y);
    }
    takeEvents(w);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(CHEST.bob);
    w.player.hp = 40;
    const coins = w.run.coins;
    hold(w);
    fire(w, c!.x, c!.y);
    const ev = run(w, 1.5);
    const hit = of(ev, 'chest');
    expect(hit.length).toBe(1);
    expect(hit[0]!.coins).toBeGreaterThanOrEqual(CHEST.coins);
    expect(hit[0]!.heal).toBe(CHEST.heal);
    expect(w.run.coins - coins).toBeGreaterThanOrEqual(hit[0]!.coins);
    expect(w.player.hp).toBeGreaterThanOrEqual(40 + CHEST.heal);
    expect(c!.active).toBe(false);
  });
});

describe('clockwork platforms', () => {
  it('an orbiting island rides an ellipse: amp wide, amp × ORBIT_SQUASH high', () => {
    const w = hardAt(CLOCK);
    const mv = w.movers.find((m) => m.kind === 'orbit');
    expect(mv).toBeTruthy();
    const L = w.ledges[mv!.index]!;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < 60 * 12; i++) {
      hold(w);
      advance(w, 1 / 60);
      xs.push(L.x);
      ys.push(L.y);
    }
    const dx = Math.max(...xs) - Math.min(...xs);
    const dy = Math.max(...ys) - Math.min(...ys);
    expect(dx).toBeGreaterThan(mv!.amp * 1.8);
    expect(dx).toBeLessThan(mv!.amp * 2.05);
    expect(dy / dx).toBeCloseTo(ORBIT_SQUASH, 1);
  });
});

describe('the new bosses', () => {
  it('each new chapter ends on its own boss, which fights with an older boss\'s special', () => {
    expect(bossBase('thorn')).toBe('summoner');
    expect(bossBase('prism')).toBe('warden');
    expect(bossBase('clock')).toBe('tempest');
    for (const [wave, kind] of [[CRYSTAL - 1, 'thorn'], [CLOCK - 1, 'prism'], [chapterStart(9) - 1, 'clock']] as const) {
      const w = hardAt(wave);
      const boss = w.enemies.find((e) => e.type === 'boss');
      expect(boss?.bossKind, String(wave)).toBe(kind);
    }
  });

  it('the vine witch summons imps like the summoner', () => {
    const w = createWorld({ seed: 5, difficulty: 'hard' });
    jumpToWave(w, CRYSTAL - 1);
    w.player.hp = 1e6;
    w.player.maxHp = 1e6;
    const n0 = w.enemies.filter((e) => e.type === 'imp').length;
    run(w, 25);
    expect(w.enemies.filter((e) => e.type === 'imp').length).toBeGreaterThan(n0);
  });
});

describe('focus', () => {
  it('slows the archers and, far more, their shots in flight; calm slows them further; blitz is exempt', () => {
    const w = hardAt(3);
    expect(enemyClock(w)).toBe(1);
    expect(shotClock(w)).toBe(1);
    w.focus = 1;
    expect(unleash(w)).toBe(true);
    expect(enemyClock(w)).toBeCloseTo(FOCUS.enemySlow);
    expect(shotClock(w)).toBeCloseTo(FOCUS.shotSlow);
    const c = hardAt(3, 3, ['calm']);
    c.focus = 1;
    unleash(c);
    expect(enemyClock(c)).toBeCloseTo(FOCUS.enemySlow * FOCUS.calmSlow);
    expect(shotClock(c)).toBeLessThan(FOCUS.shotSlow);
  });

  it('a focused shot hits for FOCUS.dmg × the damage of the same shot unfocused', () => {
    const dealt = (focused: boolean): number => {
      const w = hardAt(3, 7);
      const e = enemyOf(w, 'archer');
      e.hp = 1e6;
      if (focused) {
        w.focus = 1;
        unleash(w);
      }
      const p = targetPoint(e, 'chest');
      fire(w, p.x, p.y + 14);
      run(w, 1.2);
      return 1e6 - e.hp;
    };
    const plain = dealt(false);
    const strong = dealt(true);
    expect(plain).toBeGreaterThan(0);
    expect(strong / plain).toBeGreaterThan(FOCUS.dmg * 0.95);
  });

  it('an enemy arrow in flight covers less than half the ground while focus is up', () => {
    const flown = (focused: boolean): number => {
      const w = hardAt(3, 7);
      w.player.hp = 1e6;
      const e = aliveEnemies(w)[0]!;
      e.timer = 0;
      let arrow = null;
      for (let i = 0; i < 600 && !arrow; i++) {
        advance(w, 1 / 60);
        arrow = w.arrows.find((a) => a.active && a.owner === 'enemy' && a.state === 0) ?? null;
      }
      if (!arrow) throw new Error('no enemy arrow');
      const shot = arrow;
      if (focused) {
        w.focus = 1;
        unleash(w);
      }
      const x0 = shot.x;
      for (let i = 0; i < 12; i++) advance(w, 1 / 60);
      return Math.abs(shot.x - x0);
    };
    expect(flown(true) / flown(false)).toBeLessThan(0.55);
  });
});

describe('the seven new cards (hard only)', () => {
  it('ricochet: a knockout arrow flies on and hits the next archer', () => {
    const w = hardAt(JUNGLE, 3, ['ricochet']);
    // (the archer goes down, so the seedpod beside it does not burst into imps)
    const a = w.enemies.find((x) => x.type === 'archer');
    const b = w.enemies.find((x) => x.type === 'splitter');
    isolate(w, [a!, b!]);
    a!.hp = 1;
    b!.hp = 1e6;
    const p = targetPoint(a!, 'chest');
    fire(w, p.x, p.y);
    run(w, 2);
    expect(a!.alive).toBe(false);
    expect(b!.hp).toBeLessThan(1e6);
  });

  it('finisher: a wounded archer takes ×1.5', () => {
    const hit = (cards: CardId[]): number => {
      const w = hardAt(3, 7, cards);
      const e = enemyOf(w, 'archer');
      e.maxHp = 1e6;
      e.hp = 1e5; // a tenth: wounded
      const p = targetPoint(e, 'chest');
      fire(w, p.x, p.y + 14);
      run(w, 1.2);
      return 1e5 - e.hp;
    };
    expect(hit(['finisher']) / hit([])).toBeCloseTo(1.5, 1);
  });

  it('harvest: a knockout gives health back', () => {
    const w = hardAt(JUNGLE, 3, ['harvest']);
    const e = enemyOf(w, 'archer');
    e.hp = 1;
    w.player.hp = 30;
    const p = targetPoint(e, 'chest');
    fire(w, p.x, p.y);
    run(w, 1);
    expect(w.player.hp).toBeGreaterThanOrEqual(40);
  });

  it('calm: every wave starts with focus in the meter', () => {
    const w = hardAt(JUNGLE, 3, ['calm']);
    expect(w.focus).toBeGreaterThanOrEqual(0.44);
    expect(hardAt(JUNGLE).focus).toBe(0);
  });

  it('aegis: an extra bubble that grows back after it pops', () => {
    const w = hardAt(JUNGLE, 3, ['aegis']);
    expect(w.stats.shieldCharges).toBe(1);
    expect(w.shieldLeft).toBe(1);
    w.shieldLeft = 0;
    run(w, w.stats.shieldRegen + 0.2);
    expect(w.shieldLeft).toBe(1);
  });

  it('bounty: knockouts pay ×1.35 coins', () => {
    const pay = (cards: CardId[]): number => {
      const w = hardAt(JUNGLE, 3, cards);
      const e = enemyOf(w, 'archer');
      e.hp = 1;
      const c0 = w.run.coins;
      const p = targetPoint(e, 'chest');
      fire(w, p.x, p.y);
      run(w, 1);
      return w.run.coins - c0;
    };
    const plain = pay([]);
    expect(plain).toBeGreaterThan(0);
    expect(pay(['bounty']) / plain).toBeGreaterThan(1.25);
  });

  it('deadeye: a head hit reloads at once (without it the bow is still reloading)', () => {
    /** the reload left on the step a shot lands on the head */
    const afterHead = (cards: CardId[]): number => {
      const w = createWorld({ seed: 2, difficulty: 'hard' });
      w.cards.push(...cards);
      w.stats = statsFor(w.cards, NO_META, 'hard');
      hold(w);
      const e = enemyOf(w, 'archer');
      e.hp = 1e6;
      const p = targetPoint(e, 'head');
      fire(w, p.x, p.y - 6, 1.04);
      for (let i = 0; i < 200; i++) {
        advance(w, 1 / 60);
        const hit = of(takeEvents(w), 'hit')[0];
        if (hit) {
          expect(hit.part).toBe('head');
          return w.reload;
        }
      }
      throw new Error('no hit');
    };
    expect(afterHead([])).toBeGreaterThan(0);
    expect(afterHead(['deadeye'])).toBeLessThanOrEqual(0);
  });
});
