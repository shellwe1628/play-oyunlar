import { label, shade, type OyunScene } from '@oyun/core';
import { WEEK, type WeekCell } from '@oyun/core/pure';
import type Phaser from 'phaser';
import { at, WEEK_GIFTS } from '../sim/data';
import { PALETTE } from '../textures';
import { big, fitText } from './ui';

const W = 146;
const H = 168;
const GAP = 10;

/** Size of the seven cells together: four above, two and a double-wide seventh day below. */
export const WEEK_GRID = { width: W * 4 + GAP * 3, height: H * 2 + GAP } as const;

export interface WeekGrid {
  box: Phaser.GameObjects.Container;
  /** The tick on each cell (invisible while the day is not taken). */
  ticks: Phaser.GameObjects.Container[];
}

/** The seven days of the calendar, centred on (0, 0): what each gives, what is taken, what is today's. */
export function weekGrid(scene: OyunScene, cells: readonly WeekCell[], today: number, blockDust: number): WeekGrid {
  const box = scene.add.container(0, 0);
  const ticks: Phaser.GameObjects.Container[] = [];
  for (let i = 0; i < WEEK; i++) {
    const gift = at(WEEK_GIFTS, i);
    const grand = i === WEEK - 1;
    const w = grand ? W * 2 + GAP : W;
    const x = -WEEK_GRID.width / 2 + (i < 4 ? i : i - 4) * (W + GAP) + w / 2;
    const y = i < 4 ? -(H + GAP) / 2 : (H + GAP) / 2;
    const cell = at(cells, i);
    const now = i === today;
    const g = scene.add.graphics();
    const face = now ? 0xffffff : grand ? 0xffe9b8 : cell === 'taken' ? 0xd9efe2 : PALETTE.paperDark;
    g.fillStyle(shade(face, -0.25), 1).fillRoundedRect(x - w / 2, y - H / 2 + 6, w, H - 2, 20);
    g.fillStyle(face, 1).fillRoundedRect(x - w / 2, y - H / 2, w, H - 4, 20);
    if (now) g.lineStyle(5, PALETTE.coral, 1).strokeRoundedRect(x - w / 2 + 2, y - H / 2 + 2, w - 4, H - 8, 18);
    box.add(g);
    box.add(fitText(label(scene, x, y - H / 2 + 24, now ? scene.t('daily.today') : scene.t('daily.day', { n: i + 1 }), { size: 24, color: PALETTE.ink }), w - 16));
    // dust is in every gift; cores make a day worth waiting for
    const row = (cx: number, icon: string, scale: number, text: string): void => {
      box.add([scene.add.image(cx, y - 14, icon).setScale(scale), fitText(label(scene, cx, y + 26, text, { size: 26, color: PALETTE.ink }), W - 16)]);
    };
    const dust = `+${big(scene, gift.dustBlocks * blockDust)}`;
    if (grand) {
      row(x - 70, 'ico-dust', 1.2, dust);
      row(x + 70, 'ico-core', 1.2, `+${gift.cores}`);
    } else if (gift.cores > 0) {
      box.add([scene.add.image(x - 26, y - 14, 'ico-dust').setScale(0.95), scene.add.image(x + 28, y - 14, 'ico-core').setScale(0.95), fitText(label(scene, x, y + 26, `${dust} · +${gift.cores}`, { size: 24, color: PALETTE.ink }), W - 14)]);
    } else row(x, 'ico-dust', 1.15, dust);
    const luck = label(scene, x, y + 56, scene.t('daily.luck', { m: Math.round(gift.boostSeconds / 60) }), { size: 20, color: PALETTE.luckInk });
    box.add(fitText(luck, w - 14));
    const tick = scene.add.container(x + w / 2 - 20, y - H / 2 + 20);
    const tg = scene.add.graphics();
    tg.fillStyle(0xffffff, 1).fillCircle(0, 0, 21);
    tg.fillStyle(PALETTE.mint, 1).fillCircle(0, 0, 17);
    tg.lineStyle(5, 0xffffff, 1).beginPath().moveTo(-8, 0).lineTo(-2, 7).lineTo(9, -6).strokePath();
    tick.add(tg).setVisible(cell === 'taken');
    ticks.push(tick);
  }
  box.add(ticks);
  return { box, ticks };
}
