import type Phaser from 'phaser';
import { FOSSIL_BY_ID } from '../../../games/fosil/src/sim/data';
import { drawFossil, FOSSIL_SIZE } from '../../../games/fosil/src/art/fossils';
import { TEXTURES } from '../../../games/fosil/src/textures';
import { carve } from '../../../games/fosil/src/art/carve';
import { GIANTS } from '../../../games/fosil/src/art/giants';
import { visitorTexture } from '../../../games/fosil/src/art/hall';
import type { SkeletonId } from '../../../games/fosil/src/sim/skeletons';
import { studio, vector } from '../../tools/studio2d/core';


const tex = (key: string) => {
  const t = TEXTURES.find((x) => x.key === key);
  if (!t) throw new Error(`no texture ${key}`);
  return t;
};
studio({
  /** { k } the hall's visitor, painted k times as large as in the game */
  visitor: (s, i) => {
    const k = (i.k as number) ?? 3;
    const createCanvas = (key: string, w: number, h: number) => {
      const t = s.textures.createCanvas(key, w * k, h * k);
      t?.context.scale(k, k);
      return t;
    };
    const big = { textures: { exists: (key: string) => s.textures.exists(key), createCanvas } } as unknown as Phaser.Scene;
    return s.add.container(0, 0, [s.add.image(0, 0, visitorTexture(big))]);
  },
  /** { id, k } a finished giant of the hall, carved at k px per unit: its box fills the picture */
  giant: (s, i) => {
    const g = GIANTS[i.id as SkeletonId];
    const k = (i.k as number) ?? 3;
    const box = { x: g.box.l - 30, y: g.box.t - 30, w: g.box.r - g.box.l + 60, h: 60 - g.box.t };
    const key = `giant-${i.id as string}-${k}`;
    if (!s.textures.exists(key)) {
      const t = s.textures.createCanvas(key, Math.ceil(box.w * k), Math.ceil(box.h * k))!;
      for (const p of [...g.parts].sort((a, b) => a.z - b.z)) carve(t.context, p.shapes, box, k, g.tone, p.far ? 0.5 : 1);
      t.refresh();
    }
    return s.add.container(0, 0, [s.add.image(0, 0, key)]);
  },
  /** { id } one fossil of the museum */
  fossil: (s, i) => {
    const f = FOSSIL_BY_ID.get(i.id as string);
    if (!f) throw new Error(`no fossil ${i.id}`);
    return vector(s, { key: '', width: FOSSIL_SIZE, height: FOSSIL_SIZE, draw: (g) => drawFossil(g, f.art) });
  },
  tex: (s, i) => vector(s, tex(i.key as string)),
  /** the assistant as fx/Helper.ts puts it together: { tier, arm (radians) } */
  helper: (s, i) => {
    const t = (i.tier as number) ?? 4;
    const at = (key: string, x: number, y: number) => vector(s, tex(key)).setPosition(x, y);
    const arm = tex('helper-arm');
    const tool = tex(`tool-${t}`);
    const armBox = s.add.container(8, -44, [at('helper-arm', arm.width * 0.45, 0), at(`tool-${t}`, 18 + tool.width * 0.38, 0)]).setRotation((i.arm as number) ?? 0.5);
    return s.add.container(0, 0, [s.add.container(0, 60, [at('helper-body', 0, -35), armBox, at(`helper-head-${t}`, 0, -78)])]);
  },
});
