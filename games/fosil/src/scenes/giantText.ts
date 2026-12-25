import type { OyunScene } from '@oyun/core';
import type { DigSim } from '../sim/dig';
import { skeletonDone, type SkeletonDef } from '../sim/skeletons';
import { mult } from './ui';

/** "2:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What a skeleton's bonus changes for this player, before and after, in numbers. */
export function giantBonusText(scene: OyunScene, sim: DigSim, s: SkeletonDef): string {
  const { kind, value } = s.bonus;
  const pair = (now: number, unit = 1): { a: string; b: string } => {
    const from = skeletonDone(sim.bones, s.id) ? now - value : now;
    return { a: mult(scene, from / unit), b: mult(scene, (from + value) / unit) };
  };
  switch (kind) {
    case 'away':
      return scene.t('gb.away', pair(sim.offlineEfficiency, 0.01));
    case 'rush':
      return scene.t('gb.rush', pair(sim.rushSeconds));
    case 'cap':
      return scene.t('gb.cap', pair(sim.offlineCap, 60));
    case 'sharp':
      return scene.t('gb.sharp', pair(sim.weakStart));
    case 'again': {
      // this one takes time off
      const from = (sim.rushEvery + (skeletonDone(sim.bones, s.id) ? value : 0)) / 3600;
      return scene.t('gb.again', { a: mult(scene, from), b: mult(scene, from - value / 3600) });
    }
    case 'luck':
      return scene.t('gb.luck', { b: mult(scene, value) });
  }
}
