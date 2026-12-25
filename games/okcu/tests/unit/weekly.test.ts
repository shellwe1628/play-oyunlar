import { createSaveStore, memoryStorage } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { repairSave, saveOptions, SAVE_VERSION } from '../../src/save';
import { MAXED_SHARD_COINS } from '../../src/sim/chests';
import { freshSave } from '../../src/sim/meta';
import { claimGift, WEEK_GIFTS, weekView } from '../../src/sim/weekly';
import { WEAPON_IDS, WEAPON_MAX } from '../../src/sim/weapons';

/** 2026-12-22 as a day number (days since 1970) */
const DAY = 20_809;

describe('weekly gifts', () => {
  it('seven gifts: coins and shards that grow, a golden chest on the seventh day', () => {
    expect(WEEK_GIFTS.length).toBe(7);
    expect(WEEK_GIFTS[6]).toEqual({ kind: 'chest', chest: 'gold' });
    for (const kind of ['coins', 'shards'] as const) {
      const n = WEEK_GIFTS.flatMap((g) => (g.kind === kind ? [g.n] : []));
      expect(n.length).toBe(3);
      expect([...n].sort((a, b) => a - b)).toEqual(n);
      expect(new Set(n).size).toBe(3);
    }
  });

  it('a week of claims pays every gift once and starts again on day 8', () => {
    const s = freshSave();
    s.coins = 10;
    const coins = WEEK_GIFTS.reduce((a, g) => a + (g.kind === 'coins' ? g.n : 0), 0);
    const shards = WEEK_GIFTS.reduce((a, g) => a + (g.kind === 'shards' ? g.n : 0), 0);
    for (let i = 0; i < 7; i++) {
      expect(weekView(s, DAY + i)).toMatchObject({ open: true, index: i });
      const got = claimGift(s, DAY + i);
      expect(got).toMatchObject({ index: i, gift: WEEK_GIFTS[i] });
      // once a day only, and a refused claim changes nothing
      const after = JSON.stringify(s);
      expect(weekView(s, DAY + i).open).toBe(false);
      expect(claimGift(s, DAY + i)).toBeNull();
      expect(JSON.stringify(s)).toBe(after);
    }
    expect(s.coins).toBe(10 + coins);
    expect(s.arsenal.weapons.bow.shards).toBe(shards);
    expect(s.arsenal.chests).toEqual(['gold']);
    expect(weekView(s, DAY + 6).cells).toEqual(Array(7).fill('taken'));
    expect(claimGift(s, DAY + 7)?.index).toBe(0);
  });

  it('a missed day waits; a clock turned back pays nothing; one once far ahead does not lock the calendar', () => {
    const s = freshSave();
    claimGift(s, DAY);
    expect(claimGift(s, DAY + 9)?.index).toBe(1);
    expect(claimGift(s, DAY + 8)).toBeNull();
    s.week = { last: DAY + 400, claimed: 3 };
    // (reading changes nothing)
    expect(weekView(s, DAY).open).toBe(false);
    expect(s.week.last).toBe(DAY + 400);
    expect(claimGift(s, DAY)).toBeNull();
    expect(claimGift(s, DAY + 1)?.index).toBe(3);
  });

  it('shards go to the selected weapon, past a maxed one to the lowest owned, and turn into coins when all are maxed', () => {
    const two = { last: 0, claimed: 1 };
    const n = WEEK_GIFTS[1]!.kind === 'shards' ? WEEK_GIFTS[1]!.n : 0;
    const s = freshSave();
    s.week = { ...two };
    s.arsenal.weapons.crossbow.owned = true;
    s.arsenal.selected = 'crossbow';
    expect(claimGift(s, DAY)?.shards).toEqual({ weapon: 'crossbow', n });
    s.week = { ...two };
    s.arsenal.weapons.crossbow.level = WEAPON_MAX;
    expect(claimGift(s, DAY)?.shards).toEqual({ weapon: 'bow', n });
    s.week = { ...two };
    for (const id of WEAPON_IDS) s.arsenal.weapons[id].level = WEAPON_MAX;
    const before = s.coins;
    expect(claimGift(s, DAY)).toMatchObject({ shards: null, coins: n * MAXED_SHARD_COINS });
    expect(s.coins).toBe(before + n * MAXED_SHARD_COINS);
  });
});

describe('the calendar in the save', () => {
  // a v4 save as the released 3D build wrote it (no `week`)
  const OLD = {
    best: 23,
    coins: 4180,
    runs: 31,
    upgrades: { hp: 3, coins: 1, reroll: 1, starter: 0 },
    bow: { level: 0, heat: 0, tries: 0 },
    cosmetic: 'beanie',
    dailyDate: '2026-12-01',
    dailyBest: 9,
    dailyStreak: 2,
    dailyDone: '2026-12-01',
    chapter: 3,
    bosses: [4, 2, 1, 0, 0, 0, 0, 0, 0],
    feats: ['firstKo', 'boss0'],
    rank: 4,
    arsenal: {
      selected: 'crossbow',
      weapons: { bow: { owned: true, level: 6, shards: 3 }, crossbow: { owned: true, level: 4, shards: 11 } },
      chests: ['wood'],
      runChest: 0,
      migrated: true,
      chestsOpened: 27,
    },
  };
  const open = (data: unknown, v = SAVE_VERSION) => {
    const storage = memoryStorage({ 'oyun:test:save': JSON.stringify({ v, data }) });
    const s = createSaveStore(saveOptions(storage, 'test'));
    Object.assign(s.data, repairSave(s.data));
    return { s, storage };
  };

  it('an old v4 save loads as it was, with the calendar on its first day; the claim is kept', () => {
    const { s, storage } = open(OLD);
    expect(s.status).toBe('loaded');
    expect([s.data.best, s.data.coins, s.data.runs, s.data.chapter, s.data.rank]).toEqual([23, 4180, 31, 3, 4]);
    expect(s.data.bosses).toEqual(OLD.bosses);
    expect(s.data.arsenal.weapons.crossbow).toEqual({ owned: true, level: 4, shards: 11 });
    expect(s.data.arsenal.chests).toEqual(['wood']);
    expect(s.data.week).toEqual({ last: 0, claimed: 0 });
    expect(weekView(s.data, DAY)).toMatchObject({ open: true, index: 0 });
    s.update((d) => void claimGift(d, DAY));
    const again = createSaveStore(saveOptions(storage, 'test'));
    expect(again.data.week).toEqual({ last: DAY, claimed: 1 });
    expect(again.data.coins).toBeGreaterThan(4180);
  });

  it('a v2 save goes through every step and gets the calendar too', () => {
    const { s } = open({ best: 11, coins: 340, runs: 9, upgrades: { hp: 2, dmg: 4, coins: 1, reroll: 1, starter: 0 }, cosmetic: 'beanie', dailyDate: '2026-11-16', dailyBest: 5 }, 2);
    expect(s.status).toBe('migrated');
    expect([s.data.best, s.data.coins]).toEqual([11, 340]);
    expect(s.data.week).toEqual({ last: 0, claimed: 0 });
  });

  it('a broken calendar is repaired, never a reason to lose the save', () => {
    for (const week of [null, 7, 'x', [], { last: 'a', claimed: -3 }, { last: Infinity, claimed: NaN }]) {
      const { s } = open({ ...OLD, week });
      expect(s.data.coins).toBe(4180);
      expect(s.data.week).toEqual({ last: 0, claimed: 0 });
    }
    expect(open({ ...OLD, week: { last: DAY + 0.5, claimed: 4.9 } }).s.data.week).toEqual({ last: DAY, claimed: 4 });
  });
});
