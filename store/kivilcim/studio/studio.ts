import { Boss } from '../../../games/kivilcim/src/render/Boss';
import { Trail } from '../../../games/kivilcim/src/render/Trail';
import { SHAPES, TIERS, TRAILS } from '../../../games/kivilcim/src/sim/skins';
import { TEXTURES } from '../../../games/kivilcim/src/textures';
import type Phaser from 'phaser';
import { studio, vector } from '../../tools/studio2d/core';

const tex = (key: string) => {
  const t = TEXTURES.find((x) => x.key === key);
  if (!t) throw new Error(`no texture ${key}`);
  return t;
};
studio({
  tex: (s, i) => vector(s, tex(i.key as string)),
  /**
   * The spark on its trail, drawn by the game's Trail: { trail, shape, legs } where legs are the
   * horizontal steps flown before the head (px, + = right), newest first; every leg climbs at 45°.
   */
  spark: (s, i) => {
    const def = TRAILS.find((t) => t.id === i.trail)!;
    const g = s.add.graphics();
    const t = new Trail(g);
    t.head0 = def.head;
    t.tail0 = def.tail;
    t.style = def.style;
    t.tier = TIERS.indexOf(def.tier as never);
    t.pulse = 0.6;
    t.boost = (i.boost as number) ?? 1.3;
    t.length = (i.length as number) ?? 920;
    // back along the path, then replayed in order
    const pts: [number, number][] = [[0, 0]];
    for (const leg of (i.legs as number[]) ?? [-160, 220, -200, 240]) {
      const [x, y] = pts.at(-1)!;
      const n = Math.max(1, Math.round(Math.abs(leg) / 36));
      for (let k = 1; k <= n; k++) pts.push([x - (leg * k) / n, y - (Math.abs(leg) * k) / n]);
    }
    const flown = pts.reverse();
    t.reset(...flown[0]!);
    for (const [x, y] of flown.slice(1, -1)) t.push(x, y);
    t.draw(0, 0);
    const shape = SHAPES.findIndex((x) => x.id === (i.shape ?? 'orb'));
    const parts: Phaser.GameObjects.GameObject[] = [g];
    if (!i.noHead) parts.push(vector(s, tex(`spark-${shape}`)).setScale((i.head as number) ?? 1.3).setAngle((i.turn as number) ?? 0));
    return s.add.container(0, 0, parts);
  },
  /** the finale's eye: { world, cracks } */
  boss: (s, i) => {
    if (!s.textures.exists('glow')) s.textures.createCanvas('glow', 4, 4);
    const label = s.add.text(0, 0, '');
    const b = new Boss(s, 0, 0, label);
    b.setLevel((i.world as number) ?? 3, true);
    for (let k = 0; k < ((i.cracks as number) ?? 2); k++) b.damage(0.7);
    b.update((i.look as number) ?? 0, 0, (i.now as number) ?? 0, 1, -9999, -9999, 1);
    const own = b as unknown as { g: Phaser.GameObjects.Graphics; glow: Phaser.GameObjects.Image };
    own.glow.setVisible(false);
    b.bar.setVisible(false);
    return s.add.container(0, 0, [own.g]);
  },
});
