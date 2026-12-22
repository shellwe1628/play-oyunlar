/**
 * The weekly gift calendar (pure): seven gifts, one per local calendar day, on core's rules
 * (@oyun/core weekly.ts: a missed day costs nothing, a clock turned back never pays twice). Coins
 * and shards on the first six days, a golden chest on the seventh, then the week starts again.
 * Days are core's `localDay()` numbers; nothing here reads a clock.
 */
import { claimWeek, settleWeek, weekCells, weekOpen, WEEK, type WeekCell } from '@oyun/core/pure';
import type { ChestKind } from './arsenal';
import { MAXED_SHARD_COINS } from './chests';
import type { SaveData } from './meta';
import { WEAPON_IDS, WEAPON_MAX, type WeaponId } from './weapons';

export type WeekGift = { kind: 'coins'; n: number } | { kind: 'shards'; n: number } | { kind: 'chest'; chest: ChestKind };

/** The seven gifts in order. The whole week is worth about two golden chests. */
export const WEEK_GIFTS: readonly WeekGift[] = [
  { kind: 'coins', n: 500 },
  { kind: 'shards', n: 1 },
  { kind: 'coins', n: 1000 },
  { kind: 'shards', n: 2 },
  { kind: 'coins', n: 1500 },
  { kind: 'shards', n: 3 },
  { kind: 'chest', chest: 'gold' },
];

export interface WeekView {
  /** the seven cells as core shows them */
  cells: WeekCell[];
  /** today's gift is still to be taken */
  open: boolean;
  /** the gift that is due next, 0 … 6 */
  index: number;
}

/** The calendar as it stands on day `today`. Changes nothing. */
export function weekView(save: SaveData, today: number): WeekView {
  const s = settleWeek(save.week, today);
  return { cells: weekCells(s, today), open: weekOpen(s, today), index: s.claimed % WEEK };
}

export interface GiftResult {
  /** which gift it was, 0 … 6 */
  index: number;
  gift: WeekGift;
  /** what it really gave: coins (shards with nowhere to go become coins), the shards and whose, the chest queued */
  coins: number;
  shards: { weapon: WeaponId; n: number } | null;
  chest: ChestKind | null;
}

/** Shards go where they count: the selected weapon, else the owned one furthest from the top level. */
function shardTarget(save: SaveData): WeaponId | null {
  const a = save.arsenal;
  const room = WEAPON_IDS.filter((id) => a.weapons[id].owned && a.weapons[id].level < WEAPON_MAX);
  if (room.includes(a.selected)) return a.selected;
  return room.reduce<WeaponId | null>((best, id) => (best === null || a.weapons[id].level < a.weapons[best].level ? id : best), null);
}

/**
 * Take today's gift: applies it to the save and returns what it gave, null when it is already
 * taken. The chest joins the queue (`arsenal.chests`) like the daily goal's.
 */
export function claimGift(save: SaveData, today: number): GiftResult | null {
  const settled = settleWeek(save.week, today);
  const got = claimWeek(settled, today);
  if (!got) {
    // (a claim dated by a clock far ahead counts as today's: keep that, or it never opens again)
    save.week = settled;
    return null;
  }
  save.week = got.state;
  const gift = WEEK_GIFTS[got.index]!;
  const out: GiftResult = { index: got.index, gift, coins: 0, shards: null, chest: null };
  if (gift.kind === 'chest') {
    save.arsenal.chests.push(gift.chest);
    out.chest = gift.chest;
    return out;
  }
  const weapon = gift.kind === 'shards' ? shardTarget(save) : null;
  if (weapon) {
    save.arsenal.weapons[weapon].shards += gift.n;
    out.shards = { weapon, n: gift.n };
  } else {
    out.coins = gift.kind === 'shards' ? gift.n * MAXED_SHARD_COINS : gift.n;
    save.coins += out.coins;
  }
  return out;
}
