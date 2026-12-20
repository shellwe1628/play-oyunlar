import { describe, expect, it } from 'vitest';
import { repairSave } from '../../src/save';
import { freshSave, type SaveData } from '../../src/sim/meta';
import {
  claimableQuests,
  claimQuest,
  claimQuestBonus,
  pickQuests,
  QUEST_BY_ID,
  QUEST_RULES,
  QUESTS,
  questBonusOpen,
  refreshQuests,
  repairQuests,
  repairTally,
  tallyRun,
} from '../../src/sim/quests';

/** a save that has played enough for every quest to be drawn */
function veteran(): SaveData {
  const s = freshSave();
  s.runs = 10;
  s.chapter = 2;
  return s;
}

/** finish every quest of the day by growing the counters they follow */
function finishAll(s: SaveData, date: string): void {
  for (const slot of s.quests.slots) {
    const def = QUEST_BY_ID.get(slot.id)!;
    if (def.metric === 'runs') s.runs += def.target;
    if (def.metric === 'kos') s.tally.kos += def.target;
    if (def.metric === 'heads') s.tally.heads += def.target;
    if (def.metric === 'bosses') s.bosses[0] = (s.bosses[0] ?? 0) + def.target;
    if (def.metric === 'chests') s.arsenal.chestsOpened += def.target;
    if (def.metric === 'daily') s.dailyDone = date;
  }
  refreshQuests(s, date);
}

describe('okcu daily quests', () => {
  it('draws three different quests, the same for a date', () => {
    const a = pickQuests('2026-12-21', veteran());
    expect(a).toHaveLength(QUEST_RULES.perDay);
    expect(new Set(a).size).toBe(a.length);
    expect(pickQuests('2026-12-21', veteran())).toEqual(a);
    const days = new Set(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => pickQuests(d, veteran()).join()));
    expect(days.size).toBeGreaterThan(1);
  });

  it('skips quests a new player cannot do yet', () => {
    const s = freshSave();
    for (let i = 0; i < 30; i++) {
      const ids = pickQuests(`2026-01-${String(i + 1).padStart(2, '0')}`, s);
      expect(ids).not.toContain('boss');
      expect(ids).not.toContain('daily');
      expect(ids).not.toContain('chests');
    }
  });

  it('counts only what happens after the day began', () => {
    const s = veteran();
    s.tally.kos = 500;
    refreshQuests(s, '2026-12-21');
    for (const slot of s.quests.slots) expect(slot.progress).toBe(0);
    tallyRun(s, 7, 3);
    s.runs += 1;
    refreshQuests(s, '2026-12-21');
    for (const slot of s.quests.slots) {
      const m = QUEST_BY_ID.get(slot.id)!.metric;
      if (m === 'kos') expect(slot.progress).toBe(7);
      if (m === 'heads') expect(slot.progress).toBe(3);
      if (m === 'runs') expect(slot.progress).toBe(1);
    }
    // looking again changes nothing
    const before = JSON.stringify(s.quests.slots);
    refreshQuests(s, '2026-12-21');
    expect(JSON.stringify(s.quests.slots)).toBe(before);
  });

  it('pays coins once per finished quest, then a silver chest for all three', () => {
    const s = veteran();
    refreshQuests(s, '2026-12-21');
    const first = s.quests.slots[0]!.id;
    expect(claimQuest(s, first)).toBe(0);
    finishAll(s, '2026-12-21');
    expect(claimableQuests(s.quests)).toBe(QUEST_RULES.perDay);
    const coins = s.coins;
    let paid = 0;
    for (const slot of s.quests.slots) paid += claimQuest(s, slot.id);
    expect(paid).toBe(s.quests.slots.reduce((a, q) => a + QUEST_BY_ID.get(q.id)!.coins, 0));
    expect(s.coins).toBe(coins + paid);
    expect(claimQuest(s, first)).toBe(0);
    expect(s.quests.total).toBe(QUEST_RULES.perDay);
    expect(questBonusOpen(s.quests)).toBe(true);
    expect(claimableQuests(s.quests)).toBe(1);
    const chests = s.arsenal.chests.length;
    expect(claimQuestBonus(s)).toBe(true);
    expect(s.arsenal.chests.length).toBe(chests + 1);
    expect(s.arsenal.chests[s.arsenal.chests.length - 1]).toBe('silver');
    expect(claimQuestBonus(s)).toBe(false);
    expect(claimableQuests(s.quests)).toBe(0);
  });

  it('a new day draws new quests and closes the bonus again', () => {
    const s = veteran();
    refreshQuests(s, '2026-12-21');
    finishAll(s, '2026-12-21');
    for (const slot of s.quests.slots) claimQuest(s, slot.id);
    claimQuestBonus(s);
    refreshQuests(s, '2026-12-22');
    expect(s.quests.date).toBe('2026-12-22');
    expect(s.quests.bonus).toBe(false);
    expect(s.quests.slots.every((q) => !q.claimed && q.progress === 0)).toBe(true);
    // a clock wound back does not redraw
    refreshQuests(s, '2026-12-20');
    expect(s.quests.date).toBe('2026-12-22');
  });

  it('the daily quest reads today only', () => {
    const s = veteran();
    s.quests.date = '2026-12-21';
    s.quests.slots = [{ id: 'daily', progress: 0, claimed: false }];
    s.dailyDone = '2026-12-20';
    refreshQuests(s, '2026-12-21');
    expect(s.quests.slots[0]!.progress).toBe(0);
    s.dailyDone = '2026-12-21';
    refreshQuests(s, '2026-12-21');
    expect(s.quests.slots[0]!.progress).toBe(1);
  });

  it('repairs damaged quest data and loads a save from before quests', () => {
    expect(repairQuests(null)).toEqual({ date: '', slots: [], last: {}, bonus: false, total: 0 });
    const r = repairQuests({ date: '2026-12-21', slots: [{ id: 'nope' }, { id: 'kos', progress: 9999, claimed: 'yes' }, 3], last: { kos: -4, runs: 2.7 }, bonus: 1, total: -1 });
    expect(r.slots).toEqual([{ id: 'kos', progress: QUEST_BY_ID.get('kos')!.target, claimed: false }]);
    expect(r.last).toEqual({ kos: 0, runs: 2 });
    expect(r.bonus).toBe(false);
    expect(r.total).toBe(0);
    expect(repairQuests({ date: 'bad', slots: [] }).date).toBe('');
    expect(repairTally({ kos: 3, heads: 'x' })).toEqual({ kos: 3, heads: 0 });

    const old = { ...freshSave() } as Partial<SaveData>;
    delete old.quests;
    delete old.tally;
    const s = repairSave(old);
    expect(s.quests).toEqual({ date: '', slots: [], last: {}, bonus: false, total: 0 });
    expect(s.tally).toEqual({ kos: 0, heads: 0 });
    refreshQuests(s, '2026-12-21');
    expect(s.quests.slots.length).toBeGreaterThan(0);
  });

  it('every quest has a positive target and reward', () => {
    for (const q of QUESTS) {
      expect(q.target).toBeGreaterThan(0);
      expect(q.coins).toBeGreaterThan(0);
    }
  });
});
