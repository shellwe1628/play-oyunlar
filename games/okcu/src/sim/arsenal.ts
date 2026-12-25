/**
 * The 3D build's weapon collection (pure): which weapons are owned, their levels and shards,
 * chests waiting to be opened, the free chest timer, daily ad coins and the daily shop. Stored in
 * `SaveData.arsenal`; the old forged bow (`SaveData.bow`) stays for the 2D game and as the
 * migration source.
 */
import { RUSH_CHAPTERS, SKY_CHAPTER } from './chapters';
import { progressScore } from './progress';
import { levelForBow, WEAPON_IDS, WEAPON_MAX, WEAPONS, weaponDamage, type WeaponId } from './weapons';
import type { SaveData } from './meta';

export type ChestKind = 'wood' | 'silver' | 'gold' | 'boss';
/** a full-screen "new!" moment still owed to the player: a weapon a boss unlocked, or the celestial look */
export type Reveal = WeaponId | 'celestial';
export const CHEST_KINDS: readonly ChestKind[] = ['wood', 'silver', 'gold', 'boss'];

export interface WeaponState {
  owned: boolean;
  level: number;
  shards: number;
}

export interface Arsenal {
  selected: WeaponId;
  weapons: Record<WeaponId, WeaponState>;
  /** unopened chests, oldest first */
  chests: ChestKind[];
  /**
   * where in `chests` the last run-end chest waits (`grantRunChest`), -1 when it was opened (or none):
   * a revived run upgrades exactly that chest. `openQueuedChest` keeps it in step with the queue.
   */
  runChest: number;
  /** the migration's welcome gold chest has not been presented yet (the menu shows it once, then clears this) */
  welcome: boolean;
  /** time (ms) the next free chest is ready; 0 = ready now */
  freeChestAt: number;
  /** ad coins: the day key and how many were taken that day */
  adCoinsDay: string;
  adCoinsUsed: number;
  /** daily shop: the day key and the offers bought that day (offer indices) */
  shopDay: string;
  shopBought: number[];
  /** the day's offers, stored when the day starts so they never change mid-day (see `dailyOffers`) */
  shopOffers: { weapon: WeaponId; shards: number; coins: number }[];
  /** cosmetic ids bought with coins (they count as unlocked, see `isUnlocked`) */
  boughtLooks: string[];
  /** the progress score the player had when the arsenal arrived (the rank never drops below it) */
  rankFloor: number;
  /** the one-off migration from the forged bow has run (a new save is created migrated) */
  migrated: boolean;
  /** chests opened so far (folded into the chest rng seed so identical states never repeat a roll) */
  chestsOpened: number;
  /** the "göksel" (celestial) look for every weapon: earned by the first sky boss (chapter index 5) knockout */
  celestial: boolean;
  /**
   * reveals still to show, oldest first (`grantBossReward` adds them during the run's bank; the menu
   * or the boss chest shows each one full-screen, then drops it with `takeReveal`)
   */
  reveals: Reveal[];
  /** weapons unlocked but not yet looked at on the Weapons tab (its "new" badge; `markWeaponsSeen` clears it) */
  unseen: WeaponId[];
  /** the Events tab's modes (sim/modes.ts): personal bests and the day's run chests */
  modes: ModeSave;
  /** the duel (sim/duel.ts): wins against each rival, and the day's paid wins */
  duel: DuelSave;
}

/** Rivals the save has room for (duel.ts RIVALS, in their order). */
export const DUEL_RIVALS = 5;

/** What the duel keeps: wins against each computer rival, and the wins that paid coins on `day`. */
export interface DuelSave {
  wins: number[];
  day: string;
  paid: number;
  /** arena matches won (sim/arena.ts), against the computer or online */
  arena: number;
}

export function freshDuelSave(): DuelSave {
  return { wins: Array<number>(DUEL_RIVALS).fill(0), day: '', paid: 0, arena: 0 };
}

/**
 * What the modes keep: Blitz's best score; Boss Rush's most bosses beaten in one rush
 * (0 … CHAPTERS) and the summed fight time of that rush in seconds (ties are broken by it: lower
 * is better; 0 while no boss was beaten); and the run chests the modes gave on `chestDay` (a mode
 * run is short, so only the first few of a day earn one: modes.ts MODE_CHESTS_PER_DAY).
 */
export interface ModeSave {
  blitz: number;
  rush: number;
  rushTime: number;
  chestDay: string;
  chestsUsed: number;
}

export function freshModeSave(): ModeSave {
  return { blitz: 0, rush: 0, rushTime: 0, chestDay: '', chestsUsed: 0 };
}

/** A day key: `YYYY-MM-DD`. */
export const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

export function freshArsenal(): Arsenal {
  const weapons = {} as Record<WeaponId, WeaponState>;
  for (const id of WEAPON_IDS) weapons[id] = { owned: id === 'bow', level: 1, shards: 0 };
  return { selected: 'bow', weapons, chests: [], runChest: -1, welcome: false, freeChestAt: 0, adCoinsDay: '', adCoinsUsed: 0, shopDay: '', shopBought: [], shopOffers: [], boughtLooks: [], rankFloor: 0, migrated: true, chestsOpened: 0, celestial: false, reveals: [], unseen: [], modes: freshModeSave(), duel: freshDuelSave() };
}

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const nat = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const dayStr = (v: unknown): string => (typeof v === 'string' && DAY_FORMAT.test(v) ? v : '');

/**
 * Any stored value → a valid mode save: bests whole and non-negative, at most RUSH_CHAPTERS bosses, no
 * time without a boss; the chest count only with a real day key.
 */
export function repairModeSave(v: unknown): ModeSave {
  const o = obj(v);
  const rush = Math.min(RUSH_CHAPTERS, nat(o.rush));
  const t = typeof o.rushTime === 'number' && Number.isFinite(o.rushTime) && o.rushTime > 0 ? Math.round(o.rushTime * 10) / 10 : 0;
  const chestDay = dayStr(o.chestDay);
  return { blitz: nat(o.blitz), rush, rushTime: rush > 0 ? t : 0, chestDay, chestsUsed: chestDay ? nat(o.chestsUsed) : 0 };
}

/**
 * Any stored value → a valid duel save: one whole count per rival, and nobody beaten before the
 * rival in front of them (a gap ends the row: they are met in order); the paid count only with a
 * real day key. A save from before the duel starts fresh.
 */
export function repairDuelSave(v: unknown): DuelSave {
  const o = obj(v);
  const list: unknown[] = Array.isArray(o.wins) ? o.wins : [];
  const base = freshDuelSave();
  for (let i = 0; i < DUEL_RIVALS; i++) {
    const n = Math.min(1e6, nat(list[i]));
    if (n === 0) break;
    base.wins[i] = n;
  }
  base.arena = Math.min(1e6, nat(o.arena));
  base.day = dayStr(o.day);
  base.paid = base.day ? Math.min(1000, nat(o.paid)) : 0;
  return base;
}

/**
 * Any stored value → a valid arsenal: unknown weapon ids and chest kinds dropped, levels clamped
 * to 1 … WEAPON_MAX, the bow always owned, a selected weapon that is not owned → the bow. A save
 * with no arsenal object at all predates it and is left to `migrateArsenal` (`migrated` false).
 */
export function repairArsenal(v: unknown): Arsenal {
  const base = freshArsenal();
  const present = typeof v === 'object' && v !== null && !Array.isArray(v);
  const a = obj(v);
  const ws = obj(a.weapons);
  for (const id of WEAPON_IDS) {
    const w = obj(ws[id]);
    const level = typeof w.level === 'number' && Number.isFinite(w.level) ? Math.max(1, Math.min(WEAPON_MAX, Math.floor(w.level))) : 1;
    base.weapons[id] = { owned: id === 'bow' || w.owned === true, level, shards: nat(w.shards) };
  }
  const sel = a.selected as WeaponId;
  base.selected = WEAPON_IDS.includes(sel) && base.weapons[sel].owned ? sel : 'bow';
  base.chests = Array.isArray(a.chests) ? a.chests.filter((c): c is ChestKind => CHEST_KINDS.includes(c as ChestKind)) : [];
  base.runChest = Number.isInteger(a.runChest) && (a.runChest as number) >= 0 && (a.runChest as number) < base.chests.length ? (a.runChest as number) : -1;
  base.welcome = a.welcome === true && base.chests.includes('gold');
  base.freeChestAt = nat(a.freeChestAt);
  base.adCoinsDay = dayStr(a.adCoinsDay);
  base.adCoinsUsed = nat(a.adCoinsUsed);
  base.shopDay = dayStr(a.shopDay);
  base.shopBought = Array.isArray(a.shopBought) ? a.shopBought.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0) : [];
  base.shopOffers = Array.isArray(a.shopOffers)
    ? a.shopOffers
        .map(obj)
        .filter((o) => WEAPON_IDS.includes(o.weapon as WeaponId) && nat(o.shards) > 0 && nat(o.coins) > 0)
        .map((o) => ({ weapon: o.weapon as WeaponId, shards: nat(o.shards), coins: nat(o.coins) }))
        .slice(0, 3)
    : [];
  base.boughtLooks = Array.isArray(a.boughtLooks) ? [...new Set(a.boughtLooks.filter((x): x is string => typeof x === 'string' && x !== ''))] : [];
  base.rankFloor = nat(a.rankFloor);
  base.chestsOpened = nat(a.chestsOpened);
  base.celestial = a.celestial === true;
  base.migrated = present && a.migrated === true;
  // reveals and the unseen list only ever name things the save really has
  const reveals: unknown[] = Array.isArray(a.reveals) ? a.reveals : [];
  base.reveals = [...new Set(reveals.filter((r): r is Reveal => (r === 'celestial' ? base.celestial : WEAPON_IDS.includes(r as WeaponId) && base.weapons[r as WeaponId].owned)))];
  const unseen: unknown[] = Array.isArray(a.unseen) ? a.unseen : [];
  base.unseen = [...new Set(unseen.filter((id): id is WeaponId => WEAPON_IDS.includes(id as WeaponId) && id !== 'bow' && base.weapons[id as WeaponId].owned))];
  base.modes = repairModeSave(a.modes);
  base.duel = repairDuelSave(a.duel);
  return base;
}

/**
 * One-off, lossless move from the forged bow (guarded by `migrated`, so calling it again does
 * nothing): the bow gets the lowest weapon level at least as strong as old bow +N; every chapter
 * whose boss was beaten (`bosses[c] > 0`) unlocks the weapon with `unlockBoss === c` at level 1;
 * the sky boss beaten → the celestial look; one gold welcome chest; the rank floor is today's progress score. Coins, feats and `save.bow`
 * stay as they are.
 */
export function migrateArsenal(save: SaveData): void {
  const a = save.arsenal;
  if (a.migrated) return;
  // the floor is the score as it stood before the move (unlocked weapons now add points of their own)
  a.rankFloor = Math.max(a.rankFloor, progressScore(save).total);
  a.weapons.bow.owned = true;
  a.weapons.bow.level = Math.max(a.weapons.bow.level, levelForBow(save.bow.level));
  for (const id of WEAPON_IDS) {
    const c = WEAPONS[id].unlockBoss;
    if (c !== null && (save.bosses[c] ?? 0) > 0) a.weapons[id].owned = true;
  }
  // the sky boss (chapter index 5) beaten before the arsenal: its celestial look comes along
  if ((save.bosses[SKY_CHAPTER] ?? 0) > 0) a.celestial = true;
  a.chests.push('gold');
  a.welcome = true;
  a.migrated = true;
}

/** The oldest reveal still owed (it stays until `takeReveal`), or null. */
export function nextReveal(a: Arsenal): Reveal | null {
  return a.reveals[0] ?? null;
}

/** Drops the oldest reveal (call once it has been shown) and returns it; null when none is left. */
export function takeReveal(save: SaveData): Reveal | null {
  return save.arsenal.reveals.shift() ?? null;
}

/** A weapon just became owned: it shows as new on the Weapons tab until `markWeaponsSeen`. */
export function markUnseen(a: Arsenal, id: WeaponId): void {
  if (id !== 'bow' && !a.unseen.includes(id)) a.unseen.push(id);
}

/** The Weapons tab was looked at: no weapon is new any more. False when nothing changed. */
export function markWeaponsSeen(save: SaveData): boolean {
  if (save.arsenal.unseen.length === 0) return false;
  save.arsenal.unseen = [];
  return true;
}

/**
 * Upgrade cost curve, tuned against the economy simulation (src/sim/economy.ts, tests/unit/
 * economy.test.ts; numbers there). Shards grow by one a level (2, 3, … 10 to reach level 10).
 * Coins grow about linearly (50, 4500, 9050, … 38 450 for 9 → 10; 169 050 to level 10), then by a
 * fixed UPGRADE_COINS_TAIL per level (39 450 for 10 → 11 … 48 450 for 19 → 20), so chapters 4–6
 * (recommended power ≈ levels 14–16) are no wall. A careful run earns thousands, chests too.
 */
export const UPGRADE_SHARDS_BASE = 2;
export const UPGRADE_SHARDS_PER_LEVEL = 1;
export const UPGRADE_COINS_BASE = 50;
export const UPGRADE_COINS_LINEAR = 4400;
export const UPGRADE_COINS_QUAD = 50;
/** the level whose step up is the last on the square (9 → 10) */
export const UPGRADE_TAIL_FROM = 9;
export const UPGRADE_COINS_TAIL = 1000;

const squareCoins = (n: number): number => UPGRADE_COINS_BASE + UPGRADE_COINS_LINEAR * n + UPGRADE_COINS_QUAD * n * n;

/** What going from `level` to `level + 1` costs; null at WEAPON_MAX (or beyond). */
export function upgradeCost(level: number): { shards: number; coins: number } | null {
  if (!(level >= 1) || level >= WEAPON_MAX) return null;
  const n = Math.floor(level) - 1;
  return {
    shards: UPGRADE_SHARDS_BASE + Math.floor(n * UPGRADE_SHARDS_PER_LEVEL),
    coins: level <= UPGRADE_TAIL_FROM ? squareCoins(n) : squareCoins(UPGRADE_TAIL_FROM - 1) + UPGRADE_COINS_TAIL * (Math.floor(level) - UPGRADE_TAIL_FROM),
  };
}

export function canUpgrade(save: SaveData, id: WeaponId): boolean {
  const w = save.arsenal.weapons[id];
  if (!w || !w.owned) return false;
  const c = upgradeCost(w.level);
  return c !== null && w.shards >= c.shards && save.coins >= c.coins;
}

/** Guaranteed level-up: spends shards and coins. Returns false (nothing changed) if it cannot. */
export function upgradeWeapon(save: SaveData, id: WeaponId): boolean {
  if (!canUpgrade(save, id)) return false;
  const w = save.arsenal.weapons[id];
  const c = upgradeCost(w.level)!;
  w.shards -= c.shards;
  save.coins -= c.coins;
  w.level += 1;
  return true;
}

/** Selects an owned weapon; false for a locked one. */
export function selectWeapon(save: SaveData, id: WeaponId): boolean {
  if (!WEAPON_IDS.includes(id) || !save.arsenal.weapons[id].owned) return false;
  save.arsenal.selected = id;
  return true;
}

/**
 * The power number (shown beside each chapter's `RECOMMENDED_POWER`): the selected weapon's
 * damage at its level times one base for every weapon (the balance tests keep every weapon's
 * clear time within ±25 % of the others at the same level), plus a fixed amount per shop level.
 * Level 1 with no shop levels is 100; level 20 is 330; the shop adds up to 60 + 16 + 10 + 15.
 */
export const POWER_BASE = 100;
export const POWER_PER_UPGRADE = { hp: 5, coins: 2, reroll: 10, starter: 15 } as const;

export function powerOf(save: SaveData): number {
  const a = save.arsenal;
  const w = a.weapons[a.selected];
  const level = w && w.owned ? w.level : 1;
  let p = Math.round(POWER_BASE * weaponDamage(level));
  for (const id of Object.keys(POWER_PER_UPGRADE) as (keyof typeof POWER_PER_UPGRADE)[]) p += POWER_PER_UPGRADE[id] * Math.max(0, Math.floor(save.upgrades[id] ?? 0));
  return p;
}
