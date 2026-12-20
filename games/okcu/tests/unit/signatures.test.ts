import { describe, expect, it } from 'vitest';
import { createRng } from '@oyun/core/pure';
import { CARD_IDS, HARD_ONLY_CARDS, drawOffer, statsFor, type CardId } from '../../src/sim/cards';
import { NO_META } from '../../src/sim/meta';
import { AFFIX, CHAPTERS, ELITE_AFFIXES, ENDLESS_WAVE, STAGES, chapterStart, dangerOf, eliteAffixes, stageDef, stageEnemies } from '../../src/sim/chapters';
import { MASTERY_MAX, TRAIT, WEAPON_IDS, WEAPONS, traitStats } from '../../src/sim/weapons';
import { createWorld, shoot } from '../../src/sim/world';

const meta = (weapon: (typeof WEAPON_IDS)[number]) => ({ ...NO_META, weapon, wlevel: 1 });
const mastery = (n: number): CardId[] => Array<CardId>(n).fill('mastery');

describe('weapon signatures', () => {
  it('every weapon has its own trait', () => {
    const traits = WEAPON_IDS.map((id) => WEAPONS[id].trait);
    expect(new Set(traits).size).toBe(WEAPON_IDS.length);
  });

  it('mastery strengthens each signature step by step', () => {
    for (const id of WEAPON_IDS) {
      const a = JSON.stringify(traitStats(id, 0));
      const b = JSON.stringify(traitStats(id, 1));
      const c = JSON.stringify(traitStats(id, MASTERY_MAX));
      expect(b, id).not.toBe(a);
      expect(c, id).not.toBe(b);
    }
    expect(traitStats('bow', 0).twinEvery).toBe(TRAIT.twinEvery);
    expect(traitStats('bow', 2).twinEvery).toBe(TRAIT.twinEvery - 2);
    expect(traitStats('spear', 2).pierce).toBe(2);
    expect(traitStats('sling', 1).daze).toBeGreaterThan(TRAIT.daze);
  });

  it('hard stats carry each signature; classic stays neutral', () => {
    expect(statsFor([], meta('bow'), 'hard').twinEvery).toBe(TRAIT.twinEvery);
    expect(statsFor([], meta('sling'), 'hard').daze).toBe(TRAIT.daze);
    expect(statsFor([], meta('firework'), 'hard').blazeDps).toBe(TRAIT.blazeDps);
    expect(statsFor([], meta('boomerang'), 'hard').returnMul).toBe(1);
    expect(statsFor([], meta('crossbow'), 'hard').headMul).toBeCloseTo(TRAIT.crossbowHead, 9);
    const classic = statsFor([], meta('sling'));
    expect(classic.twinEvery).toBe(0);
    expect(classic.daze).toBe(0);
    expect(classic.blazeDps).toBe(0);
  });

  it('the mastery card counts only in hard', () => {
    expect(statsFor(mastery(2), meta('spear'), 'hard').pierce).toBe(statsFor([], meta('spear'), 'hard').pierce + 2);
    expect(statsFor(mastery(2), NO_META)).toEqual(statsFor([], NO_META));
  });

  it('classic never offers hard-only cards and draws exactly as before', () => {
    const rng = createRng(4);
    for (let i = 0; i < 400; i++) for (const c of drawOffer(rng, [], 4, Infinity)) expect(HARD_ONLY_CARDS).not.toContain(c);
    const seen = new Set<CardId>();
    const r2 = createRng(5);
    for (let i = 0; i < 400; i++) for (const c of drawOffer(r2, [], 4, Infinity, 'bow', true)) seen.add(c);
    expect(seen.has('mastery')).toBe(true);
    // hard-only cards sit at the end of CARD_IDS (classic's draws walk the same pool as before)
    expect(CARD_IDS.slice(CARD_IDS.indexOf('mastery'))).toEqual(HARD_ONLY_CARDS);
  });

  it('the bow fires a twin arrow on every n-th shot (hard only)', () => {
    const w = createWorld({ seed: 3, meta: meta('bow'), difficulty: 'hard' });
    const twins: number[] = [];
    for (let i = 1; i <= TRAIT.twinEvery * 2; i++) {
      w.reload = 0;
      w.player.draw = 0;
      if (!shoot(w, -0.3, 1)) continue;
      if (w.volleyQueue > 0) twins.push(w.run.shots);
      w.volleyQueue = 0;
    }
    expect(twins.length).toBeGreaterThan(0);
    for (const s of twins) expect(s % TRAIT.twinEvery).toBe(0);
    const c = createWorld({ seed: 3, meta: NO_META });
    for (let i = 0; i < TRAIT.twinEvery; i++) {
      c.reload = 0;
      shoot(c, -0.3, 1);
      expect(c.volleyQueue).toBe(0);
    }
  });
});

describe('escalating stages', () => {
  it('elite affixes grow through the chapters (hard only)', () => {
    expect(eliteAffixes(chapterStart(0) + 3, 'hard')).toEqual([]);
    for (let ch = 0; ch < CHAPTERS; ch++) {
      expect(eliteAffixes(chapterStart(ch) + 3, 'hard')).toEqual(ELITE_AFFIXES[ch]);
      expect(eliteAffixes(chapterStart(ch) + 3)).toEqual([]);
    }
    const sizes = ELITE_AFFIXES.map((a) => a.length);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThanOrEqual(sizes[i - 1]!);
    expect(eliteAffixes(ENDLESS_WAVE + STAGES * 10, 'hard').length).toBe(3);
    expect(AFFIX.tough).toBeGreaterThan(1);
    expect(AFFIX.swift).toBeLessThan(1);
  });

  it('the danger rating climbs and never drops within the chapters', () => {
    let last = 0;
    for (let ch = 0; ch < CHAPTERS; ch++)
      for (let s = 0; s < STAGES; s++) {
        const d = dangerOf(chapterStart(ch) + s, 'hard');
        expect(d).toBeGreaterThanOrEqual(last);
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(5);
        last = d;
      }
    expect(dangerOf(chapterStart(0), 'hard')).toBe(1);
    expect(dangerOf(ENDLESS_WAVE, 'hard')).toBe(5);
  });

  it('later chapters bring a surge before the boss in hard, never in classic', () => {
    for (let ch = 2; ch < CHAPTERS; ch++) {
      const surge = chapterStart(ch) + STAGES - 2; // stage 6
      const calm = chapterStart(ch) + STAGES - 3; // stage 5
      const ds = stageDef(surge, createRng(ch), 'hard');
      const dc = stageDef(calm, createRng(ch), 'hard');
      expect(stageEnemies(surge, ds, 9, 'hard').length, `chapter ${ch}`).toBe(stageEnemies(surge, ds, 9).length + 1);
      expect(stageEnemies(calm, dc, 9, 'hard').length, `chapter ${ch}`).toBe(stageEnemies(calm, dc, 9).length);
    }
  });

  it('only the hard chapters from snow on give the elite a trait', () => {
    expect(ELITE_AFFIXES[0]).toEqual([]);
    for (let ch = 1; ch < CHAPTERS; ch++) expect(eliteAffixes(chapterStart(ch) + 3, 'hard').length, `chapter ${ch}`).toBeGreaterThan(0);
  });
});
