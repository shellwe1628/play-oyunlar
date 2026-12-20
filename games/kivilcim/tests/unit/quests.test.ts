import { describe, expect, it } from 'vitest';
import { defaults, normalize, recordDive, recordEndless, recordLevelRun, type SaveData } from '../../src/sim/progress';
import {
  claimableQuests,
  claimQuest,
  claimQuestBonus,
  pickQuests,
  QUEST_BY_ID,
  QUEST_RULES,
  QUESTS,
  questFits,
  refreshQuests,
  sanitizeQuests,
} from '../../src/sim/quests';

const DAY = '2026-12-20';
const NEXT = '2026-12-21';

/** A save past level 3, so every quest can be drawn. */
function veteran(): SaveData {
  const d = defaults();
  for (let id = 1; id <= 5; id++) recordLevelRun(d, id, { percent: 100, gemMask: 0, finished: true, nearMisses: 1 });
  return d;
}

describe('daily quests', () => {
  it('draws three different quests from the date, the same for everyone', () => {
    const a = pickQuests(DAY, veteran());
    expect(a).toHaveLength(QUEST_RULES.perDay);
    expect(new Set(a).size).toBe(a.length);
    expect(pickQuests(DAY, veteran())).toEqual(a);
    const days = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((x) => pickQuests(x, veteran()).join()));
    expect(days.size).toBeGreaterThan(1);
  });

  it('a new player only gets quests they can do', () => {
    const d = defaults();
    for (const id of pickQuests(DAY, d)) expect(questFits(QUEST_BY_ID.get(id)!, d)).toBe(true);
    expect(pickQuests(DAY, d)).not.toContain('k-meters');
    expect(pickQuests(DAY, d)).not.toContain('k-daily');
  });

  it('counts only what happens after the day began, and resets at a new date', () => {
    const d = veteran();
    d.quests = sanitizeQuests(null);
    refreshQuests(d, DAY);
    d.quests.slots = [
      { id: 'k-finish', progress: 0, claimed: false },
      { id: 'k-meters', progress: 0, claimed: false },
      { id: 'k-clean', progress: 0, claimed: false },
    ];
    recordLevelRun(d, 6, { percent: 100, gemMask: 0, finished: true, nearMisses: 0 });
    recordEndless(d, 320, 0);
    recordDive(d, 400, 0);
    refreshQuests(d, DAY);
    expect(d.quests.slots.map((s) => s.progress)).toEqual([1, 600, 1]);
    expect(claimableQuests(d.quests)).toBe(2);
    refreshQuests(d, NEXT);
    expect(d.quests.date).toBe(NEXT);
    expect(d.quests.slots.every((s) => s.progress === 0 && !s.claimed)).toBe(true);
    // the date never goes backwards (a clock set back does not re-roll yesterday)
    refreshQuests(d, DAY);
    expect(d.quests.date).toBe(NEXT);
  });

  it('claims pay gems once, and all three open the bonus', () => {
    const d = veteran();
    refreshQuests(d, DAY);
    d.quests.slots = d.quests.slots.map((s) => ({ ...s, progress: QUEST_BY_ID.get(s.id)!.target }));
    const gems = d.gems;
    let paid = 0;
    expect(claimQuestBonus(d)).toBe(0);
    for (const s of d.quests.slots) paid += claimQuest(d, s.id);
    expect(paid).toBe(d.quests.slots.reduce((a, s) => a + QUEST_BY_ID.get(s.id)!.reward, 0));
    expect(claimQuest(d, d.quests.slots[0]!.id)).toBe(0);
    expect(claimableQuests(d.quests)).toBe(1);
    expect(claimQuestBonus(d)).toBe(QUEST_RULES.bonus);
    expect(claimQuestBonus(d)).toBe(0);
    expect(d.gems).toBe(gems + paid + QUEST_RULES.bonus);
    expect(d.quests.total).toBe(3);
  });

  it('an unfinished quest cannot be claimed', () => {
    const d = veteran();
    refreshQuests(d, DAY);
    expect(claimQuest(d, d.quests.slots[0]!.id)).toBe(0);
    expect(claimQuest(d, 'nope')).toBe(0);
  });

  it('the daily-shaft quest reads today', () => {
    const d = veteran();
    refreshQuests(d, DAY);
    d.quests.slots = [{ id: 'k-daily', progress: 0, claimed: false }];
    d.daily.date = DAY;
    refreshQuests(d, DAY);
    expect(d.quests.slots[0]!.progress).toBe(1);
  });

  it('older saves load with empty quests and new counters; junk is repaired', () => {
    const old = defaults() as Partial<SaveData>;
    delete old.quests;
    old.stats = { attempts: 4, bestEdge: 0, bestFlow: 0 } as SaveData['stats'];
    expect(normalize(old)).toBe(true);
    const d = old as SaveData;
    expect(d.quests.slots).toEqual([]);
    expect(d.stats.meters).toBe(0);
    expect(d.stats.cleans).toBe(0);
    const q = sanitizeQuests({ date: 'x', slots: [{ id: 'k-runs', progress: 1e9, claimed: 'y' }, { id: 'bad' }], last: { runs: -5 }, bonus: 1, total: -3 });
    expect(q.date).toBe('');
    expect(q.slots).toEqual([{ id: 'k-runs', progress: QUEST_BY_ID.get('k-runs')!.target, claimed: false }]);
    expect(q.last.runs).toBe(0);
    expect(q.bonus).toBe(false);
    expect(q.total).toBe(0);
  });

  it('every quest has a positive target and reward', () => {
    for (const q of QUESTS) {
      expect(q.target).toBeGreaterThan(0);
      expect(q.reward).toBeGreaterThan(0);
    }
  });
});
