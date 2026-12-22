import { cssColor, label, shade, touchHitSize, type OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import { TIERS, type Fossil, at } from '../sim/data';
import type { FindSource } from '../sim/dig';
import { countKey, formatBig, formatOddsNumber, type Lang } from '../sim/format';
import { fossilKey, PALETTE } from '../textures';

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

/** The petrol band a page stands on: header or footer, with a light seam towards the page. */
export function frameBand(scene: Phaser.Scene, y: number, h: number, seam: 'top' | 'bottom' | 'none'): Phaser.GameObjects.Graphics {
  const w = scene.scale.gameSize.width;
  const g = scene.add.graphics();
  g.fillStyle(PALETTE.deep, 1).fillRect(0, y, w, h);
  if (seam === 'none') return g;
  const sy = seam === 'top' ? y : y + h - 5;
  g.fillStyle(PALETTE.tealLight, 1).fillRect(0, sy, w, 5);
  // the seam's shadow falls on the site, not on the band
  for (let i = 0; i < 4; i++) g.fillStyle(PALETTE.shadow, 0.16 - i * 0.035).fillRect(0, seam === 'top' ? sy - 4 - i * 4 : sy + 5 + i * 4, w, 4);
  return g;
}

/** Top of a page: height of its header band below the safe top edge. */
export const PAGE_HEADER = 112;

/**
 * The ground every page stands on (quests, ranks, skills): petrol strata getting darker downwards,
 * and a header band with the page's name. The header sits at depth 100, so a scrolled list slides
 * under it.
 */
export function page(scene: OyunScene, title: string): Phaser.GameObjects.Text {
  const L = scene.layout;
  scene.cameras.main.setBackgroundColor(PALETTE.night);
  const g = scene.add.graphics().setDepth(-10);
  const n = 9;
  for (let i = 0; i < n; i++) {
    const y = (L.height * i) / n;
    const pts: Phaser.Math.Vector2[] = [];
    for (let k = 0; k <= 18; k++) pts.push(new Phaser.Math.Vector2((L.width * k) / 18, y + Math.sin(k * 0.55 + i * 1.9) * 12 + Math.sin(k * 1.4 + i) * 5));
    pts.push(new Phaser.Math.Vector2(L.width, L.height + 20), new Phaser.Math.Vector2(0, L.height + 20));
    g.fillStyle(shade(PALETTE.teal, -0.06 * i), 1).fillPoints(pts, true);
  }
  frameBand(scene, 0, L.top + PAGE_HEADER, 'bottom').setDepth(100);
  return fitText(label(scene, L.cx, L.top + 56, title, { size: 52, color: 0xffffff }).setDepth(101), L.width - 260);
}

/** A white card row on a page: shadow, face and an optional coloured frame. */
export function cardRow(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, face: number = PALETTE.paper, line: number | null = null, r = 22): void {
  g.fillStyle(PALETTE.shadow, 0.28).fillRoundedRect(x, y + 8, w, h, r);
  g.fillStyle(shade(face, -0.18), 1).fillRoundedRect(x, y + 4, w, h, r);
  g.fillStyle(face, 1).fillRoundedRect(x, y, w, h, r);
  if (line !== null) g.lineStyle(4, line, 1).strokeRoundedRect(x + 2, y + 2, w - 4, h - 4, Math.max(1, r - 2));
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
  if (f.tier >= 4) for (let i = 3; i > 0; i--) g.fillStyle(tier.color, 0.12 * i).fillRoundedRect(-w / 2 - i * 8, -h / 2 - i * 8, w + i * 16, h + i * 16, 34 + i * 6);
  g.fillStyle(PALETTE.shadow, 0.45).fillRoundedRect(-w / 2, -h / 2 + 10, w, h, 30);
  g.fillStyle(tier.color, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 30);
  g.fillStyle(PALETTE.paper, 1).fillRoundedRect(-w / 2 + 12, -h / 2 + 64, w - 24, h - 76, 22);
  g.fillStyle(0xffffff, 0.22).fillRoundedRect(-w / 2 + 14, -h / 2 + 8, w - 28, 22, 11);
  c.add(g);
  const tierT = label(scene, 0, -h / 2 + 34, tierName(scene, f), { size: 32, color: 0xffffff });
  tierT.setStroke(cssColor(PALETTE.shadow), 6);
  c.add(fitText(tierT, w - 40));
  const art = scene.add.image(0, -h / 2 + 64 + (h - 76) * 0.36, fossilKey(f.id));
  art.setScale(Math.min(1.4, (w - 60) / 160, ((h - 76) * 0.55) / 160));
  c.add(art);
  const name = label(scene, 0, h / 2 - 132, fossilName(scene, f), { size: 40, color: PALETTE.ink });
  c.add(fitText(name, w - 50));
  const odds = label(scene, 0, h / 2 - 66, oddsText(scene, f.odds), { size: 56, color: f.tier === 0 ? PALETTE.ink : onPaper(tier.color) });
  c.add(fitText(odds, w - 40));
  c.setData('odds', odds);
  c.setData('art', art);
  return c;
}

/** Back of a card (before the flip): stratum colours and a question mark. */
export function cardBack(scene: OyunScene, w: number, h: number, color: number): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  const g = scene.add.graphics();
  g.fillStyle(PALETTE.shadow, 0.45).fillRoundedRect(-w / 2, -h / 2 + 10, w, h, 30);
  g.fillStyle(color, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 30);
  g.lineStyle(6, 0xffffff, 0.35).strokeRoundedRect(-w / 2 + 16, -h / 2 + 16, w - 32, h - 32, 22);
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
