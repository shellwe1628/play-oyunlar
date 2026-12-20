import { createSaveStore, memoryStorage } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { saveOptions } from '../../src/save';
import {
  bonusOpen,
  CHALLENGE_BY_ID,
  CHALLENGE_RULES,
  CHALLENGES,
  claimableCount,
  defaultChallenges,
  pickChallenges,
  sanitizeChallenges,
  trackChallenges,
  weekOf,
  type ChallengeMetric,
} from '../../src/sim/challenges';
import { DigSim, defaultSave } from '../../src/sim/dig';

/** A local calendar day well after 1970 (a Monday: weekOf changes on it). */
const DAY = 20_458;

function tapUntil(sim: DigSim, cond: () => boolean, max = 200_000): void {
  for (let i = 0; i < max && !cond(); i++) {
    sim.tap();
    sim.tick(0.05);
  }
}

describe('challenges: drawing', () => {
  it('draws three daily and three weekly goals, the same for everyone that day', () => {
    const a = new DigSim(1);
    const b = new DigSim(99);
    a.refreshChallenges(DAY);
    b.refreshChallenges(DAY);
    expect(a.challenges.daily.map((x) => x.id)).toHaveLength(CHALLENGE_RULES.perDay);
    expect(a.challenges.weekly.map((x) => x.id)).toHaveLength(CHALLENGE_RULES.perWeek);
    expect(a.challenges.daily.map((x) => x.id)).toEqual(b.challenges.daily.map((x) => x.id));
    expect(new Set(a.challenges.daily.map((x) => x.id)).size).toBe(3);
    for (const s of a.challenges.daily) expect(CHALLENGE_BY_ID.get(s.id)?.period).toBe('day');
    for (const s of a.challenges.weekly) expect(CHALLENGE_BY_ID.get(s.id)?.period).toBe('week');
  });

  it('a new fossil hunter never gets a goal it cannot do yet', () => {
    const s = defaultSave();
    for (let d = 1; d <= 60; d++) {
      s.challenges.day = DAY + d;
      s.challenges.week = weekOf(DAY + d * 7);
      for (const id of [...pickChallenges('day', 3, s), ...pickChallenges('week', 3, s)]) {
        expect(['golds', 'rushes']).not.toContain(CHALLENGE_BY_ID.get(id)?.metric);
      }
    }
  });

  it('weeks start on Monday and a day only moves forward', () => {
    expect(weekOf(DAY)).toBe(weekOf(DAY + 6));
    expect(weekOf(DAY + 7)).toBe(weekOf(DAY) + 1);
    expect(weekOf(DAY - 1)).toBe(weekOf(DAY) - 1);
    const sim = new DigSim(3);
    sim.refreshChallenges(DAY + 2);
    const before = sim.challenges.daily.map((x) => x.id);
    expect(sim.refreshChallenges(DAY + 1)).toBe(false); // clock wound back: same goals
    expect(sim.challenges.daily.map((x) => x.id)).toEqual(before);
    expect(sim.refreshChallenges(DAY + 3)).toBe(true);
  });
});

describe('challenges: progress', () => {
  it('counts what happens after the goals are drawn, not before', () => {
    const sim = new DigSim(5);
    for (let i = 0; i < 300; i++) sim.tap();
    sim.refreshChallenges(DAY);
    const c = sim.challenges;
    expect([...c.daily, ...c.weekly].every((x) => x.progress === 0 || CHALLENGE_BY_ID.get(x.id)?.absolute)).toBe(true);
  });

  it('follows each counter and caps at the target', () => {
    const c = defaultChallenges();
    c.daily = [
      { id: 'd-taps', progress: 0, claimed: false },
      { id: 'd-finds', progress: 0, claimed: false },
    ];
    const m: Record<ChallengeMetric, number> = { finds: 10, blocks: 0, taps: 100, minutes: 0, layers: 0, golds: 0, species: 0, rushes: 0, precise: 0, streak: 0, daily: 0, drills: 0 };
    trackChallenges(c, m);
    expect(c.daily[0]?.progress).toBe(0); // first look only sets the baseline
    trackChallenges(c, { ...m, taps: 400, finds: 30 });
    expect(c.daily.map((x) => x.progress)).toEqual([300, 20]);
    trackChallenges(c, { ...m, taps: 5000, finds: 500 });
    expect(c.daily.map((x) => x.progress)).toEqual([600, 60]);
  });

  it('an expedition reset loses nothing and counts nothing twice', () => {
    const c = defaultChallenges();
    c.weekly = [{ id: 'w-blocks', progress: 0, claimed: false }];
    const m: Record<ChallengeMetric, number> = { finds: 0, blocks: 100, taps: 0, minutes: 0, layers: 5, golds: 0, species: 0, rushes: 0, precise: 0, streak: 0, daily: 0, drills: 0 };
    trackChallenges(c, m);
    trackChallenges(c, { ...m, blocks: 150 });
    trackChallenges(c, { ...m, blocks: 0 }); // expedition
    trackChallenges(c, { ...m, blocks: 20 });
    expect(c.weekly[0]?.progress).toBe(70);
  });

  it('the streak goal reads the streak itself; the daily-dig goal fills once claimed', () => {
    const sim = new DigSim(8);
    sim.claimDaily(DAY - 1);
    sim.refreshChallenges(DAY);
    const raw = sim.toSave();
    raw.challenges.daily = [{ id: 'd-daily', progress: 0, claimed: false }];
    raw.challenges.weekly = [{ id: 'w-streak', progress: 0, claimed: false }];
    const s2 = new DigSim(8, raw);
    s2.claimDaily(DAY);
    s2.refreshChallenges(DAY);
    expect(s2.challenges.daily[0]?.progress).toBe(1);
    expect(s2.challenges.weekly[0]?.progress).toBe(2);
  });
});

describe('challenges: claiming', () => {
  it('pays dust once, then the bonus chest opens after all three', () => {
    const raw = defaultSave();
    const sim0 = new DigSim(2, raw);
    sim0.refreshChallenges(DAY);
    const save = sim0.toSave();
    save.challenges.daily = [
      { id: 'd-taps', progress: 600, claimed: false },
      { id: 'd-finds', progress: 60, claimed: false },
      { id: 'd-blocks', progress: 39, claimed: false },
    ];
    const sim = new DigSim(2, save);
    expect(claimableCount(sim.challenges)).toBe(2);
    const dust0 = sim.dust;
    const r = sim.claimChallenge('d-taps');
    expect(r?.dust).toBeGreaterThan(0);
    expect(sim.dust).toBe(dust0 + (r?.dust ?? 0));
    expect(sim.claimChallenge('d-taps')).toBeNull(); // once
    expect(sim.claimChallenge('d-blocks')).toBeNull(); // not done
    expect(sim.claimChallengeBonus('day')).toBeNull();
    sim.claimChallenge('d-finds');
    tapUntil(sim, () => {
      sim.refreshChallenges(DAY);
      return (sim.challenges.daily[2]?.progress ?? 0) >= 40;
    });
    expect(sim.claimChallenge('d-blocks')).not.toBeNull();
    expect(bonusOpen(sim.challenges, 'day')).toBe(true);
    const b = sim.claimChallengeBonus('day');
    expect(b?.boost).toBe(CHALLENGE_RULES.dayBonus.boost);
    expect(sim.boostSeconds).toBeGreaterThan(0);
    expect(sim.claimChallengeBonus('day')).toBeNull();
    expect(sim.challenges.total).toBe(3);
  });

  it('weekly goals also give 2× luck', () => {
    const save = defaultSave();
    save.challenges = { ...defaultChallenges(), day: DAY, week: weekOf(DAY), weekly: [{ id: 'w-minutes', progress: 60, claimed: false }] };
    const sim = new DigSim(4, save);
    expect(sim.claimChallenge('w-minutes')?.boost).toBe(CHALLENGE_RULES.weekBoost);
  });
});

describe('challenges: save', () => {
  it('survive a save round trip and repair damaged values', () => {
    const storage = memoryStorage();
    const a = createSaveStore(saveOptions(storage, 'test'));
    const sim = new DigSim(4, a.data);
    sim.refreshChallenges(DAY);
    for (let i = 0; i < 300; i++) sim.tap();
    sim.refreshChallenges(DAY);
    a.update((d) => Object.assign(d, sim.toSave()));
    const b = createSaveStore(saveOptions(storage, 'test'));
    expect(new DigSim(1, b.data).challenges).toEqual(sim.challenges);

    const fixed = sanitizeChallenges({ day: -3, daily: [{ id: 'nope', progress: 5 }, { id: 'd-taps', progress: 1e9, claimed: 'yes' }], last: { taps: 'x', finds: 4 } });
    expect(fixed.day).toBe(0);
    expect(fixed.daily).toEqual([{ id: 'd-taps', progress: 600, claimed: false }]);
    expect(fixed.last).toEqual({ finds: 4 });
    expect(sanitizeChallenges(null)).toEqual(defaultChallenges());
  });

  it('an old save without challenges loads with none', () => {
    const old = defaultSave() as Partial<ReturnType<typeof defaultSave>>;
    delete old.challenges;
    expect(new DigSim(1, old).challenges).toEqual(defaultChallenges());
  });

  it('every challenge has a positive target and reward', () => {
    for (const c of CHALLENGES) {
      expect(c.target).toBeGreaterThan(0);
      expect(c.reward).toBeGreaterThan(0);
    }
  });
});
