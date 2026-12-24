import Phaser from 'phaser';

/** Every visible text under `roots` with its place on the page: the tests check that none cover each other. */
export function textBoxes(roots: readonly Phaser.GameObjects.GameObject[]): { t: string; x: number; y: number; w: number; h: number; f: number }[] {
  const out: { t: string; x: number; y: number; w: number; h: number; f: number }[] = [];
  const walk = (o: Phaser.GameObjects.GameObject): void => {
    if (!(o as unknown as { visible?: boolean }).visible || (o as unknown as { alpha?: number }).alpha === 0) return;
    if (o instanceof Phaser.GameObjects.Container) o.list.forEach(walk);
    else if (o instanceof Phaser.GameObjects.Text && o.text !== '') {
      const b = o.getBounds();
      out.push({ t: o.text, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), f: Math.round(parseFloat(String(o.style.fontSize)) * (b.height / Math.max(1, o.height))) });
    }
  };
  roots.forEach(walk);
  return out;
}
