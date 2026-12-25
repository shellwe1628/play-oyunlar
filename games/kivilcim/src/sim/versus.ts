/**
 * What both sides of a live race agree on (pure): the shaft of a round, the kit, and how a place in
 * it is written into a sample. Changing any of it changes the race: raise `RACES.kivilcim.version`
 * (@oyun/core/race) with it, so that an old app and a new one are not paired on different ground.
 */
import { challengeSeed } from '@oyun/core/pure';
import { SHAFT_W } from './constants';
import { PX_PER_M } from './dare';
import { buildEndless, type EndlessTrack } from './endless';
import type { PowerLevels } from './powers';

/** The same upgrade levels for everybody, whatever was bought in the shop. */
export const VERSUS_POWER: Readonly<PowerLevels> = { shield: 1, magnet: 0, slow: 1 };

/** Shaft for the longest round (150 s on fast gates and all), built in one go. */
export const VERSUS_SEGMENTS = 64;

let last: { seed: number; built: EndlessTrack } | null = null;
/**
 * The round's shaft, shown straight: no view twists, where a rival beside you would be hard to
 * follow, and no gems, because a race pays none. The last one is kept: the player and the computer
 * climb the same object.
 */
export function versusTrack(raw: number): EndlessTrack {
  const seed = challengeSeed(raw);
  if (last?.seed !== seed) {
    const built = buildEndless(seed, { segments: VERSUS_SEGMENTS, powers: true, twists: false });
    built.track.gems = [];
    last = { seed, built };
  }
  return last.built;
}

export const heightM = (y: number): number => Math.max(0, Math.floor(y / PX_PER_M));

/** Sideways place in the shaft as a sample carries it (0 … 9999), and back. */
export const screenX = (x: number): number => Math.round((Math.min(SHAFT_W, Math.max(0, x)) / SHAFT_W) * 9999);
export const shaftX = (sx: number): number => (sx / 9999) * SHAFT_W;
