import { button, label, OyunScene, progressBar, shade, skinImage, STORE_BUILD, toast, type Button, type ProgressBar } from '@oyun/core';
import { challengeSeed, shareChallenge, type PauseReason } from '@oyun/core/pure';
import Phaser from 'phaser';
import { calmShake, countTo, edgeFlash } from '../fx/Motion';
import { Particles } from '../fx/Particles';
import { Pickaxe } from '../fx/Pickaxe';
import { Scenery } from '../fx/Scenery';
import { backgroundAware, session } from '../session';
import { SFX } from '../sfx';
import { at, LAYERS, TIERS } from '../sim/data';
import { DUEL, DUEL_MODE, DuelSim, type DuelFind, type DuelTap } from '../sim/duel';
import { fossilKey, PALETTE } from '../textures';
import { StratumBlock } from './Block';
import { textBoxes } from './boxes';
import { SCENES } from './keys';
import { fitText, fossilName, mult, oddsText, onPaper, outlined, whole } from './ui';

export const BLOCK_W = 490;
export const HEAD = 236;
const SHELF = 124;

/** What the scene is opened with: a seed, and the score to beat when it came from a link. */
export interface DuelData {
  seed: number;
  target?: number | null;
}

export type DuelPhase = 'card' | 'play' | 'wait' | 'result';
export interface DuelButtons {
  start?: Button;
  share?: Button;
  retry?: Button;
  fresh?: Button;
  menu?: Button;
}

/**
 * The challenge dig (sim/duel.ts): the rules, 60 seconds on one seed with the same kit for
 * everybody, then the result: beaten or how much was missing, own best, share, once more.
 * The live race (RaceScene) is the same dig with another start, clock, header and end.
 * Test actions: start, tap, tapSpot, advance {s}, share, retry, menu.
 */
export class DuelScene extends OyunScene {
  protected override autoPause = true;
  protected duel!: DuelSim;
  protected seed = 0;
  private target: number | null = null;
  protected phase: DuelPhase = 'card';
  protected site = { top: 0, bottom: 0 };
  protected blockY = 0;
  protected blockH = 0;
  protected block!: StratumBlock;
  private scenery!: Scenery;
  private pick!: Pickaxe;
  protected fx!: Particles;
  private rubble!: Particles;
  protected clockText!: Phaser.GameObjects.Text;
  protected clockBar!: ProgressBar;
  protected scoreText!: Phaser.GameObjects.Text;
  private aimBar: ProgressBar | null = null;
  private aimText: Phaser.GameObjects.Text | null = null;
  private luckText!: Phaser.GameObjects.Text;
  private pips!: Phaser.GameObjects.Graphics;
  private hpPips!: Phaser.GameObjects.Graphics;
  private hpKey = '';
  private shelf: Phaser.GameObjects.Container[] = [];
  private shelfY = 0;
  private spot!: { box: Phaser.GameObjects.Container; ring: Phaser.GameObjects.Arc; mark: Phaser.GameObjects.Image; up: boolean };
  protected card: Phaser.GameObjects.Container | null = null;
  protected buttons: DuelButtons = {};
  protected quit!: Button;
  protected second = 0;
  private side = 1;
  private clock = 0;
  private passed = false;
  protected newBest = false;
  private lastShare = '';

  constructor(key: string = SCENES.duel) {
    super(key);
  }

  create(data?: Partial<DuelData>): void {
    this.seed = challengeSeed(data?.seed ?? this.oyun.rng.int(0, 2 ** 31 - 1));
    this.target = data?.target ?? null;
    this.duel = new DuelSim(this.seed);
    this.phase = 'card';
    this.card = null;
    this.buttons = {};
    this.shelf = [];
    this.aimBar = null;
    this.aimText = null;
    this.hpKey = '';
    this.second = DUEL.seconds;
    this.passed = false;
    this.newBest = false;
    this.clock = 0;
    calmShake(this);
    const L = this.layout;
    this.shelfY = L.bottom - 142 - SHELF / 2;
    this.site = { top: L.top + HEAD, bottom: this.shelfY - SHELF / 2 - 14 };
    const room = this.site.bottom - this.site.top;
    this.blockH = Math.min(480, room - 210);
    this.blockY = Math.round(this.site.top + 96 + (room - 96 - 44) / 2);
    this.scenery = new Scenery(this, { top: this.site.top, bottom: L.height, left: L.left, right: L.right });
    this.scenery.setLayer(this.duel.layer);
    this.add.graphics().setDepth(0).fillGradientStyle(0x0c0603, 0x0c0603, 0x0c0603, 0x0c0603, 0, 0, 0.85, 0.85).fillRect(0, this.site.bottom - 60, L.width, 100).fillStyle(0x0c0603, 0.85).fillRect(0, this.site.bottom + 40, L.width, L.height);
    this.rubble = new Particles(this, 36, 45);
    this.fx = new Particles(this, 140, 250);
    this.block = new StratumBlock(this, L.cx, this.blockY, BLOCK_W, this.blockH).setLayer(this.duel.layer);
    this.block.reducedMotion = this.oyun.reducedMotion;
    this.hpPips = this.add.graphics().setDepth(60);
    this.pick = new Pickaxe(this, 255);
    this.pick.setTier(6);
    this.pick.setRest(L.cx + BLOCK_W / 2 + 64, this.blockY + this.blockH / 2 - 10);
    this.buildSpot();
    this.buildHeader();
    this.buildLuck();
    this.buildShelf();
    this.quit = this.buildFoot();
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0 && p.worldY > this.site.top && p.worldY < this.site.bottom) this.strike(p.worldX, p.worldY);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => session(this.oyun).flush());
    this.refresh();
    this.showStart();
  }

  // ---------------------------------------------------------------- the page

  /** The bottom row: the way out. */
  protected buildFoot(): Button {
    const L = this.layout;
    return button(this, L.cx, L.bottom - 66, this.t('duel.quit'), () => this.leave(), { width: 300, height: 100, fontSize: 38, variant: 'secondary' }).setDepth(100);
  }

  /** The rock the header is cut from. */
  protected buildLintel(): void {
    const L = this.layout;
    const h = L.top + HEAD;
    this.add.graphics().setDepth(90).fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0.5, 0.5, 0, 0).fillRect(0, h, L.width, 26);
    skinImage(this, L.cx, h / 2 - 20, L.width + 60, h + 40, 0x3a291d, 'face').setDepth(91);
  }

  protected buildHeader(): void {
    const L = this.layout;
    const h = L.top + HEAD;
    this.buildLintel();
    // the clock: big seconds, and a fuse that burns down across the page
    this.clockText = label(this, L.left + 34, L.top + 82, '', { size: 92, color: 0xffffff, display: true }).setOrigin(0, 0.5).setDepth(92);
    this.scoreText = label(this, L.right - 34, L.top + (this.target === null ? 82 : 66), '0', { size: 82, color: PALETTE.glint, display: true }).setOrigin(1, 0.5).setDepth(92);
    if (this.target !== null) {
      const w = 330;
      this.aimBar = progressBar(this, L.right - 34 - w / 2, L.top + 128, w, 16, { color: PALETTE.yellow, background: 0x120a06 }).setDepth(92);
      this.aimText = label(this, L.right - 34, L.top + 158, this.t('duel.target', { n: whole(this, this.target) }), { size: 26, color: PALETTE.mist }).setOrigin(1, 0.5).setDepth(92);
    } else label(this, L.right - 34, L.top + 146, this.t('duel.points'), { size: 26, color: PALETTE.mist }).setOrigin(1, 0.5).setDepth(92);
    this.clockBar = progressBar(this, L.cx, h - 26, L.right - L.left - 56, 20, { color: 0xff6a20, background: 0x120a06, value: 1 }).setDepth(92);
  }

  /** Luck and its streak: over the block, the only number of the kit that moves. */
  private buildLuck(): void {
    const L = this.layout;
    const y = this.site.top + 52;
    this.add.existing(skinImage(this, L.cx, y, 430, 66, 0x2a1c13, 'face')).setDepth(60);
    this.add.image(L.cx - 184, y, 'ico-luck').setScale(0.95).setDepth(61);
    this.luckText = label(this, L.cx - 154, y, '', { size: 31, color: PALETTE.luck }).setOrigin(0, 0.5).setDepth(61);
    this.pips = this.add.graphics().setDepth(61);
  }

  private buildShelf(): void {
    const L = this.layout;
    const w = (L.right - L.left - 40 - 24) / 3;
    for (let i = 0; i < 3; i++) {
      const x = L.left + 20 + w / 2 + i * (w + 12);
      const c = this.add.container(x, this.shelfY).setDepth(60);
      c.add(skinImage(this, 0, 0, w, SHELF, 0x2a1c13, 'face'));
      if (i === 1) c.add(label(this, 0, 0, this.t('duel.best'), { size: 26, color: PALETTE.mist, wrap: w - 30 }));
      this.shelf.push(c);
    }
  }

  /** The three best finds so far, on their slabs. */
  private fillShelf(): void {
    const w = (this.layout.right - this.layout.left - 64) / 3;
    this.duel.best.forEach((f, i) => {
      const c = this.shelf[i];
      if (!c) return;
      const key = `${f.fossil.id}`;
      if (c.getData('id') === key) return;
      c.setData('id', key);
      c.removeAll(true);
      c.add([skinImage(this, 0, 0, w, SHELF, PALETTE.paper), this.add.image(-w / 2 + 52, 0, fossilKey(f.fossil.id)).setScale(0.5)]);
      const room = w - 112;
      const x = -w / 2 + 98;
      c.add([
        fitText(label(this, x, -20, `+${whole(this, f.points)}`, { size: 38, color: PALETTE.ink, display: true }).setOrigin(0, 0.5), room),
        fitText(label(this, x, 24, oddsText(this, f.fossil.odds), { size: 24, color: onPaper(at(TIERS, f.fossil.tier).color) }).setOrigin(0, 0.5), room),
      ]);
      if (this.phase === 'play' && !this.oyun.reducedMotion) this.juice.pop(c, 1.12, 200);
    });
  }

  private buildSpot(): void {
    const ring = this.add.circle(0, 0, 60).setStrokeStyle(6, 0xffffff, 0.95);
    const mark = this.add.image(0, 0, 'spark').setTint(PALETTE.gold).setScale(2.1);
    const glow = this.add.image(0, 0, 'glow').setTint(PALETTE.gold).setScale(0.95).setAlpha(0.7);
    this.spot = { box: this.add.container(0, 0, [glow, ring, mark]).setDepth(240).setVisible(false), ring, mark, up: false };
  }

  // ---------------------------------------------------------------- the minute

  private strike(x: number, y: number): void {
    if (this.phase !== 'play' || this.duel.over) return;
    const face = { x: (x - (this.block.x - BLOCK_W / 2)) / BLOCK_W, y: (y - (this.blockY - this.blockH / 2)) / this.blockH };
    const was = this.duel.spot ? this.spotAt(this.duel.spot) : null;
    if (!this.duel.started) this.oyun.audio.playPreset(SFX.gong, { pitch: 7, volume: 0.6 });
    const r = this.duel.tap(face);
    const bx = Phaser.Math.Clamp(x, this.block.x - BLOCK_W / 2 + 20, this.block.x + BLOCK_W / 2 - 20);
    const by = Phaser.Math.Clamp(y, this.blockY - this.blockH / 2 + 20, this.blockY + this.blockH / 2 - 20);
    const bands = at(LAYERS, this.duel.layer).bands;
    const flake = shade(at(bands, 2), 0.42);
    this.oyun.audio.playPreset(SFX.dig, { pitch: Math.min(8, this.duel.streak), volume: 0.8 });
    this.block.hit(bx - this.block.x, by - this.blockY);
    this.block.impact(bx - this.block.x, r.sharp ? 2 : 1);
    this.pick.strike(bx, by);
    this.fx.emit(bx, by, r.sharp ? 8 : 4, { texture: 'chip', tint: flake, speed: [190, 420], angle: -Math.PI / 2 - 0.5, spread: 1.7, gravity: 1500, life: [0.35, 0.6], scale: [0.7, 1.25], endScale: 0.6, spin: 14 });
    if (r.sharp && was) {
      this.oyun.audio.playPreset(SFX.clang, { pitch: Math.min(12, this.duel.streak), volume: 0.7 });
      this.oyun.platform.haptic('medium');
      this.fx.emit(was.x, was.y, 12, { texture: 'spark', tint: PALETTE.gold, speed: [180, 440], life: [0.22, 0.45], scale: [0.5, 1], drag: 2 });
      if (!this.oyun.reducedMotion) this.juice.hitStop(24);
    }
    if (r.broke) this.broke(r, bands);
    else {
      this.block.setDamage(this.duel.damage / this.duel.hp);
      this.juice.squash(this.block, 0.03, 120);
    }
    this.refresh();
  }

  private broke(r: DuelTap, bands: readonly number[]): void {
    const o = { x: this.block.x, y: this.blockY };
    for (let k = 0; k < 4; k++) this.rubble.emit(o.x + (k - 1.5) * 70, o.y + this.blockH * 0.25, 2, { texture: `chunk-${k}`, tint: shade(at(bands, k % 2 ? 1 : 3), 0.22), speed: [140, 360], angle: -Math.PI / 2 + (k - 1.5) * 0.35, spread: 1.6, gravity: 1900, floor: o.y + this.blockH / 2 + 4, bounce: 0.35, life: [0.7, 1], scale: [0.8, 1.3], endScale: 0.8, fadeTail: 0.35, spin: 9 });
    this.juice.shake(r.golden ? 0.3 : 0.14);
    this.oyun.platform.haptic(r.golden ? 'heavy' : 'light');
    if (r.golden) {
      this.oyun.audio.playPreset(SFX.glint, { pitch: 7 });
      this.fx.emit(o.x, o.y, 18, { texture: 'spark', tint: PALETTE.gold, speed: [200, 480], life: [0.4, 0.7], scale: [0.6, 1.1], drag: 2 });
    }
    r.finds.forEach((f, i) => this.popFind(f, i, r.finds.length));
    this.block.renew(this.duel.golden ? 'golden' : 'normal');
    this.tweens.killTweensOf(this.block);
    this.block.setAlpha(0.2).setY(o.y + 30).setScale(0.93);
    this.tweens.add({ targets: this.block, y: o.y, alpha: 1, scale: 1, duration: 130, ease: 'Back.easeOut' });
    this.fillShelf();
    this.scored();
  }

  /** The score went up: past the friend's? */
  protected scored(): void {
    if (this.target !== null && !this.passed && this.duel.score > this.target) {
      this.passed = true;
      this.oyun.audio.playPreset(SFX.fanfare, { pitch: 4 });
      this.oyun.platform.haptic('success');
      edgeFlash(this, PALETTE.mint, 420);
      this.aimText?.setText(this.t('duel.passed')).setColor('#9be08a');
      if (this.aimBar && !this.oyun.reducedMotion) this.juice.pop(this.aimBar, 1.12, 300);
    }
  }

  /** The find leaps out beside the block with what it is worth, and is gone: the minute is short. */
  private popFind(f: DuelFind, i: number, n: number): void {
    const tier = at(TIERS, f.fossil.tier);
    const rare = f.fossil.odds >= 100;
    this.side = -this.side;
    const x = n > 1 ? this.block.x + (i - 1) * 160 : this.block.x + this.side * 130;
    const y = this.blockY - this.blockH / 2 + (rare ? 90 : 60);
    const c = this.add.container(this.block.x, this.blockY + 30).setDepth(rare ? 605 : 600).setScale(0.2);
    const pts = outlined(this, 0, 62, `+${whole(this, f.points + (i === 0 ? DUEL.block : 0))}`, rare ? 46 : 34, rare ? PALETTE.gold : 0xffffff, 8);
    if (rare) c.add(this.add.image(0, 0, 'glow').setTint(tier.color).setScale(2).setAlpha(0.8));
    c.add([this.add.image(0, 0, fossilKey(f.fossil.id)).setScale(0.62), pts]);
    if (rare) c.add(outlined(this, 0, 100, oddsText(this, f.fossil.odds), 28, tier.color, 6));
    this.oyun.audio.playPreset(rare ? SFX.chime : SFX.tick, { pitch: f.fossil.tier * 2, volume: 0.8 });
    if (rare) {
      this.oyun.platform.haptic('success');
      if (!this.oyun.reducedMotion) edgeFlash(this, tier.color, 260);
    }
    this.tweens.add({ targets: c, x, y, scale: rare ? 1.15 : 0.9, duration: 190, ease: 'Back.easeOut' });
    this.tweens.add({ targets: c, y: y - 46, alpha: 0, delay: rare ? 900 : 380, duration: 240, ease: 'Cubic.easeIn', onComplete: () => c.destroy() });
  }

  private spotAt(s: { x: number; y: number }): { x: number; y: number } {
    return { x: this.block.x + (s.x - 0.5) * BLOCK_W, y: this.blockY + (s.y - 0.5) * this.blockH };
  }

  override update(_t: number, delta: number): void {
    const real = Math.min(delta, 250) / 1000;
    this.clock += real;
    // the assistant goes on in the main dig, as on every other page
    const ses = session(this.oyun);
    const r = ses.sim.tick(real);
    for (const f of r.finds) ses.queueFind(f);
    ses.queueEvents(r.events);
    ses.autosave();
    this.scenery.update(real);
    this.fx.update(real);
    this.rubble.update(real);
    this.pick.update(real);
    this.block.animate(real);
    if (this.phase === 'play') this.run(real);
    const s = this.phase === 'play' ? this.duel.spot : null;
    if (s) {
      const p = this.spotAt(s);
      const calm = this.oyun.reducedMotion;
      if (!this.spot.up) {
        this.spot.up = true;
        this.spot.box.setVisible(true).setScale(calm ? 1 : 0.4);
        if (!calm) this.tweens.add({ targets: this.spot.box, scale: 1, duration: 110, ease: 'Back.easeOut' });
      }
      this.spot.box.setPosition(p.x, p.y);
      this.spot.ring.setRadius(34 + 38 * Math.max(0, s.life / DUEL.life));
      if (!calm) this.spot.mark.setRotation(this.clock * 1.6);
    } else if (this.spot.up) {
      this.spot.up = false;
      this.spot.box.setVisible(false);
    }
  }

  /** The clock moves the dig on: the first tap started it, frames add up. */
  protected pass(dt: number): { missed: boolean; ended: boolean } {
    return this.duel.tick(dt);
  }

  protected run(dt: number): void {
    const t = this.pass(dt);
    if (t.missed) this.oyun.audio.playPreset(SFX.tick, { pitch: -9, volume: 0.5 });
    const s = Math.ceil(this.duel.left);
    if (s !== this.second) {
      this.second = s;
      if (s > 0 && s <= 10) {
        this.oyun.audio.playPreset(SFX.tick, { pitch: 12 - s, volume: 0.7 });
        if (!this.oyun.reducedMotion) this.juice.pop(this.clockText, 1.16, 200);
      }
    }
    this.refresh();
    if (t.ended) this.finish();
  }

  /** Clock and score. */
  protected refreshHeader(): void {
    const d = this.duel;
    const s = Math.ceil(d.left);
    if (this.clockText.text !== String(s)) this.clockText.setText(String(s)).setColor(s <= 10 ? '#ff8a5a' : '#ffffff');
    this.clockBar.setValue(d.left / DUEL.seconds);
    const score = whole(this, d.score);
    if (this.scoreText.text !== score) {
      fitText(this.scoreText.setText(score), 360);
      if (d.score > 0 && !this.oyun.reducedMotion) this.juice.pop(this.scoreText, 1.1, 140);
    }
    if (this.target !== null) this.aimBar?.setValue(Math.min(1, d.score / Math.max(1, this.target)));
  }

  protected refresh(): void {
    const d = this.duel;
    this.refreshHeader();
    const key = `${d.streak}|${d.hp}|${d.damage}`;
    if (key === this.hpKey) return;
    this.hpKey = key;
    this.luckText.setText(this.t('duel.luck', { n: mult(this, d.luck) }));
    const L = this.layout;
    const n = Math.round((DUEL.luckMax - 1) / DUEL.luck);
    const lit = Math.min(n, d.streak);
    const g = this.pips.clear();
    const y = this.site.top + 52;
    for (let i = 0; i < n; i++) g.fillStyle(i < lit ? PALETTE.gold : 0x000000, i < lit ? 1 : 0.5).fillCircle(L.cx + 32 + i * 15, y, 5.5);
    // what the block still takes, one notch per tap
    const h = this.hpPips.clear();
    const gap = 5;
    const w = (BLOCK_W - 20 - gap * (d.hp - 1)) / d.hp;
    const hy = this.blockY + this.blockH / 2 + 26;
    for (let i = 0; i < d.hp; i++) {
      const x = L.cx - BLOCK_W / 2 + 10 + i * (w + gap);
      const left = i < d.hp - d.damage;
      h.fillStyle(0x0c0603, 0.75).fillRect(x - 2, hy - 2, w + 4, 18);
      if (left) h.fillStyle(0xe39a63, 1).fillRect(x, hy, w, 14).fillStyle(0xffffff, 0.35).fillRect(x, hy, w, 4);
    }
  }

  // ---------------------------------------------------------------- before and after

  protected newCard(h: number): Phaser.GameObjects.Container {
    const L = this.layout;
    this.card?.destroy();
    const c = this.add.container(0, 0).setDepth(800);
    const dim = this.add.rectangle(L.cx, L.height / 2, L.width + 60, L.height + 60, 0x0a0502, 0.72).setInteractive();
    const plate = this.add.container(L.cx, L.cy);
    plate.add(skinImage(this, 0, 0, 640, h, PALETTE.paper));
    c.add([dim, plate]);
    this.card = c;
    this.quit.setVisible(false);
    if (!this.oyun.reducedMotion) {
      dim.setAlpha(0);
      this.tweens.add({ targets: dim, alpha: 1, duration: 180 });
      this.juice.pop(plate, 0.86, 260);
    }
    return plate;
  }

  protected showStart(): void {
    const best = session(this.oyun).sim.duel.best;
    const L = this.layout;
    const h = this.target === null ? 820 : 900;
    const p = this.newCard(h);
    let y = -h / 2 + 70;
    p.add(fitText(label(this, 0, y, this.t('duel.title'), { size: 52, color: PALETTE.ink, display: true }), 580));
    y += 56;
    p.add(fitText(label(this, 0, y, this.t('duel.where', { l: this.t(`layer.${at(LAYERS, this.duel.layer).id}`) }), { size: 28, color: PALETTE.inkSoft }), 580));
    y += 50;
    if (this.target !== null) {
      p.add([skinImage(this, 0, y + 34, 560, 92, 0x3a291d, 'face'), fitText(label(this, 0, y + 34, this.t('duel.target', { n: whole(this, this.target) }), { size: 42, color: PALETTE.glint, display: true }), 520)]);
      y += 112;
    }
    const rows: [Phaser.GameObjects.GameObject, string][] = [
      [this.add.image(0, 0, 'pick-0').setScale(0.42), this.t('duel.rule.block', { n: DUEL.block })],
      [this.add.image(0, 0, 'spark').setTint(PALETTE.gold).setScale(2.2), this.t('duel.rule.spot', { n: DUEL.sharp, m: mult(this, DUEL.luckMax) })],
      [this.add.image(0, 0, fossilKey(at(LAYERS, this.duel.layer).id + '-07')).setScale(0.42), this.t('duel.rule.find')],
      [this.add.image(0, 0, 'ico-tick').setScale(1.2), this.t('duel.rule.fair')],
    ];
    const step = 104;
    for (const [art, text] of rows) {
      const cy = y + step / 2;
      p.add([skinImage(this, -250, cy, 88, 88, 0x3a291d, 'face'), art]);
      (art as Phaser.GameObjects.Image).setPosition(-250, cy);
      const t = label(this, -194, cy, text, { size: 29, color: PALETTE.ink, wrap: 480, align: 'left' }).setOrigin(0, 0.5);
      if (t.height > step - 8) t.setScale((step - 8) / t.height);
      p.add(t);
      y += step;
    }
    if (best > 0) p.add(label(this, 0, y + 24, this.t('duel.own', { n: whole(this, best) }), { size: 27, color: PALETTE.inkSoft }));
    const by = L.cy + h / 2 - 74;
    this.buttons = {
      menu: button(this, L.cx - 158, by, this.t('duel.menu'), () => this.leave(), { width: 280, height: 104, fontSize: 38, variant: 'secondary' }),
      start: button(this, L.cx + 152, by, this.t('duel.start'), () => this.start(), { width: 292, height: 104, fontSize: 44 }),
    };
    this.card!.add([this.buttons.menu!, this.buttons.start!]);
  }

  private start(): void {
    if (this.phase !== 'card') return;
    this.phase = 'play';
    this.card?.destroy();
    this.card = null;
    this.buttons = {};
    this.quit.setVisible(true);
    this.oyun.platform.gameplayStart();
    const go = outlined(this, this.layout.cx, this.blockY, this.t('duel.go'), 46, PALETTE.gold, 9).setDepth(620);
    fitText(go, BLOCK_W + 60);
    this.tweens.add({ targets: go, alpha: 0, delay: 1300, duration: 260, onComplete: () => go.destroy() });
  }

  protected finish(): void {
    this.phase = 'result';
    const d = this.duel;
    this.newBest = session(this.oyun).sim.noteDuel(d.score);
    session(this.oyun).flush();
    this.oyun.platform.gameplayStop();
    this.oyun.platform.track('duel_end', { score: d.score, beat: this.target === null ? -1 : Number(d.score > this.target) });
    this.oyun.audio.playPreset(SFX.gong);
    this.oyun.platform.haptic('heavy');
    this.juice.shake(0.4);
    const t = outlined(this, this.layout.cx, this.blockY, this.t('duel.over'), 70, 0xffffff, 12).setDepth(700);
    this.juice.pop(t, 0.4, 300);
    this.time.delayedCall(this.oyun.reducedMotion ? 300 : 900, () => {
      t.destroy();
      this.showResult();
    });
  }

  /** The line that says it plainly: beaten, level, or how much was missing. */
  private verdict(): { text: string; color: number } | null {
    if (this.target === null) return null;
    const d = this.duel.score - this.target;
    if (d > 0) return { text: this.t('duel.won', { n: whole(this, d) }), color: PALETTE.luckInk };
    if (d === 0) return { text: this.t('duel.level'), color: PALETTE.ink };
    return { text: this.t('duel.lost', { n: whole(this, -d) }), color: 0xa3402c };
  }

  protected showResult(): void {
    const L = this.layout;
    const d = this.duel;
    const v = this.verdict();
    const h = v ? 880 : 790;
    const p = this.newCard(h);
    let y = -h / 2 + 64;
    p.add(label(this, 0, y, this.t('duel.score'), { size: 30, color: PALETTE.inkSoft }));
    y += 88;
    const score = label(this, 0, y, whole(this, d.score), { size: 116, color: PALETTE.ink, display: true });
    p.add(score);
    y += 88;
    if (v) {
      p.add([skinImage(this, 0, y + 20, 580, 100, 0xf7efdc, 'face'), fitText(label(this, 0, y + 4, v.text, { size: 38, color: v.color, display: true }), 540), label(this, 0, y + 44, this.t('duel.target', { n: whole(this, this.target!) }), { size: 25, color: PALETTE.inkSoft })]);
      y += 104;
    }
    const own = session(this.oyun).sim.duel.best;
    const best = label(this, 0, y, this.newBest ? this.t('duel.newBest') : this.t('duel.own', { n: whole(this, own) }), { size: 32, color: this.newBest ? PALETTE.luckInk : PALETTE.inkSoft });
    p.add(best);
    y += 46;
    // what it was made of, and the best finds
    p.add(fitText(label(this, 0, y, this.t('duel.made', { a: d.blocks, b: d.finds.length }), { size: 26, color: PALETTE.inkSoft }), 580));
    y += 34;
    this.bestFinds(p, y);
    const by = L.cy + h / 2 - 184;
    this.buttons = {
      share: button(this, L.cx, by, this.t('duel.share'), () => void this.share(), { width: 590, height: 108, fontSize: 35 }),
      menu: button(this, L.cx - 150, by + 114, this.t('duel.menu'), () => this.leave(), { width: 290, height: 96, fontSize: 36, variant: 'secondary' }),
      retry: button(this, L.cx + 150, by + 114, this.t('duel.retry'), () => this.retry(), { width: 290, height: 96, fontSize: 36, variant: 'secondary' }),
    };
    this.card!.add([this.buttons.share!, this.buttons.menu!, this.buttons.retry!]);
    countTo(this, 0, d.score, 700, (n) => score.setText(whole(this, Math.round(n))), 18, 160);
    const won = this.target === null ? this.newBest : d.score > this.target;
    if (won) {
      this.oyun.audio.playPreset(SFX.fanfare);
      this.oyun.platform.haptic('success');
      if (!this.oyun.reducedMotion) this.time.delayedCall(760, () => {
        if (this.phase !== 'result') return;
        this.juice.burst(L.cx, L.cy - h / 2 + 146, { count: 34, color: PALETTE.gold, texture: 'spark', distance: 420, duration: 800 });
      });
    } else this.oyun.audio.playPreset(SFX.chime);
  }

  /** The three best finds as specimens, their upper edge at `y`. */
  protected bestFinds(p: Phaser.GameObjects.Container, y: number): void {
    const { best } = this.duel;
    best.forEach((f, i) => {
      const x = (i - (best.length - 1) / 2) * 196;
      p.add([
        skinImage(this, x, y + 84, 186, 172, 0x3a291d, 'face'),
        this.add.image(x, y + 48, fossilKey(f.fossil.id)).setScale(0.52),
        fitText(label(this, x, y + 104, fossilName(this, f.fossil), { size: 22, color: 0xffffff }), 170),
        label(this, x, y + 140, `+${whole(this, f.points)}`, { size: 32, color: PALETTE.glint, display: true }),
      ]);
    });
  }

  private async share(): Promise<void> {
    const score = this.duel.score;
    const r = await shareChallenge({ game: 'fosil', mode: DUEL_MODE, seed: this.seed, score }, this.t('duel.shareText', { n: whole(this, score) }));
    this.lastShare = r;
    this.oyun.platform.track('duel_share', { result: r });
    if (!this.sys.isActive()) return;
    // above the buttons, not over them
    const position = Math.round(this.layout.top + 90);
    if (r === 'copied') toast(this, this.t('duel.copied'), { position, duration: 2400 });
    else if (r === 'unavailable') toast(this, this.t('duel.noShare'), { position, duration: 2400 });
  }

  /** The same ground once more. */
  private retry(): void {
    this.goTo(SCENES.duel, { seed: this.seed, target: this.target });
  }

  protected leave(): void {
    if (this.phase === 'play') this.oyun.platform.gameplayStop();
    this.goTo(SCENES.menu);
  }

  protected override onPlatformPause(reason: PauseReason): void {
    if (backgroundAware(reason)) session(this.oyun).background();
    else session(this.oyun).flush();
    super.onPlatformPause(reason);
  }

  protected override onPlatformResume(reason: PauseReason): void {
    if (backgroundAware(reason)) session(this.oyun).foreground();
    super.onPlatformResume(reason);
  }

  // ---------------------------------------------------------------- tests

  protected override testActions(): Record<string, (payload: unknown) => void> {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      ...super.testActions(),
      start: () => this.buttons.start?.fire(),
      tap: () => this.strike(this.block.x - BLOCK_W / 2 + 4, this.blockY - this.blockH / 2 + 4),
      tapSpot: () => {
        const p = this.duel.spot ? this.spotAt(this.duel.spot) : { x: this.block.x, y: this.blockY };
        this.strike(p.x, p.y);
      },
      advance: (p) => {
        for (let left = typeof p === 'number' ? p : 1; left > 0 && this.phase === 'play'; left -= 0.05) this.run(0.05);
      },
      share: () => this.buttons.share?.fire(),
      retry: () => this.buttons.retry?.fire(),
      menu: () => (this.buttons.menu ? this.buttons.menu.fire() : this.leave()),
    };
  }

  protected override testState() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const d = this.duel;
    const pos = (o: { x: number; y: number } | undefined) => (o ? { x: Math.round(o.x), y: Math.round(o.y) } : null);
    return {
      phase: this.phase,
      seed: this.seed,
      target: this.target,
      layer: d.layer,
      score: d.score,
      blocks: d.blocks,
      left: Math.round(d.left * 10) / 10,
      streak: d.streak,
      luck: d.luck,
      best: session(this.oyun).sim.duel.best,
      newBest: this.newBest,
      verdict: this.phase === 'result' ? (this.verdict()?.text ?? '') : null,
      card: this.card !== null,
      lastShare: this.lastShare,
      texts: textBoxes(this.card ? [this.card] : this.children.list),
      ui: {
        block: pos({ x: this.block.x, y: this.blockY }),
        spot: this.duel.spot && this.phase === 'play' ? pos(this.spotAt(this.duel.spot)) : null,
        start: pos(this.buttons.start),
        share: pos(this.buttons.share),
        retry: pos(this.buttons.retry),
        menu: pos(this.buttons.menu),
        quit: pos(this.quit),
      },
    };
  }
}
