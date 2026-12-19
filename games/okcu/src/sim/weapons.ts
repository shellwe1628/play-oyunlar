/**
 * The six weapons (pure data + curves). The bow keeps the old +25 damage ceiling as level 20:
 * one damage curve for every weapon, levels 1 … 20.
 */
import { BOW_MAX, bowDamage } from './bow';
import { ENEMY_DAMAGE, HARD_HEAD_MUL } from './combat';

export type WeaponId = 'bow' | 'crossbow' | 'spear' | 'boomerang' | 'sling' | 'firework';
export const WEAPON_IDS: readonly WeaponId[] = ['bow', 'crossbow', 'spear', 'boomerang', 'sling', 'firework'];
export type Projectile = 'arrow' | 'bolt' | 'spear' | 'boomerang' | 'pebble' | 'rocket';
/**
 * Each weapon's signature (hard, the 3D build): the one thing only it does, shown on its card and
 * deepened by the run's mastery card (cards.ts `mastery`). See `TRAIT` for the numbers.
 * - twin (bow): every TRAIT.twinEvery-th shot looses a second arrow right behind the first
 * - headhunter (crossbow): head hits count ×headMul (a bolt flies flat and fast, so it can aim for them)
 * - skewer (spear): passes through one archer and shoves hard (pierce + impulse)
 * - return (boomerang): flies out and back, past walls and ledges, striking on both legs
 * - daze (sling): a pebble hit breaks any draw (elites' too) and keeps the archer from drawing for TRAIT.daze s
 * - blaze (firework): the burst sets everyone it catches alight
 */
export type WeaponTrait = 'twin' | 'headhunter' | 'skewer' | 'return' | 'daze' | 'blaze';

export interface WeaponDef {
  id: WeaponId;
  projectile: Projectile;
  speedMul: number;
  gravityMul: number;
  reloadMul: number;
  dmgMul: number;
  impulseMul: number;
  /** extra targets a flight passes through */
  pierce: number;
  bounces: number;
  /** multiplies the normal head damage (1 = usual head bonus) */
  headMul: number;
  /** how strongly the wind pushes the projectile */
  windMul: number;
  /** chapter index (0 = meadow … 5 = sky) whose boss unlocks it; null = always owned */
  unlockBoss: number | null;
  /** its signature (hard only) */
  trait: WeaponTrait;
}

/**
 * The signatures' numbers. Mastery (the run's weapon card, up to MASTERY_MAX) deepens each:
 * twin every 4 → 3 → 2 shots; crossbow head ×1.5 → 1.75 → 2; spear +1 pierce and ×1.25 shove a
 * stack; boomerang return ×1.2 and +12 % damage a stack; daze +0.45 s a stack; blaze +1.5 burn dps
 * and +0.5 s a stack (and the burst ×1.1 wider).
 */
export const TRAIT = {
  twinEvery: 5,
  /** the twin arrow hits for this share of a full arrow */
  twinShare: 0.6,
  crossbowHead: 1.5,
  daze: 0.7,
  /** burn damage a second as a share of a body hit's weapon multiplier (dps × dmgMul) */
  blazeDps: 4,
  blazeTime: 2,
} as const;
export const MASTERY_MAX = 2;

/** Sling: a head hit is worth exactly a chest hit under the 3D build's hard rules. */
export const SLING_HEAD_MUL = ENEMY_DAMAGE.body / (ENEMY_DAMAGE.head * HARD_HEAD_MUL);

const BASE = { speedMul: 1, gravityMul: 1, reloadMul: 1, dmgMul: 1, impulseMul: 1, pierce: 0, bounces: 0, headMul: 1, windMul: 1 };

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  bow: { ...BASE, id: 'bow', projectile: 'arrow', unlockBoss: null, trait: 'twin' },
  crossbow: { ...BASE, id: 'crossbow', projectile: 'bolt', speedMul: 1.3, gravityMul: 0.45, reloadMul: 1.6, windMul: 0.4, headMul: TRAIT.crossbowHead, unlockBoss: 0, trait: 'headhunter' },
  spear: { ...BASE, id: 'spear', projectile: 'spear', speedMul: 0.9, gravityMul: 0.9, impulseMul: 2.9, dmgMul: 1.35, pierce: 1, unlockBoss: 1, trait: 'skewer' },
  boomerang: { ...BASE, id: 'boomerang', projectile: 'boomerang', dmgMul: 0.6, unlockBoss: 2, trait: 'return' },
  sling: { ...BASE, id: 'sling', projectile: 'pebble', dmgMul: 0.65, bounces: 2, headMul: SLING_HEAD_MUL, unlockBoss: 4, trait: 'daze' },
  firework: { ...BASE, id: 'firework', projectile: 'rocket', gravityMul: 0.15, reloadMul: 1.8, dmgMul: 2.4, unlockBoss: 3, trait: 'blaze' },
};

export const WEAPON_MAX = 20;

const clampLevel = (l: number): number => Math.max(1, Math.min(WEAPON_MAX, Math.floor(l)));

/**
 * Damage multiplier at a weapon level: the bow curve sampled at x = (L-1) × 25/19, linearly
 * interpolated between neighbouring bow levels, rounded UP to 2 decimals (never below the bow).
 */
export function weaponDamage(level: number): number {
  const x = ((clampLevel(level) - 1) * BOW_MAX) / (WEAPON_MAX - 1);
  const lo = Math.floor(x);
  const hi = Math.min(BOW_MAX, lo + 1);
  const v = bowDamage(lo) + (bowDamage(hi) - bowDamage(lo)) * (x - lo);
  return Math.ceil(v * 100 - 1e-9) / 100;
}

/** Save migration: the lowest weapon level that hits at least as hard as old bow +N. */
export function levelForBow(bowLevel: number): number {
  const want = bowDamage(bowLevel);
  for (let l = 1; l <= WEAPON_MAX; l++) if (weaponDamage(l) >= want - 1e-9) return l;
  return WEAPON_MAX;
}

/** Largest old bow +N whose damage does not exceed this weapon level's (rank points). */
export function bowEquivalent(level: number): number {
  const d = weaponDamage(level);
  let n = 0;
  for (let k = 0; k <= BOW_MAX; k++) if (bowDamage(k) <= d + 1e-9) n = k;
  return n;
}

/** `pierce` / `bounces` are absolute totals (base included); the multipliers are perk-only (times WEAPONS[id].reloadMul etc.). */
export interface WeaponPerks {
  pierce: number;
  bounces: number;
  reloadMul: number;
  returnSpeedMul: number;
  blastRadiusMul: number;
}

/**
 * Perks step up at levels 5, 10, 15 and 20 (s = steps reached, 0 … 4); only each weapon's own
 * perk moves, the rest stay neutral (0 / 1):
 * - crossbow: reload ×(1 − 0.05 s) (down to 0.80)
 * - spear: +1 pierce at levels 10 and 20
 * - boomerang: return flight ×(1 + 0.1 s)
 * - sling: +1 bounce at levels 10 and 20
 * - firework: blast radius ×(1 + 0.08 s)
 */
export function weaponPerks(id: WeaponId, level: number): WeaponPerks {
  const s = Math.floor(clampLevel(level) / 5);
  const w = WEAPONS[id];
  return {
    pierce: w.pierce + (id === 'spear' ? Math.floor(s / 2) : 0),
    bounces: w.bounces + (id === 'sling' ? Math.floor(s / 2) : 0),
    reloadMul: id === 'crossbow' ? 1 - 0.05 * s : 1,
    returnSpeedMul: id === 'boomerang' ? 1 + 0.1 * s : 1,
    blastRadiusMul: id === 'firework' ? 1 + 0.08 * s : 1,
  };
}

/** What a weapon's signature does with `m` mastery cards (0 … MASTERY_MAX), hard only; neutral elsewhere. */
export interface TraitStats {
  /** every n-th shot looses a twin arrow (0 = never) */
  twinEvery: number;
  /** multiplies the weapon's own head multiplier */
  headMul: number;
  /** extra pierce and shove multiplier on top of the weapon's */
  pierce: number;
  impulseMul: number;
  /** boomerang: return flight speed and damage multipliers */
  returnMul: number;
  dmgMul: number;
  /** sling: seconds a hit keeps an archer from drawing (0 = none) */
  daze: number;
  /** firework: burn the burst lights (0 dps = none) and its radius multiplier */
  blazeDps: number;
  blazeTime: number;
  blastMul: number;
}

export function traitStats(id: WeaponId, mastery: number): TraitStats {
  const m = Math.max(0, Math.min(MASTERY_MAX, Math.floor(mastery)));
  const out: TraitStats = { twinEvery: 0, headMul: 1, pierce: 0, impulseMul: 1, returnMul: 1, dmgMul: 1, daze: 0, blazeDps: 0, blazeTime: 0, blastMul: 1 };
  switch (WEAPONS[id].trait) {
    case 'twin':
      out.twinEvery = TRAIT.twinEvery - m;
      break;
    case 'headhunter':
      // the weapon's own ×1.5 grows to ×1.75 and ×2
      out.headMul = (TRAIT.crossbowHead + 0.25 * m) / TRAIT.crossbowHead;
      break;
    case 'skewer':
      out.pierce = m;
      out.impulseMul = 1.25 ** m;
      break;
    case 'return':
      out.returnMul = 1.2 ** m;
      out.dmgMul = 1 + 0.12 * m;
      break;
    case 'daze':
      out.daze = TRAIT.daze + 0.45 * m;
      break;
    case 'blaze':
      out.blazeDps = TRAIT.blazeDps + 1.5 * m;
      out.blazeTime = TRAIT.blazeTime + 0.5 * m;
      out.blastMul = 1.1 ** m;
      break;
  }
  return out;
}
