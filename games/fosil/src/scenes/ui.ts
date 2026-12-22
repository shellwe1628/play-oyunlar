import { cssColor, label, platePoints, shade, touchHitSize, type OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import { TIERS, type Fossil, at } from '../sim/data';
import type { FindSource } from '../sim/dig';
import { countKey, formatBig, formatOddsNumber, type Lang } from '../sim/format';
import { lithKey } from '../art/lithology';
import { fossilKey, FRAME, PALETTE, ROCK } from '../textures';

export function lang(scene: OyunScene): Lang {
  return scene.oyun.lang === 'tr' ? 'tr' : 'en';
}

export function big(scene: OyunScene, n: number): string {
  return formatBig(n, lang(scene));
}

/** "1 in 250" / "250'de 1". */
export function oddsText(scene: OyunScene, odds: number): string {
  return scene.t('odds.line', { n: formatOddsNumber(odds, lang(scene)) });
}

export function fossilName(scene: OyunScene, f: Fossil): string {
  return scene.t(`fossil.${f.id}`);
}

export function tierName(scene: OyunScene, f: Fossil): string {
  return scene.t(`tier.${at(TIERS, f.tier).id}`);
}

/** Multiplier with up to 2 decimals, trailing zeros trimmed: ×2, ×1.25, ×12.5. */
export function mult(scene: OyunScene, x: number): string {
  const s = x >= 100 ? String(Math.round(x)) : x >= 10 ? x.toFixed(1) : x.toFixed(2);
  const trimmed = s.includes('.') ? s.replace(/\.?0+$/, '') : s;
  return lang(scene) === 'tr' ? trimmed.replace('.', ',') : trimmed;
}

/** Text with the game font and a dark outline, for text over busy art. */
export function outlined(scene: Phaser.Scene, x: number, y: number, text: string, size: number, color: number = 0xffffff, stroke = 8): Phaser.GameObjects.Text {
  const t = label(scene, x, y, text, { size, color });
  t.setStroke(cssColor(PALETTE.shadow), stroke);
  return t;
}

/**
 * A bright accent (a rarity, a rank) as ink on paper: the same hue, darkened until it reads
 * (contrast 4 against the card).
 */
export function onPaper(color: number): number {
  let c = color;
  for (let i = 0; i < 12 && contrast(c, PALETTE.paper) < 4; i++) c = shade(c, -0.09);
  return c;
}

/** WCAG contrast of two colours, 1 to 21. */
export function contrast(a: number, b: number): number {
  const lum = (c: number): number => {
    const ch = (v: number): number => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * ch((c >> 16) & 255) + 0.7152 * ch((c >> 8) & 255) + 0.0722 * ch(c & 255);
  };
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** A broken rock edge: how far it reaches at each step along the width (fixed, so nothing flickers). */
const RAGGED = [7, 12, 9, 15, 10, 6, 13, 8, 14, 11, 5, 12, 16, 9] as const;

/**
 * A slab of rock across the whole width: header or footer, broken off towards the page, with a
 * layer's rock pattern; `own` gives it the layer's own colour too (the dig screen).
 * `setLayer` repaints it when the dig moves on.
 */
export class FrameBand extends Phaser.GameObjects.Container {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly rock: Phaser.GameObjects.TileSprite;
  private shown = -1;

  constructor(scene: Phaser.Scene, y: number, private readonly h: number, private readonly seam: 'top' | 'bottom', layer: number, private readonly own = false) {
    super(scene, 0, y);
    const w = scene.scale.gameSize.width;
    this.g = scene.add.graphics();
    this.rock = scene.add.tileSprite(0, 0, w, h, lithKey(layer)).setOrigin(0).setAlpha(0.16);
    this.add([this.g, this.rock]);
    this.setLayer(layer);
    scene.add.existing(this);
  }

  setLayer(layer: number): this {
    if (layer === this.shown) return this;
    this.shown = layer;
    const color = this.own ? at(FRAME, layer) : ROCK;
    const w = this.scene.scale.gameSize.width;
    const out = this.seam === 'bottom' ? 1 : -1;
    const edge = this.seam === 'bottom' ? this.h : 0;
    const n = 26;
    const broken = (extra: number): Phaser.Math.Vector2[] => {
      const pts = [new Phaser.Math.Vector2(0, edge - out * 2)];
      for (let i = 0; i <= n; i++) pts.push(new Phaser.Math.Vector2((w * i) / n, edge + out * (at(RAGGED, (i * 5 + 3) % RAGGED.length) * 0.75 + extra)));
      pts.push(new Phaser.Math.Vector2(w, edge - out * 2));
      return pts;
    };
    this.g.clear();
    this.g.fillStyle(shade(color, -0.55), 1).fillPoints(broken(6), true);
    this.g.fillStyle(color, 1).fillPoints(broken(0), true).fillRect(0, 0, w, this.h);
    this.rock.setTexture(lithKey(layer));
    return this;
  }
}

/** Top of a page: height of its header band below the safe top edge. */
export const PAGE_HEADER = 112;

/**
 * The ground a page stands on: the same umber rock everywhere, in one layer's pattern, with the page's name on
 * the header slab. The header sits at depth 100, so a scrolled list slides under it.
 */
export function page(scene: OyunScene, title: string, layer: number): { title: Phaser.GameObjects.Text; ground: Phaser.GameObjects.Rectangle; rock: Phaser.GameObjects.TileSprite; head: FrameBand } {
  const L = scene.layout;
  const color = shade(ROCK, -0.42);
  scene.cameras.main.setBackgroundColor(color);
  const ground = scene.add.rectangle(L.width / 2, L.height / 2, L.width, L.height, color).setDepth(-10);
  const rock = scene.add.tileSprite(0, 0, L.width, L.height, lithKey(layer)).setOrigin(0).setAlpha(0.13).setTileScale(1.5).setDepth(-9);
  const head = new FrameBand(scene, 0, L.top + PAGE_HEADER, 'bottom', layer).setDepth(100);
  const t = fitText(label(scene, L.left + 32, L.top + 58, title, { size: 50, color: 0xffffff, display: true }).setOrigin(0, 0.5).setDepth(101), L.width - 170);
  return { title: t, ground, rock, head };
}

/** Width of the colour column at the left of every bed, from the safe left edge. */
export const COLUMN = 92;

/**
 * One bed of a list, drawn as a stratigraphic log draws it: the whole width, lying straight on the
 * next one, with a colour column at its left. `fill` (0..1) fills the column from below: progress.
 */
export function bed(scene: OyunScene, g: Phaser.GameObjects.Graphics, y: number, h: number, i: number, column: number, opts: { face?: number; fill?: number } = {}): void {
  const L = scene.layout;
  const face = opts.face ?? (i % 2 ? PALETTE.paperDark : PALETTE.paper);
  const cw = L.left + COLUMN;
  g.fillStyle(face, 1).fillRect(0, y, L.width, h);
  const f = opts.fill ?? 1;
  g.fillStyle(f < 1 ? shade(column, -0.5) : column, 1).fillRect(0, y, cw, h);
  if (f > 0 && f < 1) g.fillStyle(column, 1).fillRect(0, y + h * (1 - f), cw, h * f);
  // the contact with the bed below
  g.fillStyle(PALETTE.ink, 0.8).fillRect(0, y + h - 2, L.width, 2);
}

/** A tick, drawn as two strokes. */
export function tick(g: Phaser.GameObjects.Graphics, x: number, y: number, k = 1, color = 0xffffff): void {
  g.lineStyle(7 * k, color, 1).beginPath().moveTo(x - 12 * k, y).lineTo(x - 3 * k, y + 10 * k).lineTo(x + 13 * k, y - 10 * k).strokePath();
}

/** A loose slab of chalk: the same cut outline as the buttons, on its own dark side. */
export function slab(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, face: number = PALETTE.paper, side = 6, r = 20): void {
  if (side > 0) g.fillStyle(shade(face, -0.45), 1).fillPoints(platePoints(x, y + side, w, h, r), true);
  g.fillStyle(face, 1).fillPoints(platePoints(x, y, w, h, r), true);
}

/** Shrink a text object until it fits maxWidth (never below minScale). */
export function fitText(t: Phaser.GameObjects.Text, maxWidth: number, minScale = 0.55): Phaser.GameObjects.Text {
  t.setScale(1);
  if (t.width > maxWidth) t.setScale(Math.max(minScale, maxWidth / t.width));
  return t;
}

/**
 * A rarity card: tier-coloured frame, cream face, fossil art, name, tier and the odds printed
 * large. Built as a container centred on (0, 0) so it can be flipped by scaling X.
 */
export function rarityCard(scene: OyunScene, f: Fossil, w: number, h: number): Phaser.GameObjects.Container {
  const tier = at(TIERS, f.tier);
  const c = scene.add.container(0, 0);
  const g = scene.add.graphics();
  if (f.tier >= 4) for (let i = 3; i > 0; i--) g.fillStyle(tier.color, 0.12 * i).fillPoints(platePoints(-w / 2 - i * 8, -h / 2 - i * 8, w + i * 16, h + i * 16, 40), true);
  slab(g, -w / 2, -h / 2, w, h, tier.color, 10, 34);
  g.fillStyle(PALETTE.paper, 1).fillRect(-w / 2 + 12, -h / 2 + 64, w - 24, h - 92);
  c.add(g);
  const tierT = label(scene, 0, -h / 2 + 34, tierName(scene, f), { size: 30, color: 0xffffff, display: true });
  tierT.setStroke(cssColor(PALETTE.shadow), 6);
  c.add(fitText(tierT, w - 40));
  const art = scene.add.image(0, -h / 2 + 64 + (h - 76) * 0.36, fossilKey(f.id));
  art.setScale(Math.min(1.4, (w - 60) / 160, ((h - 76) * 0.55) / 160));
  c.add(art);
  const name = label(scene, 0, h / 2 - 132, fossilName(scene, f), { size: 40, color: PALETTE.ink });
  c.add(fitText(name, w - 50));
  const odds = label(scene, 0, h / 2 - 66, oddsText(scene, f.odds), { size: 50, color: f.tier === 0 ? PALETTE.ink : onPaper(tier.color), display: true });
  c.add(fitText(odds, w - 40));
  c.setData('odds', odds);
  c.setData('art', art);
  return c;
}

/** Back of a card (before the flip): stratum colours and a question mark. */
export function cardBack(scene: OyunScene, w: number, h: number, color: number): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  const g = scene.add.graphics();
  slab(g, -w / 2, -h / 2, w, h, color, 10, 34);
  c.add(g);
  c.add(outlined(scene, 0, 0, '?', 140, 0xffffff, 10));
  return c;
}

/** An invisible interactive rectangle with a hit area of at least 88×88 (centred origin). */
export function hitZone(scene: Phaser.Scene, x: number, y: number, w: number, h: number, onDown: () => void): Phaser.GameObjects.Zone {
  const size = touchHitSize(w, h);
  const z = scene.add.zone(x, y, size.width, size.height).setInteractive({ useHandCursor: true });
  z.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onDown);
  return z;
}

/** Text that says which luck a find was rolled at, and by whom. */
export function luckLine(scene: OyunScene, source: FindSource, luck: number): string {
  const n = mult(scene, luck);
  if (source === 'assistant') return scene.t('reveal.assistant', { n });
  if (source === 'offline') return scene.t('reveal.offline', { n });
  if (source === 'glint') return scene.t('reveal.glintLuck', { n });
  return scene.t('reveal.luckShort', { n });
}


/** "1 tap" / "3 taps" (Turkish has one form): a counted noun with its number. */
export function counted(scene: OyunScene, base: string, n: number): string {
  return scene.t(countKey(base, n), { n: big(scene, n) });
}
