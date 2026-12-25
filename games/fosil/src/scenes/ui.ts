import { cssColor, label, platePoints, shade, skinImage, touchHitSize, type OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import { TIERS, type Fossil, at } from '../sim/data';
import type { FindSource } from '../sim/dig';
import { countKey, formatBig, formatOddsNumber, type Lang } from '../sim/format';
import { lithKey } from '../art/lithology';
import { BAKED, BAND_PAD, bandTexture, bedTexture, columnTexture, ensureRelief } from '../art/skin';
import { fossilKey, FRAME, PALETTE, ROCK } from '../textures';

export function lang(scene: OyunScene): Lang {
  return scene.oyun.lang === 'tr' ? 'tr' : 'en';
}

export function big(scene: OyunScene, n: number): string {
  return formatBig(n, lang(scene));
}

/** "1 in 250" / "250'de 1". */
/** A whole number in full, grouped the language's way: 1.240 / 1,240 (scores people compare). */
export function whole(scene: OyunScene, n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, lang(scene) === 'tr' ? '.' : ',');
}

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

/** A rock pattern engraved in a surface: its dark cut, and the lit lower lip of the cut. */
export function engraved(scene: Phaser.Scene, x: number, y: number, w: number, h: number, layer: number, alpha: number, scale = 1): Phaser.GameObjects.TileSprite[] {
  const at0 = (dy: number): Phaser.GameObjects.TileSprite => scene.add.tileSprite(x, y, w, h, lithKey(layer)).setOrigin(0).setTileScale(scale).setTilePosition(0, dy);
  return [at0(-2).setTint(0xffe6c4).setTintMode(Phaser.TintModes.FILL).setAlpha(alpha * 0.8), at0(0).setAlpha(alpha)];
}

/**
 * A slab of rock across the whole width: header or footer, broken off towards the page, throwing
 * its shadow on it, with a layer's rock pattern engraved; `own` gives it the layer's own colour too
 * (the dig screen). `setLayer` repaints it when the dig moves on.
 */
export class FrameBand extends Phaser.GameObjects.Container {
  private readonly slab: Phaser.GameObjects.Image;
  private readonly rock: Phaser.GameObjects.TileSprite[];
  private shown = -1;

  constructor(private readonly page: OyunScene, y: number, private readonly h: number, private readonly seam: 'top' | 'bottom', layer: number, private readonly own = false) {
    super(page, 0, y);
    const scene = page;
    const w = page.layout.width;
    this.slab = scene.add.image(-BAND_PAD, -BAND_PAD, '__WHITE').setOrigin(0).setScale(BAKED);
    this.rock = engraved(scene, 0, 0, w, h, layer, 0.2);
    this.add([this.slab, ...this.rock]);
    this.setLayer(layer);
    scene.add.existing(this);
  }

  setLayer(layer: number): this {
    if (layer === this.shown) return this;
    this.shown = layer;
    this.slab.setTexture(bandTexture(this.scene, Math.round(this.page.layout.width), Math.round(this.h), this.own ? at(FRAME, layer) : ROCK, this.seam));
    for (const r of this.rock) r.setTexture(lithKey(layer));
    return this;
  }
}

/** Top of a page: height of its header band below the safe top edge. */
export const PAGE_HEADER = 112;

/**
 * The ground a page stands on: the same umber rock everywhere, in one layer's pattern, with the page's name on
 * the header slab. The header sits at depth 100, so a scrolled list slides under it.
 */
export function page(scene: OyunScene, title: string, layer: number): { title: Phaser.GameObjects.Text; ground: Phaser.GameObjects.Rectangle; rock: Phaser.GameObjects.TileSprite[]; head: FrameBand } {
  const L = scene.layout;
  const color = shade(ROCK, -0.42);
  scene.cameras.main.setBackgroundColor(color);
  const ground = scene.add.rectangle(L.width / 2, L.height / 2, L.width, L.height, color).setDepth(-10);
  scene.add.tileSprite(0, 0, L.width, L.height, ensureRelief(scene)).setOrigin(0).setAlpha(0.7).setTileScale(1.7).setDepth(-9);
  const rock = engraved(scene, 0, 0, L.width, L.height, layer, 0.16, 1.5).map((r) => r.setDepth(-9));
  // the lamp hangs above: the page darkens towards its foot
  scene.add.graphics().setDepth(-8).fillGradientStyle(0x0c0603, 0x0c0603, 0x0c0603, 0x0c0603, 0, 0, 0.62, 0.62).fillRect(0, L.height * 0.3, L.width, L.height * 0.7);
  const head = new FrameBand(scene, 0, L.top + PAGE_HEADER, 'bottom', layer).setDepth(100);
  const t = fitText(label(scene, L.left + 32, L.top + 58, title, { size: 50, color: 0xffffff, display: true }).setOrigin(0, 0.5).setDepth(101), L.width - 170);
  chiselled(t);
  return { title: t, ground, rock, head };
}

/** White letters cut into rock: a hard shadow above, light on the lower lip. */
export function chiselled(t: Phaser.GameObjects.Text): Phaser.GameObjects.Text {
  return t.setShadow(0, 5, cssColor(PALETTE.shadow), 3, true, true);
}

/** Width of the colour column at the left of every bed, from the safe left edge. */
export const COLUMN = 92;

/**
 * One bed of a list, as a stratigraphic log draws it: a ledge across the whole width, its broken
 * lower edge hanging over the next one, with a column of coloured rock at its left. `fill` (0..1)
 * fills the column from below: progress. The pieces go into `host` before the bed's own contents.
 */
export function bed(scene: OyunScene, host: Phaser.GameObjects.Container, y: number, h: number, i: number, column: number | null, opts: { face?: number; fill?: number } = {}): void {
  const L = scene.layout;
  const face = opts.face ?? (i % 2 ? PALETTE.paperDark : PALETTE.paper);
  const cw = L.left + COLUMN;
  const H = Math.round(h);
  const row = Math.round(y);
  const f = opts.fill ?? 1;
  const put = (key: string, x: number, pad: number): Phaser.GameObjects.Image => scene.add.image(x - pad, row - pad, key).setOrigin(0).setScale(BAKED).setData('row', row);
  // every bed lies on the one below it: earlier beds stay on top, so their shadow falls downwards
  const under: Phaser.GameObjects.Image[] = [put(bedTexture(scene, Math.round(L.width), H, face, i % 3), 0, 26)];
  if (column !== null) under.push(put(columnTexture(scene, cw, H, f < 1 ? shade(column, -0.62) : column), 0, 0));
  if (column !== null && f > 0 && f < 1) {
    const full = put(columnTexture(scene, cw, H, column), 0, 0);
    const from = full.height * (1 - f);
    full.setCrop(0, from, full.width, full.height - from);
    under.push(full, scene.add.image(0, row + H * (1 - f), '__WHITE').setOrigin(0, 0.5).setDisplaySize(cw, 3).setTint(shade(column, 0.55)).setData('row', row));
  }
  // in at the bottom of the host, each bed under the ones before it
  const base = (host.getData('bedBase') as number | undefined) ?? 0;
  for (const o of under.reverse()) host.addAt(o, base);
}

/**
 * The way a page comes in: its rows settle one after another from the top, like sediment.
 * Rows are told apart by height; nothing waits for it, buttons work while they fall.
 */
export function deposit(scene: OyunScene, host: Phaser.GameObjects.Container, top: number, bottom = scene.layout.bottom): void {
  if (scene.oyun.reducedMotion) return;
  for (const o of host.list as (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]) {
    const row = (o.getData('row') as number | undefined) ?? o.y;
    if (row > bottom) continue;
    const y = o.y;
    const alpha = o.alpha;
    const delay = Math.max(0, Math.min(1, (row - top) / Math.max(1, bottom - top))) * 260;
    o.setY(y - 34).setAlpha(0);
    scene.tweens.add({ targets: o, y, delay, duration: 220, ease: 'Back.easeOut' });
    scene.tweens.add({ targets: o, alpha, delay, duration: 110 });
  }
}

/** A tick, drawn as two strokes. */
export function tick(g: Phaser.GameObjects.Graphics, x: number, y: number, k = 1, color = 0xffffff): void {
  g.lineStyle(7 * k, color, 1).beginPath().moveTo(x - 12 * k, y).lineTo(x - 3 * k, y + 10 * k).lineTo(x + 13 * k, y - 10 * k).strokePath();
}

/**
 * A loose slab of bone (or any `face`): it casts a soft shadow, stands on its dark side, and its
 * upper edge catches the light. For big plates use core's `panel()` / `skinImage()` (painted).
 */
export function slab(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, face: number = PALETTE.paper, side = 6, r = 20): void {
  const plate = (dx: number, dy: number, dw: number, dh: number, color: number, a = 1): void => void g.fillStyle(color, a).fillPoints(platePoints(x + dx, y + dy, w + dw, h + dh, r), true);
  for (let i = 4; i > 0; i--) plate(-i * 2, side + 3 - i, i * 4, i * 3, 0x120803, 0.11);
  if (side > 0) plate(0, side, 0, 0, shade(face, -0.5));
  plate(0, 0, 0, 0, shade(face, -0.2));
  plate(0, 0, 0, -3, shade(face, 0.75));
  plate(2, 3, -4, -6, face);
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

/** First letter up, by the language's own rule (i → İ in Turkish). */
export const capital = (t: string, l: string): string => t.charAt(0).toLocaleUpperCase(l) + t.slice(1);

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

/** A small red label stuck on the edge of a button ("New bone"), nodding now and then. */
export function newTag(scene: OyunScene, x: number, y: number, text: string): Phaser.GameObjects.Container {
  const t = label(scene, 0, -1, text, { size: 23, color: 0xffffff });
  const c = scene.add.container(x, y, [skinImage(scene, 0, 0, Math.round(t.width) + 26, 36, PALETTE.coral), t]).setAngle(1.5);
  if (!scene.oyun.reducedMotion) scene.tweens.add({ targets: c, angle: -1.5, scale: 1.04, duration: 520, yoyo: true, repeat: -1, repeatDelay: 900, ease: 'Sine.easeInOut' });
  return c;
}
