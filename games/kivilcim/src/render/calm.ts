import { getContext } from '@oyun/core';
import type Phaser from 'phaser';

/** Reduced motion is on (system setting): no wipes, no big flashes, no ambient drift. */
export function isCalm(scene: Phaser.Scene): boolean {
  return getContext(scene.game).reducedMotion;
}
