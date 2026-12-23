import { FOSSIL_BY_ID } from '../../../games/fosil/src/sim/data';
import { drawFossil, FOSSIL_SIZE } from '../../../games/fosil/src/art/fossils';
import { TEXTURES } from '../../../games/fosil/src/textures';
import { studio, vector } from '../../tools/studio2d/core';


const tex = (key: string) => {
  const t = TEXTURES.find((x) => x.key === key);
  if (!t) throw new Error(`no texture ${key}`);
  return t;
};
studio({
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
