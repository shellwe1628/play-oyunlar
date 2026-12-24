/**
 * The duel's costumes (sim/duel.ts), all from the parts the archers already have: the five rivals
 * and the two-player pair, red on the left and blue on the right. Against the computer the left
 * archer is the player's own hero in the armour the save has earned (looks only: a duel has no
 * upgrades). The colours of the two sides are shared by the pennants, the arrows and the sparks.
 */
import type { World } from '@sim/world';
import type { RivalId } from '@sim/duel';
import { RIVALS } from '@sim/duel';
import type { Look } from './looks';
import { heroLook } from './looks';

/** Red (left) and blue (right): cloth, a deeper shade, and a light one for sparks and trails. */
export const SIDE = [
  { cloth: 0xd8343f, deep: 0x8f1a2a, light: 0xff8a80 },
  { cloth: 0x3f74e8, deep: 0x1f3c96, light: 0x8fc0ff },
] as const;

const pair = (n: string): string[] => [`${n}F`, `${n}B`];
const base: Omit<Look, 'parts' | 'paint' | 'rim'> = { bow: 0xb9713a, capped: null, brow: 'foe', glare: false, noMouth: false, boss: false };

const RIVAL_LOOKS: Record<RivalId, Look> = {
  // the apprentice: a borrowed cap, freckles, more arrows than sense
  pip: { ...base, brow: 'hero', rim: 0xeaffc8, parts: ['hair', 'hat_cap', 'blush', 'freckles', 'quiver', 'strap', 'pouch'], paint: { dye: 0x7cc043, dye2: 0x3f7a22, accent: 0xffd23e, accent2: 0xcf8f14, trim: 0xfff3cf, hair: 0xd8682a, skin: 0xf9c39c, blush: 0xf08a72, pants: 0x6b5236 } },
  // the sweet maker: turban, a proud beard, rose-pink silk
  lokum: { ...base, bow: 0xffc93c, rim: 0xffe3ee, noMouth: true, parts: ['hat_turban', 'beard', 'blush', 'robe', 'sash'], paint: { dye: 0xf2799f, dye2: 0xa8335f, accent: 0x7a3fa8, accent2: 0x4e2472, trim: 0xfff2da, hair: 0x4a2a22, skin: 0xe0a06c, blush: 0xd8745a, bone: 0xfff2da, glow: 0x5ee0c8, steel: 0xffd36a, gold: 0xffd36a } },
  // granny gale: a storm hat over snow-white hair, a scarf that never hangs still
  gale: { ...base, bow: 0x9fe6ff, rim: 0xe6fbff, parts: ['hair', 'hat_wizard', 'blush', 'scarf', 'scarftail', 'robe', 'mantle'], paint: { dye: 0x3fb6c9, dye2: 0x1d6a86, accent: 0xffa53c, accent2: 0xc8641a, trim: 0xf4fbff, hair: 0xf2f4fb, skin: 0xf3c4a2, blush: 0xf09a84, glow: 0x9ff2ff, leather: 0x8a5a34 } },
  // iron pan: every plate in the kitchen, and two coals for eyes
  pan: { ...base, bow: 0x6a4a8c, rim: 0xffc48a, glare: true, parts: ['helm_great', 'gorget', 'cuirass', 'tassets', 'sash', ...pair('bracer'), ...pair('greave'), ...pair('sabaton'), ...pair('pauldron')], paint: { dye: 0x3c4152, dye2: 0x232737, accent: 0xe0662a, accent2: 0x9c3a14, steel: 0x8792a8, steel2: 0x4a5266, gold: 0xe0813a, glow: 0xffa03a, pants: 0x2a2c38 } },
  // champion altay: gold plate, a crest and a crimson cape
  altay: { ...base, bow: 0xffc93c, brow: 'boss', rim: 0xfff0b0, parts: ['helm', 'plume', 'gorget', 'cape', 'cuirass', 'tassets', ...pair('bracer'), ...pair('greave'), ...pair('sabaton'), ...pair('pauldron')], paint: { dye: 0x8a1f3a, dye2: 0x561024, accent: 0xb5203c, accent2: 0x74112a, steel: 0xffcf5a, steel2: 0xc08420, gold: 0xfff4cf, trim: 0xfff0cf, hair: 0x2c1c1a, skin: 0xd59a6a, pants: 0x3a1a26 } },
};

const PAIR: readonly [Look, Look] = [
  { ...base, brow: 'hero', rim: 0xffd9c8, parts: ['hair', 'hat_hero', 'blush', 'freckles', 'quiver', 'strap', 'cape', ...pair('bracer')], paint: { dye: SIDE[0].cloth, dye2: SIDE[0].deep, accent: 0xffd25a, accent2: 0xc98a1c, trim: 0xfff0cf, hair: 0x6b3a22, skin: 0xf6b88c, blush: 0xe98269, pants: 0x4a2f33 } },
  { ...base, brow: 'hero', rim: 0xd4e6ff, parts: ['helm', 'crest', 'blush', 'quiver', 'strap', 'cape', ...pair('bracer')], paint: { dye: SIDE[1].cloth, dye2: SIDE[1].deep, accent: 0xffd25a, accent2: 0xc98a1c, trim: 0xf0f6ff, hair: 0x2f2028, skin: 0xd29160, blush: 0xb86a48, steel: 0xb9cdf2, steel2: 0x6c84b8, pants: 0x2a3560 } },
];

/** The arena's wardrobe, by the number a player's card carries (NET.looks of them): the hunter in its side's colour, the hero, the rivals. */
const ARENA_LOOKS: readonly Look[] = [PAIR[0], heroLook(0), ...(['pip', 'lokum', 'gale', 'pan', 'altay'] as const).map((id) => RIVAL_LOOKS[id])];
export const WARDROBE = ARENA_LOOKS.length;

/** How a side of the duel is dressed; `armour`: the pieces of plate the player's save shows. */
export function duelLook(w: World, side: 0 | 1, armour: number): Look {
  const d = w.duel!;
  if (d.arena) {
    const n = d.arena.looks[side] % WARDROBE;
    return n === 0 ? PAIR[side] : ARENA_LOOKS[n]!;
  }
  if (d.rival < 0) return PAIR[side];
  return side === 0 ? heroLook(armour) : RIVAL_LOOKS[RIVALS[d.rival]!.id];
}
