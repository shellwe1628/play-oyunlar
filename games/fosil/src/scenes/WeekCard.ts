import { label, type OyunScene } from '@oyun/core';
import { WEEK, type WeekCell } from '@oyun/core/pure';
import type Phaser from 'phaser';
import { at, WEEK_GIFTS } from '../sim/data';
import { FRAME, PALETTE } from '../textures';
import { big, fitText, tick } from './ui';

const W = 592;
const H = 66;
/** The seventh day, the deepest, is thicker. */
const GRAND = 88;
const COL = 84;

/** Size of the seven beds together. */
export const WEEK_GRID = { width: W, height: H * (WEEK - 1) + GRAND } as const;

export interface WeekGrid {
  box: Phaser.GameObjects.Container;
  /** The tick on each day (invisible while the day is not taken). */
  ticks: Phaser.GameObjects.Container[];
}

/**
 * The week as a stratigraphic log, centred on (0, 0): one bed a day, dug from the top down, each in
 * the map colour of its layer, with what it gives. Today's bed is lit.
 */
export function weekGrid(scene: OyunScene, cells: readonly WeekCell[], today: number, blockDust: number): WeekGrid {
  const box = scene.add.container(0, 0);
  const ticks: Phaser.GameObjects.Container[] = [];
  const left = -W / 2;
  for (let i = 0; i < WEEK; i++) {
    const gift = at(WEEK_GIFTS, i);
    const h = i === WEEK - 1 ? GRAND : H;
    const y = -WEEK_GRID.height / 2 + i * H;
    const mid = y + h / 2;
    const taken = at(cells, i) === 'taken';
    const now = i === today;
    const g = scene.add.graphics();
    g.fillStyle(now ? PALETTE.yellow : i % 2 ? PALETTE.paper : PALETTE.paperDark, 1).fillRect(left, y, W, h);
    g.fillStyle(at(FRAME, i), 1).fillRect(left, y, COL, h);
    g.fillStyle(PALETTE.ink, 0.8).fillRect(left, y + h - 2, W, 2);
    box.add(g);
    if (!taken) box.add(label(scene, left + COL / 2, mid, String(i + 1), { size: h > H ? 44 : 32, color: 0xffffff, display: true }));
    // dust is in every gift; cores make a day worth waiting for
    const ink = taken && !now ? PALETTE.inkSoft : PALETTE.ink;
    const put = (x: number, icon: string, text: string): void => {
      box.add([scene.add.image(x, mid, icon).setScale(0.95), fitText(label(scene, x + 28, mid, text, { size: 30, color: ink, display: true }).setOrigin(0, 0.5), 130)]);
    };
    put(left + COL + 38, 'ico-dust', `+${big(scene, gift.dustBlocks * blockDust)}`);
    if (gift.cores > 0) put(left + COL + 226, 'ico-core', `+${gift.cores}`);
    box.add(fitText(label(scene, left + W - 20, mid, scene.t('daily.luck', { m: Math.round(gift.boostSeconds / 60) }), { size: 25, color: now ? PALETTE.ink : PALETTE.luckInk }).setOrigin(1, 0.5), 170));
    const mark = scene.add.container(left + COL / 2, mid);
    const tg = scene.add.graphics();
    tick(tg, 0, 0, 1.25);
    mark.add(tg).setVisible(taken);
    ticks.push(mark);
  }
  box.add(ticks);
  return { box, ticks };
}
