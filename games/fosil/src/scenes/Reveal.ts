import { label, shade, skinImage, type OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import { SFX } from '../sfx';
import { LAYERS, TIERS, at } from '../sim/data';
import type { Find } from '../sim/dig';
import { fossilKey, PALETTE } from '../textures';
import { addCardLife } from '../fx/CardLife';
import { countTo, edgeFlash } from '../fx/Motion';
import { BAKED, columnTexture } from '../art/skin';
import { capital, fitText, fossilName, luckLine, oddsText, onPaper, outlined, tierName } from './ui';

/** Odds at which the ceremony escalates (GAME.md "Feel"). */
export const CARD_AT = 100;
export const GRAND_AT = 10_000;

export type RevealKind = 'pop' | 'card' | 'grand';

export function revealKind(odds: number): RevealKind {
  return odds >= GRAND_AT ? 'grand' : odds >= CARD_AT ? 'card' : 'pop';
}

interface Host {
  scene: OyunScene;
  /** Where finds come out of (block centre). */
  origin(): { x: number; y: number };
  /** Where a finished reveal flies to (the last-find strip). */
  slot(): { x: number; y: number };
  /** Centre line of the specimen plate: on the strip, or in the header while the drawer covers that. */
  tray(): { x: number; bottom: number };
  /** Called when a reveal lands, to refresh the last-find strip etc. */
  landed(find: Find): void;
  /** Slow-motion factor for the sim while a grand reveal builds up (1 = normal). */
  setSlowMo(f: number): void;
}

const MAX_POPS = 6;
/** The layer whose echo blocks roll older tables: a find from another layer there is an echo find. */
const ECHO_HOME = LAYERS.findIndex((l) => l.twist === 'echo');
const isEcho = (f: Find): boolean => f.block === 'echo' && f.fossil.layer !== ECHO_HOME;

type Haptic = 'light' | 'medium' | 'heavy' | 'success';
/** A distinct haptic pattern per tier: rarer finds buzz longer and harder. */
export const TIER_HAPTICS: readonly (readonly Haptic[])[] = [
  [],
  [],
  ['medium'],
  ['medium', 'medium'],
  ['heavy', 'medium', 'success'],
  ['heavy', 'heavy', 'medium', 'success'],
  ['heavy', 'heavy', 'heavy', 'heavy', 'success'],
];

export function tierHaptics(scene: OyunScene, tier: number, gap = 110): void {
  (TIER_HAPTICS[tier] ?? []).forEach((k, i) => scene.time.delayedCall(i * gap, () => scene.oyun.platform.haptic(k)));
}
/** The specimen plate a rare find is laid on, px. */
const PLATE = { w: 680, h: 170, grand: 212 } as const;
/** An untouched grand find puts itself away after this long, ms. */
const GRAND_REST = 7000;

/**
 * Plays the reveal for every find, scaled by rarity:
 * - common (< 1 in 100): quick pop out of the block with its odds and a tick.
 * - 1 in 100+: the fossil leaps out of the block in light and lands on a specimen plate that comes
 *   up at the last-find strip: name, odds counting up, luck. The block stays free; digging goes on.
 * - 1 in 10,000+: slow motion, light breaks out through the rock, the fossil hangs over the open
 *   dig while its plate slams down below it. A tap puts it away (or it leaves by itself).
 */
export class Reveal {
  private pops = 0;
  private side = 1;
  private cardQueue: { find: Find; from?: { x: number; y: number } }[] = [];
  private cardBusy = false;
  private grandQueue: { find: Find; from?: { x: number; y: number } }[] = [];
  private grand: { overlay: Phaser.GameObjects.Rectangle; objects: Phaser.GameObjects.GameObject[]; hero: Phaser.GameObjects.Container | null; plate: Plate | null; canDismiss: boolean; find: Find } | null = null;
  /** Kind of the last reveal started (test state). */
  lastKind: RevealKind | null = null;

  constructor(private readonly host: Host) {}

  get blocking(): boolean {
    return this.grand !== null;
  }

  get canDismiss(): boolean {
    return this.grand?.canDismiss ?? false;
  }

  get busy(): string | null {
    return this.grand ? 'grand' : this.cardBusy ? 'card' : null;
  }

  show(find: Find, from?: { x: number; y: number }): void {
    const kind = revealKind(find.fossil.odds);
    this.lastKind = kind;
    if (kind === 'grand') {
      this.grandQueue.push({ find, from });
      if (!this.grand) this.nextGrand();
    } else if (kind === 'card') {
      if (this.cardQueue.length >= 3) {
        this.pop(find, from);
        return;
      }
      this.cardQueue.push({ find, from });
      if (!this.cardBusy && !this.grand) this.nextCard();
    } else this.pop(find, from);
  }

  /** Tap on the grand overlay. Returns true when it closed. */
  dismiss(): boolean {
    const g = this.grand;
    if (!g || !g.canDismiss) return false;
    const s = this.host.scene;
    const slot = this.host.slot();
    this.grand = null;
    for (const o of g.objects) {
      // stop the endless spin / blink tweens before the objects go away (no leak per find)
      s.tweens.killTweensOf(o);
      if (o instanceof Phaser.GameObjects.Container) for (const c of o.list) s.tweens.killTweensOf(c);
      s.tweens.add({ targets: o, alpha: 0, duration: 220, onComplete: () => o.destroy() });
    }
    s.tweens.add({ targets: g.overlay, fillAlpha: 0, duration: 260, onComplete: () => g.overlay.destroy() });
    if (g.hero) {
      const hero = g.hero;
      s.tweens.killTweensOf(hero);
      s.tweens.add({ targets: hero, x: slot.x, duration: 340, ease: 'Sine.easeInOut' });
      s.tweens.add({ targets: hero, y: slot.y, scale: 0.35, duration: 340, ease: 'Back.easeIn', onComplete: () => hero.destroy() });
    }
    if (g.plate) this.stow(g.plate, g.find, 300);
    else this.host.landed(g.find);
    if (this.grandQueue.length) s.time.delayedCall(300, () => this.nextGrand());
    else if (this.cardQueue.length) s.time.delayedCall(300, () => {
      if (!this.cardBusy && !this.grand) this.nextCard();
    });
    return true;
  }

  // ------------------------------------------------------------------ common

  private pop(find: Find, from?: { x: number; y: number }): void {
    const s = this.host.scene;
    const o = from ?? this.host.origin();
    s.oyun.audio.playPreset(SFX.tick, { pitch: find.fossil.tier * 3 + (find.isNew ? 4 : 0), volume: find.source === 'assistant' ? 0.5 : 1 });
    if (this.pops >= MAX_POPS) {
      this.host.landed(find);
      return;
    }
    this.pops++;
    const slot = this.host.slot();
    const img = s.add.image(o.x, o.y + 70, fossilKey(find.fossil.id)).setDepth(600).setScale(0.15);
    const tierColor = at(TIERS, find.fossil.tier).color;
    const ring = s.add.circle(o.x, o.y + 70, 58, tierColor, 0.35).setDepth(599).setScale(0.2);
    const odds = outlined(s, o.x, o.y + 70, oddsText(s, find.fossil.odds), 34, find.fossil.tier === 0 ? 0xffffff : tierColor, 7).setDepth(601).setAlpha(0);
    const luck = outlined(s, o.x, o.y + 110, luckLine(s, find.source, find.luck), 24, find.source === 'assistant' ? PALETTE.mist : PALETTE.luck, 5).setDepth(601).setAlpha(0);
    // alternate sides so back-to-back finds never print their odds on top of each other
    this.side = -this.side;
    const dx = this.side * (70 + Math.random() * 70);
    s.tweens.add({ targets: [img, ring], scale: 0.62, y: o.y - 120, x: o.x + dx, duration: 230, ease: 'Back.easeOut' });
    s.tweens.add({ targets: odds, alpha: 1, y: o.y - 30, x: o.x + dx, duration: 230, ease: 'Cubic.easeOut' });
    s.tweens.add({ targets: luck, alpha: 1, y: o.y + 2, x: o.x + dx, duration: 230, ease: 'Cubic.easeOut' });
    if (find.isNew) {
      const tag = outlined(s, o.x + dx, o.y - 200, s.t('reveal.new'), 34, PALETTE.gold, 7).setDepth(602);
      s.juice.pop(tag, 0.4, 260);
      s.tweens.add({ targets: tag, alpha: 0, delay: 600, duration: 250, onComplete: () => tag.destroy() });
      // a first find: a ring of its tier colour snaps out around it as it lands in the air
      if (!s.oyun.reducedMotion) {
        const halo = s.add.circle(o.x + dx, o.y - 120, 44).setStrokeStyle(6, find.fossil.tier === 0 ? PALETTE.gold : tierColor, 1).setDepth(598).setAlpha(0);
        s.tweens.add({ targets: halo, alpha: { from: 0.9, to: 0 }, scale: { from: 0.7, to: 2 }, delay: 200, duration: 380, ease: 'Cubic.easeOut', onComplete: () => halo.destroy() });
      }
    }
    s.tweens.add({
      targets: [img, ring],
      x: slot.x,
      y: slot.y,
      scale: 0.25,
      alpha: 0.4,
      delay: find.isNew ? 520 : 330,
      duration: 260,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        img.destroy();
        ring.destroy();
        this.pops--;
        this.host.landed(find);
      },
    });
    s.tweens.add({ targets: [odds, luck], alpha: 0, delay: find.isNew ? 520 : 330, duration: 200, onComplete: () => {
      odds.destroy();
      luck.destroy();
    } });
  }

  // ------------------------------------------------------------------ 1 in 100+

  private nextCard(): void {
    const next = this.cardQueue.shift();
    if (!next) {
      this.cardBusy = false;
      return;
    }
    this.cardBusy = true;
    const { find } = next;
    const s = this.host.scene;
    const reduced = s.oyun.reducedMotion;
    const o = next.from ?? this.host.origin();
    const tier = at(TIERS, find.fossil.tier);
    const big = find.fossil.odds >= 1000;
    const RISE = 300;
    const FLY = 330;

    // 1. It leaps out of the rock in its own light, turning, and hangs for a blink.
    const hero = this.hero(find, o.x, o.y + 60, 700);
    hero.setScale(0.3).setAngle(reduced ? 0 : -50);
    s.tweens.add({ targets: hero, y: o.y - 60, scale: big ? 1.15 : 1, angle: 8, duration: RISE, ease: 'Back.easeOut' });
    s.oyun.audio.playPreset(SFX.flip);
    s.juice.burst(o.x, o.y + 40, { count: big ? 16 : 10, color: at(at(LAYERS, find.fossil.layer).bands, 1), texture: 'chip', distance: 210 });
    if (big) this.ring(o.x, o.y - 40, tier.color, 70, 3.4);

    // 2. An arc down to the plate, which comes up to meet it.
    const plate = new Plate(s, find, this.host.tray(), PLATE.h);
    const drop = plate.well;
    s.tweens.add({ targets: hero, x: drop.x, delay: RISE + 60, duration: FLY, ease: 'Sine.easeInOut' });
    s.tweens.add({ targets: hero, y: drop.y, scale: plate.artScale, angle: reduced ? 0 : 360, delay: RISE + 60, duration: FLY, ease: 'Back.easeIn' });
    plate.rise(RISE - 40);

    // 3. It lands: the plate gives under it, sparks fly, the words and the odds come up.
    s.time.delayedCall(RISE + 60 + FLY, () => {
      hero.destroy();
      plate.land();
      s.oyun.audio.playPreset(SFX.chime, { pitch: Math.min(6, find.fossil.tier * 2 - 4) });
      s.juice.feedback('medium', drop.x, drop.y, tier.color);
      tierHaptics(s, find.fossil.tier);
      s.juice.burst(drop.x, drop.y, { count: big ? 20 : 12, color: tier.color, texture: 'spark', distance: 230 });
      if (big) this.ring(drop.x, drop.y, tier.color, 60, 4);
    });
    s.time.delayedCall(RISE + 60 + FLY + (big ? 2300 : 1750), () => {
      this.stow(plate, find, 220, () => {
        if (this.grandQueue.length && !this.grand) this.nextGrand();
        else this.nextCard();
      });
    });
  }

  /** The plate sinks into the strip, which now shows the find. */
  private stow(plate: Plate, find: Find, ms: number, then?: () => void): void {
    plate.sink(this.host.slot().y, ms, () => {
      this.host.landed(find);
      then?.();
    });
  }

  /** The fossil itself, in a halo and slow rays of its rarity's colour. */
  private hero(find: Find, x: number, y: number, depth: number): Phaser.GameObjects.Container {
    const s = this.host.scene;
    const color = at(TIERS, find.fossil.tier).color;
    const c = s.add.container(x, y).setDepth(depth);
    const rays = s.add.container(0, 0);
    for (let i = 0; i < 9; i++) rays.add(s.add.image(0, 0, 'ray').setOrigin(0.5, 0).setAngle(i * 40).setTint(color).setAlpha(0.6).setScale(0.9, i % 2 ? 0.42 : 0.56).setBlendMode(Phaser.BlendModes.ADD));
    c.add([rays, s.add.image(0, 0, 'glow').setTint(color).setScale(2.4).setAlpha(0.8), s.add.image(5, 9, fossilKey(find.fossil.id)).setTint(PALETTE.shadow).setTintMode(Phaser.TintModes.FILL).setAlpha(0.4), s.add.image(0, 0, fossilKey(find.fossil.id))]);
    if (!s.oyun.reducedMotion) {
      const spin = s.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });
      c.once(Phaser.GameObjects.Events.DESTROY, () => spin.remove());
    }
    return c;
  }

  private ring(x: number, y: number, color: number, r: number, grow: number, delay = 0, depth = 690): void {
    const s = this.host.scene;
    if (s.oyun.reducedMotion) return;
    const ring = s.add.circle(x, y, r).setStrokeStyle(30 / grow, color, 1).setDepth(depth).setAlpha(0);
    s.tweens.add({ targets: ring, scale: grow, alpha: { from: 1, to: 0 }, delay, duration: 520, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
  }

  // ------------------------------------------------------------------ 1 in 10,000+

  private nextGrand(): void {
    const next = this.grandQueue.shift();
    if (!next) return;
    const { find } = next;
    const s = this.host.scene;
    const L = s.layout;
    const o = next.from ?? this.host.origin();
    const home = this.host.origin();
    const tier = at(TIERS, find.fossil.tier);
    const cam = s.cameras.main;
    const reduced = s.oyun.reducedMotion;
    const objects: Phaser.GameObjects.GameObject[] = [];
    const bands = at(LAYERS, find.fossil.layer).bands;

    // catches the tap that puts the find away; the dig stays in sight under a light dusk
    const overlay = s.add.rectangle(L.cx, L.height / 2, L.width + 40, L.height + 40, 0x0c0603, 0).setDepth(640).setInteractive();
    overlay.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.dismiss());
    const grand = { overlay, objects, hero: null as Phaser.GameObjects.Container | null, plate: null as Plate | null, canDismiss: false, find };
    this.grand = grand;
    s.oyun.platform.haptic('medium');

    // 1. The world slows; light forces its way out of the rock, shaft by shaft.
    this.host.setSlowMo(0.15);
    s.oyun.audio.playPreset(SFX.longChime);
    s.tweens.add({ targets: overlay, fillAlpha: 0.34, duration: 700, ease: 'Sine.easeOut' });
    if (!reduced) s.tweens.add({ targets: cam, zoom: 1.07, duration: 850, ease: 'Sine.easeInOut' });
    const beams = s.add.container(o.x, o.y).setDepth(650);
    for (let i = 0; i < 11; i++) {
      const beam = s.add.image(0, 0, 'ray').setOrigin(0.5, 0).setAngle(i * 33 + (i % 3) * 9).setTint(i % 3 ? tier.color : 0xffffff).setBlendMode(Phaser.BlendModes.ADD).setScale(0.35, 0).setAlpha(0.95);
      beams.add(beam);
      s.tweens.add({ targets: beam, scaleY: 0.75 + (i % 4) * 0.22, scaleX: 1.1, delay: i * 65, duration: 260, ease: 'Expo.easeOut' });
    }
    objects.push(beams);
    if (!reduced) s.tweens.add({ targets: beams, angle: 360, duration: 26000, repeat: -1 });
    const core = s.add.image(o.x, o.y, 'glow').setTint(tier.color).setDepth(651).setScale(0.5).setAlpha(0.2).setBlendMode(Phaser.BlendModes.ADD);
    objects.push(core);
    s.tweens.add({ targets: core, scale: 3.6, alpha: 1, duration: 880, ease: 'Quad.easeIn' });
    // splinters are lifted off the block and hang in the air
    for (let i = 0; i < 18; i++) {
      const chip = s.add.image(o.x + (Math.random() - 0.5) * 380, o.y + (Math.random() - 0.2) * 240, 'chip').setDepth(652).setTint(at(bands, i % 5)).setScale(0.8 + Math.random() * 1.6);
      objects.push(chip);
      s.tweens.add({ targets: chip, y: chip.y - 60 - Math.random() * 120, angle: (Math.random() - 0.5) * 240, duration: 880, ease: 'Sine.easeOut' });
      s.tweens.add({ targets: chip, x: chip.x + (chip.x - o.x) * 2.4, y: `+=${380 + Math.random() * 300}`, alpha: 0, delay: 900, duration: 620, ease: 'Quad.easeIn' });
    }

    // 2. It breaks free at full speed: flash at the edges, shake, and there it is.
    s.time.delayedCall(900, () => {
      if (this.grand !== grand) return;
      this.host.setSlowMo(1);
      if (!reduced) s.tweens.add({ targets: cam, zoom: 1, duration: 180, ease: 'Back.easeOut' });
      const hero = this.hero(find, o.x, o.y, 700);
      grand.hero = hero;
      if (find.fossil.tier >= 6) {
        // singular: a black sun stands behind it
        hero.addAt(s.add.circle(0, 0, 128, 0x0c0603, 0.9).setStrokeStyle(6, 0xffffff, 0.9), 2);
      }
      hero.setScale(0.4).setAngle(reduced ? 0 : -120);
      s.tweens.add({ targets: hero, x: home.x, y: home.y - 14, angle: 0, scale: 1.75, duration: 420, ease: 'Back.easeOut', onComplete: () => {
        if (!reduced && hero.active) s.tweens.add({ targets: hero, y: hero.y - 16, angle: 4, yoyo: true, repeat: -1, duration: 1500, ease: 'Sine.easeInOut' });
      } });
      s.tweens.add({ targets: core, alpha: 0.35, scale: 5, duration: 520, ease: 'Cubic.easeOut' });
      edgeFlash(s, tier.color, 800, 900, 0.8);
      s.juice.shake(0.5);
      s.juice.hitStop(120);
      s.oyun.platform.haptic('heavy');
      s.juice.burst(o.x, o.y, { count: 32, color: tier.color, texture: 'spark', distance: 420, duration: 900 });
      s.juice.burst(o.x, o.y, { count: 14, color: at(bands, 1), texture: 'chip', distance: 360, duration: 700 });
      for (let k = 0; k < Math.max(1, (find.fossil.tier - 3) * 2); k++) this.ring(o.x, o.y, k % 2 ? 0xffffff : tier.color, 80, 5 + k, k * 140);
      if (find.fossil.tier >= 6) s.time.delayedCall(260, () => {
        if (this.grand === grand) edgeFlash(s, 0xffffff, 700, 900, 0.6);
      });
    });

    // 3. The plate slams down under it with the name and the odds.
    s.time.delayedCall(1180, () => {
      if (this.grand !== grand) return;
      const plate = new Plate(s, find, this.host.tray(), PLATE.grand);
      grand.plate = plate;
      plate.slam(() => {
        s.oyun.audio.playPreset(SFX.slam);
        s.juice.shake(0.4);
        s.oyun.platform.haptic('heavy');
        const w = plate.box;
        for (const k of [-1, 0, 1]) s.juice.burst(w.x + k * 250, w.y + PLATE.grand * 0.4, { count: 7, color: k ? PALETTE.sand : 0xffffff, texture: 'chip', distance: 170 });
      });
    });

    // 4. Gold rain behind it, and the prompt; only then can a tap close it.
    s.time.delayedCall(1800, () => {
      if (this.grand !== grand) return;
      tierHaptics(s, find.fossil.tier, 140);
      if (!reduced) for (let i = 0; i < 22 + Math.max(0, find.fossil.tier - 4) * 16; i++) {
        const star = s.add.image(Math.random() * L.width, L.top - 40 - Math.random() * 300, i % 4 ? 'spark' : 'chip').setDepth(655).setTint(i % 3 ? tier.color : PALETTE.glint).setScale(0.6 + Math.random() * 0.9);
        objects.push(star);
        s.tweens.add({ targets: star, y: L.height + 60, angle: 360 * (Math.random() < 0.5 ? 1 : -1), duration: 2200 + Math.random() * 1800, ease: 'Sine.easeIn' });
      }
      grand.plate?.prompt(s.t('reveal.tap'));
      grand.canDismiss = true;
      s.time.delayedCall(GRAND_REST, () => {
        if (this.grand === grand) this.dismiss();
      });
    });
  }
}

/**
 * A museum label for one find: bone in a frame of its rarity's stone, the fossil bedded at the
 * left, its name, its odds large, and the luck it was rolled at. Stands on the last-find strip.
 */
class Plate {
  readonly box: Phaser.GameObjects.Container;
  /** Where the flying fossil lands (screen px), and at what size. */
  readonly well: { x: number; y: number };
  readonly artScale: number;
  private readonly art: Phaser.GameObjects.Image;
  private readonly words: Phaser.GameObjects.Text[];
  private readonly tags: Phaser.GameObjects.Container[] = [];
  private readonly odds: Phaser.GameObjects.Text;
  private readonly restY: number;

  constructor(private readonly s: OyunScene, private readonly find: Find, tray: { x: number; bottom: number }, private readonly h: number) {
    const f = find.fossil;
    const w = PLATE.w;
    const tier = at(TIERS, f.tier);
    const grand = h > PLATE.h;
    this.restY = tray.bottom - h / 2;
    const ww = h - 26;
    const wx = -w / 2 + 16 + ww / 2;
    const c = s.add.container(tray.x, this.restY).setDepth(710);
    this.box = c;
    const well = s.add.image(wx, 0, columnTexture(s, ww, h - 26, tier.color)).setScale(BAKED);
    this.artScale = (ww - 14) / 160;
    this.art = s.add.image(wx, 0, fossilKey(f.id)).setScale(this.artScale).setVisible(false);
    this.well = { x: tray.x + wx, y: this.restY };
    c.add([skinImage(s, 0, 0, w + 14, h + 14, shade(tier.color, -0.12)), skinImage(s, 0, 0, w, h, PALETTE.paper, 'face'), well, s.add.image(wx, 0, 'glow').setScale(ww / 112).setAlpha(0.55), this.art]);
    addCardLife(s, c, f.tier, w - 40, h);
    const x = wx + ww / 2 + 24;
    const room = w / 2 - 26 - x;
    const text = (y: number, t: string, size: number, color: number, display = false): Phaser.GameObjects.Text => {
      const o = fitText(label(s, x, y, t, { size, color, display }).setOrigin(0, 0.5), room);
      c.add(o);
      return o;
    };
    const who = find.source === 'assistant' ? PALETTE.inkSoft : PALETTE.luckInk;
    this.odds = text(grand ? 34 : 18, oddsText(s, f.odds), grand ? 66 : 46, onPaper(tier.color), true);
    this.words = [
      text(grand ? -72 : -61, tierName(s, f), grand ? 28 : 23, onPaper(tier.color)),
      text(grand ? -30 : -28, fossilName(s, f), grand ? 46 : 34, PALETTE.ink),
      this.odds,
      text(grand ? 84 : 60, capital(luckLine(s, find.source, find.luck), s.oyun.lang), grand ? 28 : 24, who),
    ];
    // stickers along the top edge, from the right
    const notes: string[] = [];
    if (find.isNew) notes.push(s.t('reveal.new'));
    if (find.fusions > 0) notes.push(s.t(`grade.${find.grade}`));
    if (find.source === 'glint') notes.push(s.t('reveal.glint'));
    if (find.pity) notes.push(s.t('reveal.pity'));
    else if (isEcho(find)) notes.push(s.t('reveal.echo'));
    else if (find.block === 'boss') notes.push(s.t('reveal.boss'));
    let right = w / 2 - 14;
    notes.forEach((n, i) => {
      const t = label(s, 0, -1, n, { size: 27, color: i ? PALETTE.ink : 0xffffff, display: true });
      const tw = Math.round(t.width) + 34;
      const tag = s.add.container(right - tw / 2, -h / 2 - 6, [skinImage(s, 0, 0, tw, 42, i ? PALETTE.yellow : PALETTE.coral), t]).setAngle(i % 2 ? -2 : 3).setVisible(false);
      right -= tw + 10;
      c.add(tag);
      this.tags.push(tag);
    });
    for (const o of this.words) o.setAlpha(0);
    c.setVisible(false);
  }

  /** Come up out of the ground, empty, to catch the find. */
  rise(delay: number): void {
    this.box.setY(this.restY + 90).setAlpha(0).setVisible(true);
    this.s.tweens.add({ targets: this.box, y: this.restY, delay, duration: 240, ease: 'Back.easeOut' });
    this.s.tweens.add({ targets: this.box, alpha: 1, delay, duration: 90 });
  }

  /** The find is on the plate: it gives under the weight, then the words come up. */
  land(): void {
    if (!this.box.active) return;
    this.art.setVisible(true);
    if (!this.s.oyun.reducedMotion) {
      this.s.tweens.add({ targets: this.box, y: this.restY + 12, duration: 60, yoyo: true, ease: 'Quad.easeOut' });
      this.s.tweens.add({ targets: this.art, scaleX: this.artScale * 1.18, scaleY: this.artScale * 0.82, duration: 70, yoyo: true, ease: 'Quad.easeOut' });
    }
    this.speak();
  }

  /** Falls in from above, oversized, find and all. */
  slam(hit: () => void): void {
    this.art.setVisible(true);
    this.box.setVisible(true).setScale(1.5).setAlpha(0).setY(this.restY - 130);
    this.s.tweens.add({ targets: this.box, scale: 1, alpha: 1, y: this.restY, duration: 200, ease: 'Quad.easeIn', onComplete: () => {
      hit();
      this.speak();
    } });
  }

  private speak(): void {
    const s = this.s;
    this.words.forEach((t, i) => {
      const x = t.x;
      t.setX(x + 26);
      s.tweens.add({ targets: t, x, alpha: 1, delay: i * 50, duration: 180, ease: 'Cubic.easeOut' });
    });
    // the odds run up to their number, and stop on it with a jolt
    const f = this.find.fossil;
    const room = PLATE.w / 2 - 26 - this.odds.x + 26;
    countTo(s, f.odds / 20, f.odds, 420, (v) => {
      if (this.odds.active) fitText(this.odds.setText(oddsText(s, Math.max(2, Math.round(v)))), room);
    }, 14, 60);
    s.time.delayedCall(s.oyun.reducedMotion ? 0 : 490, () => {
      if (!this.odds.active) return;
      const k = this.odds.scaleX;
      if (!s.oyun.reducedMotion) s.tweens.add({ targets: this.odds, scale: { from: k * 1.22, to: k }, duration: 200, ease: 'Back.easeOut' });
      this.tags.forEach((t, i) => {
        t.setVisible(true).setScale(2).setAlpha(0);
        s.tweens.add({ targets: t, scale: 1, alpha: 1, delay: i * 90, duration: 150, ease: 'Quad.easeIn' });
      });
    });
  }

  /** "Tap to continue", in the free corner of the luck line. */
  prompt(text: string): void {
    const t = fitText(label(this.s, PLATE.w / 2 - 26, 84, text, { size: 26, color: PALETTE.inkSoft }).setOrigin(1, 0.5), 250);
    this.box.add(t);
    const blink = this.s.tweens.add({ targets: t, alpha: 0.35, yoyo: true, repeat: -1, duration: 600 });
    t.once('destroy', () => blink.remove());
  }

  sink(y: number, ms: number, done: () => void): void {
    this.s.tweens.killTweensOf(this.box);
    this.s.tweens.add({ targets: this.box, y, scaleY: 94 / this.h, scaleX: 0.94, duration: ms, ease: 'Cubic.easeIn', onComplete: () => {
      this.box.destroy();
      done();
    } });
  }
}
