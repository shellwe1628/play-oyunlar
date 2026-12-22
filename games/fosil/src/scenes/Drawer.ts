import { BAKED, bedTexture } from '../art/skin';
import { badge, button, iconButton, label, type Button, type IconButton, type OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import { at, UPGRADES, UPGRADE_ORDER, type UpgradeId } from '../sim/data';
import type { DigSim } from '../sim/dig';
import { helperTier, pickTier } from '../fx/model';
import { FRAME, PALETTE } from '../textures';
import { bed, big, COLUMN, fitText, mult } from './ui';

const ROW_H = 92;
/** Room for a row's texts, between the colour column and the price. */
const ROW_TEXT = 360;
/** Map colours of the rows (layer indices). */
const ROW_UNITS = [2, 9, 10, 6] as const;
/** Seconds a bought row stays lit. */
const LIT = 0.38;

interface Row {
  id: UpgradeId;
  icon: Phaser.GameObjects.Image;
  iconGlow: Phaser.GameObjects.Image;
  afford: boolean;
  spin: number;
  /** Bought: the row lights up and its title swells for a moment (seconds left). */
  lit: number;
  flash: Phaser.GameObjects.Graphics;
  /** The title's fitted scale (the swell is applied on top of it). */
  titleScale: number;
  title: Phaser.GameObjects.Text;
  /** The level, under the icon in the colour column. */
  lvl: Phaser.GameObjects.Text;
  fx: Phaser.GameObjects.Text;
  buy: Button;
  key: string;
  /** Slid in one after another when the drawer opens. */
  parts: Phaser.GameObjects.Components.Transform[];
}

/**
 * Upgrade drawer: slides up from the bottom and stops below the stratum block, so the dig site
 * stays visible and tappable while it is open.
 */
export class Drawer extends Phaser.GameObjects.Container {
  readonly panelH: number;
  private rows: Row[] = [];
  private isOpen = false;
  readonly close: IconButton;
  /** Opens the skill tree; the dot shows when a node can be learned. */
  readonly skills: Button;
  private readonly skillsDot: Phaser.GameObjects.Container;

  constructor(
    private readonly scene0: OyunScene,
    private readonly sim: DigSim,
    private readonly topY: number,
    private readonly onBuy: (id: UpgradeId) => void,
    onSkills: () => void,
  ) {
    super(scene0, 0, 0);
    const L = scene0.layout;
    this.panelH = L.height - topY;
    const g = scene0.add.graphics();
    // the next page of the log, pulled up over the dig: straight chalk, edge to edge
    for (let i = 1; i < 9; i++) g.fillStyle(PALETTE.shadow, 0.1).fillRect(0, -i * 4, L.width, i * 4);
    g.fillStyle(PALETTE.paperDark, 1).fillRect(0, 0, L.width, this.panelH + 40);
    const head = scene0.add.image(-26, -26, bedTexture(scene0, Math.round(L.width), 138 - ROW_H / 2, PALETTE.paper, 0)).setOrigin(0).setScale(BAKED);
    // swallow taps on the panel so they never count as digs
    const blocker = scene0.add.zone(L.cx, this.panelH / 2, L.width, this.panelH).setInteractive();
    this.add([blocker, g, head]);
    this.setData('bedBase', 2);
    this.add(label(scene0, L.left + 28, 46, scene0.t('dig.upgrades'), { size: 36, color: PALETTE.ink, display: true }).setOrigin(0, 0.5));
    this.skills = button(scene0, L.right - 244, 48, scene0.t('sk.menu'), onSkills, { width: 230, height: 80, fontSize: 30, icon: 'ico-core', iconSize: 38, variant: 'secondary' });
    this.skillsDot = badge(scene0, 104, -36, '!');
    this.skills.add(this.skillsDot);
    this.add(this.skills);
    this.close = iconButton(scene0, L.right - 66, 44, 'close', () => this.toggle(false));
    this.add(this.close);
    UPGRADE_ORDER.forEach((id, i) => {
      const y = 138 + i * ROW_H;
      bed(scene0, this, y - ROW_H / 2, ROW_H, i + 1, at(FRAME, ROW_UNITS[i] ?? 0));
      const flash = scene0.add.graphics().setAlpha(0);
      flash.fillStyle(PALETTE.gold, 1).fillRect(L.left + COLUMN, y - ROW_H / 2, L.width - COLUMN, ROW_H - 2);
      const ix = L.left + COLUMN / 2;
      const iconGlow = scene0.add.image(ix, y - 12, 'glow').setTint(PALETTE.gold).setScale(0.7).setAlpha(0);
      const icon = scene0.add.image(ix, y - 12, 'ico-luck');
      const lvl = label(scene0, ix, y + 29, '', { size: 23, color: 0xffffff });
      const title = label(scene0, L.left + COLUMN + 22, y - 18, '', { size: 34, color: PALETTE.ink }).setOrigin(0, 0.5);
      const fx = label(scene0, L.left + COLUMN + 22, y + 20, '', { size: 26, color: PALETTE.inkSoft }).setOrigin(0, 0.5);
      const buy = button(scene0, L.right - 122, y - 4, '', () => this.onBuy(id), { width: 196, height: 74, fontSize: 34, sfx: null, icon: 'ico-dust', iconSize: 36 });
      this.add([flash, iconGlow, icon, lvl, title, fx, buy]);
      this.rows.push({ id, icon, iconGlow, afford: false, spin: 0, lit: 0, flash, titleScale: 1, title, lvl, fx, buy, key: '', parts: [title, fx, buy] });
    });
    this.setDepth(500).setY(L.height + 20);
    this.setVisible(false);
    scene0.add.existing(this);
  }

  get open(): boolean {
    return this.isOpen;
  }

  toggle(open = !this.isOpen): void {
    if (open === this.isOpen) return;
    this.isOpen = open;
    const s = this.scene0;
    s.tweens.killTweensOf(this);
    if (open) {
      this.setVisible(true);
      this.refresh();
      s.tweens.add({ targets: this, y: this.topY, duration: 260, ease: 'Cubic.easeOut' });
      // rows follow the panel up, one after another
      this.rows.forEach((r, i) => {
        for (const o of r.parts) {
          const go = o as unknown as Phaser.GameObjects.GameObject;
          const baseX = (go.getData('baseX') as number | undefined) ?? o.x;
          go.setData('baseX', baseX);
          s.tweens.killTweensOf(go);
          o.x = baseX + 40;
          s.tweens.add({ targets: go, x: baseX, delay: 40 + i * 35, duration: 220, ease: 'Cubic.easeOut' });
        }
      });
    } else {
      s.tweens.add({ targets: this, y: s.layout.height + 20, duration: 200, ease: 'Cubic.easeIn', onComplete: () => this.setVisible(false) });
    }
  }

  buyButton(id: UpgradeId): Button {
    return this.rows.find((r) => r.id === id)!.buy;
  }

  /** Redraw rows whose numbers changed. Cheap enough to call every frame. */
  refresh(): void {
    if (!this.isOpen) return;
    const s = this.scene0;
    this.skillsDot.setVisible(this.sim.canLearnAny);
    for (const r of this.rows) {
      const lvl = this.sim.level(r.id);
      const cost = this.sim.upgradeCost(r.id);
      const afford = cost !== null && cost <= this.sim.dust;
      const key = `${lvl}|${cost}|${afford}`;
      if (key === r.key) continue;
      r.key = key;
      const u = UPGRADES[r.id];
      r.afford = afford;
      this.setIcon(r, lvl);
      r.title.setText(s.t(`up.${r.id}`));
      fitText(r.title, ROW_TEXT);
      fitText(r.lvl.setText(s.t('up.level', { n: lvl })), COLUMN - 8);
      r.titleScale = r.title.scaleX;
      const now = u.effect(lvl);
      const nxt = u.effect(Math.min(u.maxLevel, lvl + 1));
      const fmt = (v: number): string =>
        r.id === 'offline' ? String(Math.round(this.sim.offlineCapWith(v) / 60)) : r.id === 'assistant' ? mult(s, v * this.sim.assistantBonus) : mult(s, v);
      r.fx.setText(s.t(`up.${r.id}.fx`, { a: fmt(now), b: cost === null ? fmt(now) : fmt(nxt) }));
      fitText(r.fx, ROW_TEXT);
      r.buy.setLabel(cost === null ? s.t('up.max') : big(s, cost));
      r.buy.setIconVisible(cost !== null);
      // unaffordable: a plain grey price that still reads (not a faded button)
      r.buy.setEnabled(afford).setAlpha(1);
      if (afford) r.buy.setLook();
      else r.buy.setLook(PALETTE.paperLine, PALETTE.inkSoft);
    }
  }

  /** The row's icon shows what it upgrades, at its current look. */
  private setIcon(r: Row, lvl: number): void {
    if (r.id === 'pick') r.icon.setTexture(`pick-${pickTier(lvl)}`).setScale(0.42).setData('base', 0.42);
    else if (r.id === 'assistant') r.icon.setTexture(`helper-head-${Math.max(1, helperTier(lvl))}`).setScale(1.05).setData('base', 1.05);
    else r.icon.setTexture(r.id === 'luck' ? 'ico-luck' : 'ico-moon').setScale(1.1).setData('base', 1.1);
  }

  /** Bought: the icon spins and pops, the row lights up and the new level swells. */
  celebrate(id: UpgradeId): void {
    const r = this.rows.find((x) => x.id === id);
    if (!r) return;
    r.spin = 0.55;
    r.lit = LIT;
  }

  /** Affordable icons bob and glow; a bought one spins. Called every frame (no allocation). */
  animate(dt: number, clock: number): void {
    if (!this.isOpen) return;
    for (const r of this.rows) {
      const base = (r.icon.getData('base') as number | undefined) ?? 1;
      if (r.lit > 0) {
        r.lit = Math.max(0, r.lit - dt);
        const p = r.lit / LIT; // 1 → 0
        r.flash.setAlpha(0.42 * p * p);
        r.title.setScale(r.titleScale * (1 + 0.14 * Math.sin(p * Math.PI)));
        if (r.lit === 0) r.title.setScale(r.titleScale);
      }
      if (r.spin > 0) {
        r.spin = Math.max(0, r.spin - dt);
        const p = 1 - r.spin / 0.55;
        r.icon.setRotation(p * Math.PI * 2).setScale(base * (1 + 0.5 * Math.sin(p * Math.PI)));
        r.iconGlow.setAlpha(0.9 * (1 - p));
      } else if (r.afford) {
        const b = Math.sin(clock * 5 + r.title.y);
        r.icon.setRotation(b * 0.12).setScale(base * (1 + 0.07 * b));
        r.iconGlow.setAlpha(0.35 + 0.25 * b);
      } else {
        r.icon.setRotation(0).setScale(base);
        r.iconGlow.setAlpha(0);
      }
      r.icon.setAlpha(r.afford || r.spin > 0 ? 1 : 0.6);
    }
  }
}
