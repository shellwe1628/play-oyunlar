/**
 * Poster studio for the Phaser games: draws a game's own code-drawn art (its texture recipes and
 * render classes) as vectors at poster size on a transparent ground. A game's studio
 * (store/<slug>/studio/studio.ts) says how each kind of item is drawn. Nothing here ships.
 */
import Phaser from 'phaser';
import type { TextureRecipe } from '@oyun/core';

export interface Item {
  kind: string;
  x?: number;
  y?: number;
  scale?: number;
  /** degrees */
  rot?: number;
  alpha?: number;
  [key: string]: unknown;
}
export interface Shot {
  w: number;
  h: number;
  items: Item[];
}
export type Draw = (scene: Phaser.Scene, item: Item) => Phaser.GameObjects.Container | Phaser.GameObjects.Graphics;

// The games draw for a 160 px picture; at poster size their curves would show corners. Long point
// lists get a smooth curve through the same points (sharp corners stay), ellipses more of them.
type P = { x: number; y: number };
function curve(pts: P[], closed: boolean): P[] {
  const n = pts.length;
  if (n < 12) return pts;
  const at = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
  const tan = (i: number): P => {
    const [a, b, c] = [at(i - 1), at(i), at(i + 1)];
    let d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
    d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    return d > 0.7 ? { x: 0, y: 0 } : { x: (c.x - a.x) / 2, y: (c.y - a.y) / 2 };
  };
  const out: P[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p, q, m, k] = [at(i), at(i + 1), tan(i), tan(i + 1)];
    for (let j = 0; j < 6; j++) {
      const t = j / 6;
      const [a, b, c, d] = [2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, 3 * t * t - 2 * t ** 3, t ** 3 - t * t];
      out.push({ x: a * p.x + b * m.x + c * q.x + d * k.x, y: a * p.y + b * m.y + c * q.y + d * k.y });
    }
  }
  if (!closed) out.push(at(n - 1));
  return out;
}
const proto = Phaser.GameObjects.Graphics.prototype;
const { fillPoints, strokePoints, fillEllipse, strokeEllipse } = proto;
proto.fillPoints = function (p, a, b, e) {
  return fillPoints.call(this, curve(p as P[], true) as never, a, b, e);
};
proto.strokePoints = function (p, a, b, e) {
  return strokePoints.call(this, curve(p as P[], !!a) as never, a, b, e);
};
proto.fillEllipse = function (x, y, w, h) {
  return fillEllipse.call(this, x, y, w, h, 128);
};
proto.strokeEllipse = function (x, y, w, h) {
  return strokeEllipse.call(this, x, y, w, h, 128);
};

/** a texture recipe as a live vector drawing, its middle at the origin */
export function vector(scene: Phaser.Scene, r: TextureRecipe): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  r.draw(g);
  g.setPosition(-r.width / 2, -r.height / 2);
  return scene.add.container(0, 0, [g]);
}

export function studio(kinds: Record<string, Draw>): void {
  let scene: Phaser.Scene;
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    width: 400,
    height: 400,
    transparent: true,
    banner: false,
    audio: { noAudio: true },
    render: { antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true },
    scene: {
      create(this: Phaser.Scene) {
        scene = this;
        (window as unknown as { studio: unknown }).studio = { shoot };
      },
    },
  });
  async function shoot(s: Shot): Promise<void> {
    scene.children.removeAll(true);
    game.scale.resize(s.w, s.h);
    scene.cameras.main.setSize(s.w, s.h);
    for (const i of s.items) {
      const make = kinds[i.kind];
      if (!make) throw new Error(`studio: no kind ${i.kind}`);
      const o = make(scene, i);
      o.setPosition(i.x ?? s.w / 2, i.y ?? s.h / 2);
      o.setScale((o.scaleX || 1) * (i.scale ?? 1), (o.scaleY || 1) * (i.scale ?? 1));
      o.setAngle(i.rot ?? 0);
      o.setAlpha(i.alpha ?? 1);
    }
    await new Promise<void>((r) => game.events.once('postrender', () => r()));
  }
}
