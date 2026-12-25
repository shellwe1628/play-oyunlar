import { button, label, OyunScene, skinImage, STORE_BUILD, type Button } from '@oyun/core';
import type { PauseReason } from '@oyun/core/pure';
import Phaser from 'phaser';
import { BAKED } from '../art/skin';
import { BAY, columnStone, hallBeam, hallPlan, hallWall, plinthTexture, visitorTexture } from '../art/hall';
import { calmShake, Motes } from '../fx/Motion';
import { Particles } from '../fx/Particles';
import { boneTexture, giantThumb, Skeleton } from '../fx/Skeleton';
import { backgroundAware, session } from '../session';
import { SFX } from '../sfx';
import { at, LAYERS } from '../sim/data';
import type { DigSim } from '../sim/dig';
import { formatOddsNumber } from '../sim/format';
import { BONES, bonesFound, bonesLoose, bonesMissing, bonesPlaced, SKELETON_BY_ID, SKELETONS, skeletonDone, type BoneId, type SkeletonId } from '../sim/skeletons';
import { FRAME, PALETTE } from '../textures';
import { textBoxes } from './boxes';
import { clock, giantBonusText } from './giantText';
import { SCENES } from './keys';
import { chiselled, fitText, lang, outlined } from './ui';

/** Foot of the page, from the bottom up: buttons, the row of giants, the shelf, the plaque. */
const FOOT = { buttons: 70, thumbs: 172, shelf: 298, plaque: 446 } as const;
const SHELF_H = 142;
const PLAQUE_H = 132;
/** How near its place a dropped bone has to be, layout px. */
const REACH = 150;
/** The bone hangs this far above the finger, so that it is not hidden by it. */
const LIFT = 70;

/** The pitch of each call, semitones. */
const VOICE: Record<SkeletonId, number> = { mammoth: 7, rex: 0, plesio: 12, longneck: 3, flyer: 19, serpent: -4 };

interface Held {
  bone: BoneId;
  img: Phaser.GameObjects.Image;
  /** Its scale on the shelf and in its place. */
  small: number;
  unit: number;
  home: { x: number; y: number };
  from: { x: number; y: number };
  moved: number;
  /** Let go: it is flying to its place or back to the shelf. */
  flying: boolean;
}

/**
 * The Hall of Giants: a bay for each skeleton, side by side. Found bones lie on the shelf; dragged
 * (or tapped) to their chalk outline they lock into place, and a finished skeleton comes alive.
 * Test actions: pick {id}, place {bone}, skip, poke, dig, back.
 */
export class HallScene extends OyunScene {
  protected override autoPause = true;
  private sim!: DigSim;
  private index = 0;
  private floor = 0;
  private scaleOf: Record<string, number> = {};
  private walls!: Phaser.GameObjects.Container;
  private stage!: Phaser.GameObjects.Container;
  private columns!: Phaser.GameObjects.Container;
  private bays: { rig: Skeleton; beam: Phaser.GameObjects.Image; visitor: Phaser.GameObjects.Image; box: Phaser.GameObjects.Container; plinth: Phaser.GameObjects.Image }[] = [];
  private dim!: Phaser.GameObjects.Rectangle;
  private ui!: Phaser.GameObjects.Container;
  private plaque!: Phaser.GameObjects.Container;
  private shelf!: Phaser.GameObjects.Container;
  private thumbs!: Phaser.GameObjects.Container;
  private thumbSpots: { x: number; y: number }[] = [];
  private digButton!: Button;
  private backButton!: Button;
  private countText!: Phaser.GameObjects.Text;
  private traceText: Phaser.GameObjects.Text | null = null;
  private shelfKey = '';
  private items: Held[] = [];
  private held: Held | null = null;
  private pan = 0;
  private panTo = 0;
  private swipe: { x: number; pan: number; t: number } | null = null;
  private dust!: Particles;
  private motes!: Motes;
  /** The coming alive in progress. */
  private show: { t: number; rig: Skeleton; step: number; title: Phaser.GameObjects.Text; skip: Phaser.GameObjects.Text } | null = null;
  private poking: { rig: Skeleton; t: number } | null = null;
  private beat = 0;
  /** A new bone came up while a piece was in the hand: the shelf is laid out again after it. */
  private stale = false;
  /** The hall moves down into the middle of the screen while the foot of the page is away. */
  private sink = 0;
  private shade!: Phaser.GameObjects.Graphics;
  private heads: Phaser.GameObjects.Text[] = [];

  constructor() {
    super(SCENES.hall);
  }

  create(data?: { id?: SkeletonId }): void {
    const ses = session(this.oyun);
    this.sim = ses.sim;
    this.bays = [];
    this.items = [];
    this.held = null;
    this.show = null;
    this.poking = null;
    this.swipe = null;
    this.sink = 0;
    this.stale = false;
    this.shelfKey = '';
    this.scaleOf = {};
    calmShake(this);
    const L = this.layout;
    this.cameras.main.setBackgroundColor(0x120b07);
    this.floor = Math.round(L.bottom - FOOT.plaque - PLAQUE_H / 2 - 74);
    const plan = hallPlan(this.floor, L.top);
    // open where there is something to do: a bone to place, else where the digging is
    const loose = SKELETONS.findIndex((s) => bonesLoose(this.sim.bones, s.id).length > 0 || (skeletonDone(this.sim.bones, s.id) && !this.sim.bones.giants[s.id]?.awake));
    const here = SKELETONS.findIndex((s) => s.layers.includes(this.sim.layer));
    this.index = data?.id ? SKELETONS.findIndex((s) => s.id === data.id) : loose >= 0 ? loose : Math.max(0, here);
    this.pan = this.panTo = this.index;

    this.walls = this.add.container(0, 0).setDepth(0);
    this.stage = this.add.container(0, 0).setDepth(20);
    this.columns = this.add.container(0, 0).setDepth(5);
    this.dim = this.add.rectangle(L.cx, L.height / 2, L.width + 60, L.height + 60, 0x0a0502, 0).setDepth(10);
    const wall = hallWall(this, L.height, this.floor, L.top);
    const beamKey = hallBeam(this, this.floor - plan.window + 20);
    SKELETONS.forEach((s, i) => {
      const x = i * BAY;
      this.walls.add(this.add.image(x, 0, wall).setOrigin(0.5, 0).setScale(BAKED));
      // the niche glows faintly in the colour of its own layers
      this.walls.add(this.add.image(x, this.floor - 300, 'glow').setTint(at(FRAME, at(s.layers, 0))).setBlendMode('ADD').setAlpha(0.42).setDisplaySize(860, 980));
      const box = this.add.container(x, this.floor);
      const plinth = this.add.image(0, -8, plinthTexture(this)).setScale(BAKED).setOrigin(0.5, 0).setY(-30 - 2);
      const beam = this.add.image(0, plan.window - 20 - this.floor, beamKey).setOrigin(0.5, 0).setScale(BAKED).setBlendMode('ADD').setAlpha(skeletonDone(this.sim.bones, s.id) ? 0.85 : 0.45);
      const rig = new Skeleton(this, s.id, bonesPlaced(this.sim.bones, s.id), this.oyun.reducedMotion);
      const g = rig.giant;
      const room = this.floor - (L.top + 118);
      const k = Math.min(1.12, (BAY - 26) / (g.box.r - g.box.l), room / -g.box.t);
      this.scaleOf[s.id] = k;
      rig.root.setScale(k).setX((-(g.box.l + g.box.r) / 2) * k);
      rig.onStep = (sx) => this.footfall(rig, sx);
      const hung = g.wires !== undefined;
      const vx = s.id === 'mammoth' ? 282 : s.id === 'longneck' ? -262 : hung ? 250 : 268;
      const visitor = this.add.image(vx, 66, visitorTexture(this)).setOrigin(0.5, 0.97).setScale((BAKED * g.human * k * 1.04) / 200);
      box.add([plinth, rig.root, beam, visitor]);
      this.stage.add(box);
      if (skeletonDone(this.sim.bones, s.id) && this.sim.bones.giants[s.id]?.awake) this.settle(rig);
      this.bays.push({ rig, beam, visitor, box, plinth });
    });
    for (let i = 0; i <= SKELETONS.length; i++) this.columns.add(this.add.image((i - 0.5) * BAY, 0, columnStone(this, this.floor + 70)).setOrigin(0.5, 0).setScale(BAKED));
    // the head of the hall and its foot fall into the dark, so that the words stand on it
    this.shade = this.add.graphics().setDepth(45).fillStyle(0x0c0603, 1).fillRect(-40, -500, L.width + 80, 501).fillGradientStyle(0x0c0603, 0x0c0603, 0x0c0603, 0x0c0603, 1, 1, 0, 0).fillRect(-40, 0, L.width + 80, L.top + 190);
    this.motes = new Motes(this, { x: L.cx - 230, y: plan.window, w: 460, h: this.floor - plan.window, count: 22, colors: [0xffe6b0, 0xfff6dc], alpha: 0.55, scale: [0.14, 0.42], rise: 9, depth: 44, additive: true });
    this.dust = new Particles(this, 220, 46);

    const title = chiselled(fitText(label(this, L.left + 32, L.top + 56, this.t('hall.title'), { size: 50, color: 0xffffff, display: true }).setOrigin(0, 0.5).setDepth(101), L.width - 260));
    this.countText = label(this, L.right - 30, L.top + 58, '', { size: 28, color: PALETTE.mist }).setOrigin(1, 0.5).setDepth(101);

    this.heads = [title, this.countText];

    this.ui = this.add.container(0, 0).setDepth(100);
    const footTop = L.bottom - FOOT.plaque - PLAQUE_H / 2;
    this.ui.add(this.add.graphics().fillGradientStyle(0x0c0603, 0x0c0603, 0x0c0603, 0x0c0603, 0, 0, 0.9, 0.9).fillRect(0, footTop - 10, L.width, 130).fillStyle(0x0c0603, 0.9).fillRect(0, footTop + 120, L.width, L.height - footTop));
    this.thumbs = this.add.container(0, 0);
    this.plaque = this.add.container(L.cx, L.bottom - FOOT.plaque);
    this.shelf = this.add.container(0, 0);
    this.ui.add([this.thumbs, this.shelf, this.plaque]);
    this.backButton = button(this, L.cx - 172, L.bottom - FOOT.buttons, this.t('hall.back'), () => this.goTo(SCENES.museum), { width: 316, height: 104, fontSize: 40, variant: 'secondary' });
    this.digButton = button(this, L.cx + 172, L.bottom - FOOT.buttons, this.t('hall.dig'), () => this.dig(), { width: 316, height: 104, fontSize: 44 });
    this.ui.add([this.backButton, this.digButton]);

    // (the scene's input drops its listeners by itself when the scene shuts down)
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => this.onMove(p));
    for (const up of [Phaser.Input.Events.POINTER_UP, Phaser.Input.Events.POINTER_UP_OUTSIDE]) this.input.on(up, (p: Phaser.Input.Pointer) => this.onUp(p));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => ses.flush());
    this.applyPan();
    // the bay you look at is painted before the first frame, its neighbours while you look
    this.bay.rig.bake(this.oyun.reducedMotion ? 400 : 120);
    this.redraw();
  }

  private get def() {
    return at(SKELETONS, this.index);
  }
  private get bay() {
    return at(this.bays, this.index);
  }

  // ---------------------------------------------------------------- frame

  override update(_t: number, delta: number): void {
    const dt = Math.min(delta, 250) / 1000;
    const ses = session(this.oyun);
    const r = this.sim.tick(dt);
    for (const f of r.finds) ses.queueFind(f);
    ses.queueEvents(r.events);
    ses.autosave();
    // a bone that came up while you stand here lands on the shelf
    if (r.events.some((e) => e.kind === 'bone')) this.stale = true;
    // (never while one is in the hand: that would clear the shelf under it)
    if (this.stale && !this.held && !this.show) this.redraw();
    // paint: the bay in view first, then its neighbours, a little per frame
    const near = [this.index, this.index + 1, this.index - 1].map((i) => this.bays[i]).filter((b) => b !== undefined);
    const next = near.find((b) => !b.rig.ready);
    if (next && !this.held && !this.show) next.rig.bake(9);
    if (!this.swipe && this.pan !== this.panTo) {
      const d = this.panTo - this.pan;
      this.pan = Math.abs(d) < 0.002 || this.oyun.reducedMotion ? this.panTo : this.pan + d * Math.min(1, dt * 11);
      this.applyPan();
    }
    if (this.show) this.playShow(dt);
    else if (this.poking) this.playPoke(dt);
    for (const b of this.bays) {
      if (!b.box.visible) continue;
      b.rig.update(dt);
      // a finished giant stands in full light; over chalk lines the light is softer
      const light = b.rig.done ? 0.85 : 0.45;
      if (b.beam.alpha !== light) b.beam.setAlpha(Math.abs(light - b.beam.alpha) < 0.02 ? light : b.beam.alpha + (light - b.beam.alpha) * Math.min(1, dt * 3));
    }
    this.motes.update(dt);
    this.dust.update(dt);
    this.updateTrace();
    this.wakeDue();
  }

  private applyPan(): void {
    const L = this.layout;
    const x = Math.round((L.cx - this.pan * BAY) * 100) / 100;
    for (const c of [this.walls, this.stage, this.columns]) c.setPosition(x, this.sink);
    this.shade.setY(this.sink);
    this.bays.forEach((b, i) => b.box.setVisible(Math.abs(i - this.pan) < 1.05));
  }

  protected override onPlatformPause(reason: PauseReason): void {
    if (backgroundAware(reason)) session(this.oyun).background();
    else session(this.oyun).flush();
    this.drop();
    super.onPlatformPause(reason);
  }

  protected override onPlatformResume(reason: PauseReason): void {
    if (backgroundAware(reason)) session(this.oyun).foreground();
    super.onPlatformResume(reason);
  }

  // ---------------------------------------------------------------- the foot of the page

  private redraw(): void {
    this.stale = false;
    const b = this.sim.bones;
    this.countText.setText(this.t('hall.count', { a: SKELETONS.filter((s) => skeletonDone(b, s.id)).length, b: SKELETONS.length }));
    this.drawPlaque();
    this.drawShelf();
    this.drawThumbs();
  }

  private drawPlaque(): void {
    const s = this.def;
    const b = this.sim.bones;
    const L = this.layout;
    const w = L.right - L.left - 40;
    const done = skeletonDone(b, s.id);
    this.plaque.removeAll(true);
    const x0 = -w / 2 + 26;
    const count = label(this, w / 2 - 26, -34, this.t('hall.bones', { a: bonesPlaced(b, s.id).length, b: s.bones.length }), { size: 30, color: done ? PALETTE.luckInk : PALETTE.ink }).setOrigin(1, 0.5);
    const name = fitText(label(this, x0, -34, this.t(`giant.${s.id}`), { size: 42, color: PALETTE.ink, display: true }).setOrigin(0, 0.5), w - 80 - count.width);
    const g = this.add.graphics();
    // one notch per bone: placed, found, still in the ground
    const n = s.bones.length;
    const gap = 6;
    const nw = (w - 52 - gap * (n - 1)) / n;
    s.bones.forEach((bone, i) => {
      const x = x0 + i * (nw + gap);
      const on = bonesPlaced(b, s.id).includes(bone);
      const got = bonesFound(b, s.id).includes(bone);
      g.fillStyle(0x000000, 0.24).fillRect(x, -6, nw, 12);
      if (on || got) g.fillStyle(on ? (done ? PALETTE.mint : PALETTE.yellow) : PALETTE.coral, 1).fillRect(x + 1, -5, nw - 2, 9);
      if (on) g.fillStyle(0xffffff, 0.45).fillRect(x + 1, -5, nw - 2, 3);
    });
    const head = label(this, x0, 36, this.t(done ? 'hall.earned' : 'hall.ifDone'), { size: 24, color: done ? PALETTE.luckInk : PALETTE.inkSoft }).setOrigin(0, 0.5);
    const line = label(this, w / 2 - 26, 36, giantBonusText(this, this.sim, s), { size: 28, color: PALETTE.ink, align: 'right' }).setOrigin(1, 0.5);
    // one line if it can be, else two
    const room = w - 74 - head.width;
    if (line.width * 0.84 <= room) fitText(line, room);
    else {
      line.setWordWrapWidth(room).setLineSpacing(-6);
      if (line.height > 58) line.setScale(58 / line.height);
    }
    this.plaque.add([skinImage(this, 0, 0, w, PLAQUE_H, PALETTE.paper), g, name, count, head, line]);
  }

  private drawShelf(): void {
    const s = this.def;
    const L = this.layout;
    const b = this.sim.bones;
    const loose = bonesLoose(b, s.id);
    const done = skeletonDone(b, s.id);
    this.shelfKey = '';
    this.traceText = null;
    this.shelf.removeAll(true);
    this.items = [];
    this.held = null;
    this.bay.rig.aim(null);
    const y = L.bottom - FOOT.shelf;
    const w = L.right - L.left - 40;
    this.shelf.add(skinImage(this, L.cx, y, w, SHELF_H, 0x3a291d, 'face'));
    if (loose.length) {
      const shown = loose.slice(0, 4);
      const hint = label(this, L.cx, y - SHELF_H / 2 + 20, this.t(loose.length === 1 && b.giants[s.id]?.placed.length === s.bones.length - 1 ? 'hall.last' : 'hall.drag'), { size: 25, color: PALETTE.glint });
      this.shelf.add(hint);
      const cell = (w - 30) / Math.max(shown.length, 1);
      shown.forEach((bone, i) => {
        const x = L.cx - w / 2 + 15 + cell * (i + 0.5);
        const t = boneTexture(this, s.id, bone);
        const small = Math.min(1.3, (Math.min(cell, 210) - 26) / t.box.w, 82 / t.box.h) * t.unit;
        const iy = y + 4;
        const under = this.add.image(x + 2, iy + 7, t.key).setScale(small).setTint(0x000000).setTintMode(Phaser.TintModes.FILL).setAlpha(0.4);
        const img = this.add.image(x, iy, t.key).setScale(small);
        const name = fitText(label(this, x, y + SHELF_H / 2 - 20, this.t(`bone.${bone}`), { size: 25, color: 0xffffff }), cell - 14);
        const item: Held = { bone, img, small, unit: t.unit * this.scaleOf[s.id]!, home: { x, y: iy }, from: { x: 0, y: 0 }, moved: 0, flying: false };
        img.setData('under', under);
        const zone = this.add.zone(x, y, Math.max(cell - 6, 88), SHELF_H).setInteractive({ useHandCursor: true });
        zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (p: Phaser.Input.Pointer) => this.pick(item, p));
        this.shelf.add([under, name, zone]);
        this.items.push(item);
        if (!this.oyun.reducedMotion) this.tweens.add({ targets: [img, under], angle: { from: -2.5, to: 2.5 }, duration: 1500 + i * 130, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      });
      // the bones lie above everything of the shelf: they are what is picked up
      for (const it of this.items) this.shelf.add(it.img);
      if (loose.length > shown.length) this.shelf.add(label(this, L.cx + w / 2 - 14, y - SHELF_H / 2 + 20, this.t('hall.more', { n: loose.length - shown.length }), { size: 26, color: PALETTE.glint }).setOrigin(1, 0.5));
      return;
    }
    if (done) {
      this.shelf.add(label(this, L.cx, y, this.t('hall.poke'), { size: 30, color: PALETTE.mist, wrap: w - 60 }));
      return;
    }
    // nothing to place: where its bones are, and the true chance
    const open = s.layers.filter((l) => l <= this.sim.unlocked);
    const go = open.length > 0 && !s.layers.includes(this.sim.layer) && !this.sim.rushActive;
    const tw = go ? w - 250 : w - 48;
    const x = L.cx - w / 2 + 24;
    const where = label(this, x, y - 44, this.t('hall.where', { l: s.layers.map((l) => this.t(`layer.${at(LAYERS, l).id}`)).join(', ') }), { size: 27, color: 0xffffff }).setOrigin(0, 0.5);
    this.shelf.add(fitText(where, tw));
    this.traceText = label(this, x, y + 16, '', { size: 25, color: PALETTE.glint, wrap: tw, align: 'left' }).setOrigin(0, 0.5);
    this.traceText.setLineSpacing(-5);
    this.shelf.add(this.traceText);
    if (go) this.shelf.add(button(this, L.cx + w / 2 - 118, y, this.t('hall.go'), () => this.dig(at(open, open.length - 1)), { width: 204, height: 96, fontSize: 30, color: PALETTE.paper, textColor: PALETTE.ink }));
    this.updateTrace();
  }

  /** The state of the ground, to the second. */
  private updateTrace(): void {
    const t = this.traceText;
    if (!t?.active) return;
    const s = this.def;
    const n = formatOddsNumber(BONES.odds, lang(this));
    const open = s.layers.find((l) => l <= this.sim.unlocked);
    const st = this.sim.boneTrace(open ?? at(s.layers, 0));
    const text = open === undefined ? this.t('hall.locked', { l: this.t(`layer.${at(LAYERS, at(s.layers, 0)).id}`), n }) : st.state === 'trace' ? this.t('hall.trace', { n }) : this.t('hall.wait', { t: clock(st.wait), n });
    const full = `${text} ${this.t('hall.rule')}`;
    if (full === this.shelfKey) return;
    this.shelfKey = full;
    t.setScale(1).setText(full);
    if (t.height > 92) t.setScale(92 / t.height);
  }

  private drawThumbs(): void {
    const L = this.layout;
    const b = this.sim.bones;
    this.thumbs.removeAll(true);
    this.thumbSpots = [];
    const w = (L.right - L.left - 40) / SKELETONS.length;
    const y = L.bottom - FOOT.thumbs;
    SKELETONS.forEach((s, i) => {
      const x = L.left + 20 + w * (i + 0.5);
      const on = i === this.index;
      const img = this.add.image(x, y - 2, giantThumb(this, s.id, Math.round(w - 14), 74, bonesPlaced(b, s.id))).setScale(0.5).setAlpha(on ? 1 : 0.72);
      const zone = this.add.zone(x, y, w, 96).setInteractive({ useHandCursor: true });
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => this.select(i));
      this.thumbs.add([skinImage(this, x, y, w - 6, 90, on ? 0x6b4a30 : 0x2a1c13, 'face'), img]);
      if (on) this.thumbs.add(this.add.rectangle(x, y + 43, w - 22, 5, PALETTE.yellow));
      if (bonesLoose(b, s.id).length) this.thumbs.add(this.add.circle(x + w / 2 - 16, y - 34, 10, PALETTE.coral).setStrokeStyle(3, 0xffffff));
      this.thumbs.add(zone);
      this.thumbSpots.push({ x, y });
    });
  }

  private select(i: number): void {
    if (this.show || this.held || i < 0 || i >= SKELETONS.length) return;
    this.panTo = i;
    if (i === this.index) return;
    this.index = i;
    this.oyun.audio.play('tap');
    this.redraw();
  }

  /** Off to dig; with a layer, travel there first. */
  private dig(layer?: number): void {
    if (layer !== undefined && this.sim.travel(layer)) session(this.oyun).flush();
    this.goTo(SCENES.dig);
  }

  // ---------------------------------------------------------------- picking up, carrying, putting down

  private pick(item: Held, p: Phaser.Input.Pointer): void {
    if (this.show || this.held || item.flying) return;
    this.held = item;
    item.from = { x: p.x, y: p.y };
    item.moved = 0;
    this.tweens.killTweensOf(item.img);
    (item.img.getData('under') as Phaser.GameObjects.Image).setVisible(false);
    // it leaves the shelf for the top of the page
    this.shelf.remove(item.img);
    this.add.existing(item.img).setDepth(200);
    item.img.setAngle(0);
    this.tweens.add({ targets: item.img, scale: Math.max(item.small, item.unit) * 1.04, duration: 150, ease: 'Back.easeOut' });
    this.bay.rig.aim(item.bone);
    this.oyun.audio.playPreset(SFX.lift);
    this.oyun.platform.haptic('light');
  }

  /** Where the middle of `bone` belongs on the screen. */
  private place(bone: BoneId): { x: number; y: number } {
    const m = this.bay.rig.middle(bone);
    const k = this.scaleOf[this.def.id]!;
    return { x: this.layout.cx + this.bay.rig.root.x + m.x * k, y: this.floor + m.y * k };
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.show) {
      this.endShow();
      return;
    }
    if (this.held || p.y > this.floor + 60 || p.y < this.layout.top + 100) return;
    this.swipe = { x: p.x, pan: this.pan, t: this.time.now };
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const h = this.held;
    if (h && !h.flying) {
      h.moved = Math.max(h.moved, Math.hypot(p.x - h.from.x, p.y - h.from.y));
      if (h.moved < 10) return;
      const px = h.img.x;
      h.img.setPosition(p.x, p.y - LIFT);
      // it hangs from the finger: it lags behind a quick move
      if (!this.oyun.reducedMotion) h.img.setAngle(Phaser.Math.Clamp(h.img.angle * 0.8 + (h.img.x - px) * 0.35, -14, 14));
      const to = this.place(h.bone);
      const near = Math.hypot(h.img.x - to.x, h.img.y - to.y) < REACH;
      if (near !== (h.img.getData('near') === true)) {
        h.img.setData('near', near);
        if (near) this.oyun.platform.haptic('light');
      }
      return;
    }
    if (!this.swipe) return;
    const d = (this.swipe.x - p.x) / BAY;
    let to = this.swipe.pan + d;
    // past the ends it gives, but less and less
    if (to < 0) to *= 0.3;
    if (to > SKELETONS.length - 1) to = SKELETONS.length - 1 + (to - SKELETONS.length + 1) * 0.3;
    this.pan = to;
    this.applyPan();
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.held && !this.held.flying) {
      this.drop(p);
      return;
    }
    const s = this.swipe;
    if (!s) return;
    this.swipe = null;
    const d = s.x - p.x;
    if (Math.abs(d) < 12) {
      this.panTo = this.index;
      this.poke();
      return;
    }
    const fast = Math.abs(d) / Math.max(1, this.time.now - s.t) > 0.5;
    const to = Phaser.Math.Clamp(Math.abs(d) > BAY * 0.3 || fast ? this.index + Math.sign(d) : this.index, 0, SKELETONS.length - 1);
    this.panTo = to;
    if (to !== this.index) this.select(to);
  }

  /** Let go: near its place (or only tapped) it goes in, anywhere else it goes back to the shelf. */
  private drop(p?: Phaser.Input.Pointer): void {
    const h = this.held;
    if (!h || h.flying) return;
    const to = this.place(h.bone);
    const tapped = p !== undefined && h.moved < 12;
    if (p && (tapped || Math.hypot(h.img.x - to.x, h.img.y - to.y) < REACH)) {
      this.home(h, tapped ? 300 : 110);
      return;
    }
    h.flying = true;
    this.bay.rig.aim(null);
    this.oyun.audio.play('tap', { volume: 0.4 });
    this.tweens.add({ targets: h.img, x: h.home.x, y: h.home.y, angle: 0, scale: h.small, duration: 220, ease: 'Cubic.easeOut', onComplete: () => this.drawShelf() });
  }

  /** Into its place, with weight. */
  private home(h: Held, ms: number): void {
    h.flying = true;
    const to = this.place(h.bone);
    const id = this.def.id;
    const t = this.oyun.reducedMotion ? 1 : ms;
    if (ms > 200) this.tweens.add({ targets: h.img, scale: h.unit * 1.12, duration: t * 0.6, ease: 'Quad.easeOut' });
    this.tweens.add({
      targets: h.img, x: to.x, y: to.y - 16, angle: 0, duration: t, ease: 'Cubic.easeOut',
      onComplete: () =>
        this.tweens.add({ targets: h.img, y: to.y, scale: h.unit, duration: this.oyun.reducedMotion ? 1 : 70, ease: 'Quad.easeIn', onComplete: () => this.landed(id, h) }),
    });
  }

  private landed(id: SkeletonId, h: Held): void {
    const to = { x: h.img.x, y: h.img.y };
    const box = boneTexture(this, id, h.bone).box;
    const k = this.scaleOf[id]!;
    h.img.destroy();
    this.held = null;
    const r = this.sim.placeBone(id, h.bone);
    session(this.oyun).flush();
    const rig = this.bay.rig;
    rig.setPlaced(bonesPlaced(this.sim.bones, id));
    rig.bake(60);
    rig.aim(null);
    rig.jolt(h.bone);
    const n = bonesPlaced(this.sim.bones, id).length;
    this.oyun.audio.playPreset(SFX.snap, { pitch: -4 + n });
    this.oyun.platform.haptic('heavy');
    this.juice.shake(0.3);
    if (!this.oyun.reducedMotion) {
      const [w, hh] = [box.w * k, box.h * k];
      for (let i = 0; i < 12; i++) this.dust.emit(to.x + (Math.random() - 0.5) * w * 0.9, to.y + (Math.random() - 0.5) * hh * 0.9, 1, { tint: PALETTE.sand, speed: [30, 120], life: [0.5, 1], scale: [0.6, 1.5], endScale: 1.7, alpha: 0.42, gravity: 60, drag: 2 });
      for (let i = 0; i < 9; i++) this.dust.emit(to.x + (Math.random() - 0.5) * w * 0.7, to.y + (Math.random() - 0.5) * hh * 0.7, 1, { texture: 'chip', tint: i % 2 ? 0xe2c896 : 0x9b7447, speed: [60, 240], angle: -Math.PI / 2, spread: 2.4, gravity: 900, life: [0.7, 1.2], scale: [0.25, 0.6], spin: 12, floor: this.floor + 34, bounce: 0.3, fadeTail: 0.3 });
    }
    this.oyun.platform.track('bone_placed', { skeleton: id, n });
    this.redraw();
    if (r?.done) this.oyun.platform.track('skeleton_done', { skeleton: id });
  }

  // ---------------------------------------------------------------- coming alive

  /** Alive and at home: how a finished skeleton stands from then on. */
  private settle(rig: Skeleton): void {
    Object.assign(rig.drive, { life: 1, walk: 0, roar: 0, crouch: 0, shake: 0 });
    rig.wired = 0;
    rig.pace = 0;
    this.centre(rig);
  }

  private centre(rig: Skeleton): void {
    const g = rig.giant;
    rig.root.setPosition((-(g.box.l + g.box.r) / 2) * this.scaleOf[rig.id]!, 0);
  }

  /** The skeleton in view is whole and nobody has seen it wake: now. */
  private wakeDue(): void {
    if (this.show || this.held || this.swipe || this.pan !== this.panTo) return;
    const id = this.def.id;
    const rig = this.bay.rig;
    if (!skeletonDone(this.sim.bones, id) || this.sim.bones.giants[id]?.awake || !rig.ready) return;
    const L = this.layout;
    // seen from here on: closing the app now must not play it again, the bonus is active anyway
    this.sim.wake(id);
    session(this.oyun).flush();
    const title = outlined(this, L.cx, L.top + 118, this.t('hall.wake', { name: this.t(`giant.${id}`) }), 62, PALETTE.glint, 12).setDepth(120).setAlpha(0);
    title.setFontFamily(this.oyun.theme.displayFamily ?? this.oyun.theme.fontFamily);
    fitText(title, L.width - 60);
    const skip = label(this, L.cx, L.bottom - 70, this.t('hall.skip'), { size: 28, color: PALETTE.mist }).setDepth(120).setAlpha(0);
    this.show = { t: 0, rig, step: 0, title, skip };
    if (this.oyun.reducedMotion) {
      this.endShow();
      return;
    }
    this.poking = null;
    this.frame(true);
    this.tweens.add({ targets: this.ui, alpha: 0, duration: 260 });
    this.tweens.add({ targets: skip, alpha: 0.8, delay: 900, duration: 300 });
    this.tweens.add({ targets: this.dim, fillAlpha: 0.5, duration: 700 });
    // the other bays go dark: the giant will walk through them
    this.bays.forEach((b) => b.rig !== rig && b.box.setVisible(false));
    this.backButton.setEnabled(false);
    this.digButton.setEnabled(false);
  }

  private get ground(): number {
    return this.floor + this.sink;
  }

  /** Bring the hall down to the middle of the screen, or back up over the foot of the page. */
  private frame(down: boolean): void {
    const L = this.layout;
    this.tweens.add({ targets: this, sink: down ? Math.round((L.height - this.floor) * 0.42) : 0, duration: down ? 900 : 420, ease: 'Sine.easeInOut', onUpdate: () => this.applyPan() });
    this.tweens.add({ targets: this.heads, alpha: down ? 0 : 1, duration: 260 });
  }

  /** One frame of the coming alive: rattle, sink, stand up, shake, call, a walk through the hall. */
  private playShow(dt: number): void {
    const s = this.show!;
    const { rig } = s;
    const d = rig.drive;
    const t0 = s.t;
    s.t += dt;
    const t = s.t;
    const ease = (a: number, b: number): number => {
      const x = Phaser.Math.Clamp((t - a) / (b - a), 0, 1);
      return x * x * (3 - 2 * x);
    };
    const once = (at0: number, f: () => void): void => {
      if (t0 < at0 && t >= at0) f();
    };
    const sheds = rig.id === 'serpent';
    const swims = rig.giant.wires !== undefined;
    d.shake = Math.max(ease(0.2, 1.3) * (1 - ease(1.3, 1.6)) * 0.8, ease(2.7, 2.85) * (1 - ease(3.2, 3.4)));
    d.crouch = ease(1.3, 1.8) * (1 - ease(1.95, 2.7) * 1.08) + ease(2.7, 3) * 0;
    if (t > 2.7) d.crouch = Math.min(0, -0.08 + ease(2.7, 3.1) * 0.08);
    d.life = ease(1.7, 2.7);
    d.roar = ease(3.5, 3.85) * (1 - ease(4.7, 5.1));
    rig.wired = 1 - ease(1.85, 2.05);
    for (const a of [0.3, 0.62, 0.94, 1.2]) once(a, () => this.oyun.audio.playPreset(SFX.rattle, { pitch: Math.random() * 6 - 3, volume: 0.4 + a * 0.5 }));
    once(1.4, () => this.oyun.audio.playPreset(SFX.rumble, { volume: 0.7 }));
    once(1.9, () => {
      if (!swims) return;
      // the wires let go
      this.oyun.audio.playPreset(SFX.clang, { pitch: 14, volume: 0.6 });
      this.juice.shake(0.25);
    });
    // dust runs off it, most of it when it shakes itself
    const flow = t < 1.6 ? 30 : t < 2.7 ? 14 : t < 3.4 ? 130 : 5;
    this.beat += dt * flow;
    while (this.beat >= 1) {
      this.beat -= 1;
      const m = rig.anywhere();
      const k = rig.root.scaleX;
      this.dust.emit(this.layout.cx + rig.root.x + m.x * k, this.ground + m.y * k, 1, t > 2.7 && t < 3.4 && Math.random() < 0.35 ? { texture: 'chip', tint: 0xd0ab74, speed: [120, 420], gravity: 900, life: [0.6, 1.1], scale: [0.2, 0.5], spin: 12, floor: this.ground + 40, bounce: 0.3 } : { tint: PALETTE.sand, speed: [5, t > 2.7 && t < 3.4 ? 190 : 34], gravity: 130, life: [0.7, 1.4], scale: [0.4, 1.3], endScale: 1.8, alpha: 0.36, drag: 1.2 });
    }
    once(2.75, () => {
      this.oyun.audio.playPreset(SFX.rattle, { pitch: 5 });
      this.oyun.audio.playPreset(SFX.whoosh);
      this.oyun.platform.haptic('medium');
    });
    once(3.6, () => {
      this.call(rig, 1);
      s.title.setAlpha(1);
      this.juice.pop(s.title, 0.3, 420);
      this.oyun.platform.haptic('success');
      if (sheds) this.juice.burst(this.layout.cx + rig.root.x - 82 * rig.root.scaleX, this.ground - 298 * rig.root.scaleY, { count: 26, color: 0xffb23a, texture: 'spark', distance: 420, duration: 900 });
    });
    const visitor = this.bay.visitor;
    if (t > 3.6 && t < 4.7) visitor.setY(66 - Math.abs(Math.sin((t - 3.6) * 9)) * 16);
    // the walk: out of the hall on the left, back in from the right, home onto the plinth
    const L = this.layout;
    const from = 5.1;
    const span = L.width + 780;
    const home = (-(rig.giant.box.l + rig.giant.box.r) / 2) * this.scaleOf[rig.id]!;
    const secs = sheds ? 1.6 : swims ? 3 : 3.8;
    if (t > from) {
      const u = Phaser.Math.Clamp((t - from) / secs, 0, 1);
      d.walk = Math.min(1, ease(from, from + 0.35)) * (1 - ease(from + secs - 0.45, from + secs));
      if (!sheds) {
        // gather way, keep it, come to rest
        const ramp = 0.12;
        const go = u < ramp ? (u * u) / (2 * ramp) : u > 1 - ramp ? 1 - ramp - ((1 - u) * (1 - u)) / (2 * ramp) : u - ramp / 2;
        const way = (go / (1 - ramp)) * span;
        rig.root.x = home - way + (way > span / 2 ? span : 0);
        const v = (u < ramp ? u / ramp : u > 1 - ramp ? (1 - u) / ramp : 1) * (span / ((1 - ramp) * secs));
        rig.pace = v / rig.root.scaleX;
        if (swims) rig.root.y = -Math.sin(u * Math.PI * 2) * 60;
      }
      if (swims) {
        const beat = 0.42;
        if (Math.floor((t - from) / beat) !== Math.floor((t0 - from) / beat)) this.oyun.audio.playPreset(SFX.whoosh, { pitch: rig.id === 'flyer' ? 4 : -5, volume: 0.6 });
      }
    }
    if (t >= from + secs + 0.15) this.endShow();
  }

  /** It is over, or skipped: everything stands where it will stand from now on. */
  private endShow(): void {
    const s = this.show;
    if (!s) return;
    this.show = null;
    this.settle(s.rig);
    this.tweens.killTweensOf([this, this.ui, this.dim, s.skip, s.title, ...this.heads]);
    this.frame(false);
    s.skip.destroy();
    this.bay.visitor.setY(66);
    this.tweens.add({ targets: this.ui, alpha: 1, duration: 240 });
    this.tweens.add({ targets: this.dim, fillAlpha: 0, duration: 420 });
    this.tweens.add({ targets: s.title, alpha: 0, duration: 260, onComplete: () => s.title.destroy() });
    this.backButton.setEnabled(true);
    this.digButton.setEnabled(true);
    this.applyPan();
    this.redraw();
    this.juice.pop(this.plaque, 1.08, 320);
    this.oyun.audio.playPreset(SFX.fanfare);
    if (!this.oyun.reducedMotion) for (const k of [-1, 1]) this.dust.emit(this.plaque.x + k * 250, this.plaque.y, 12, { texture: 'spark', tint: PALETTE.gold, speed: [120, 360], life: [0.5, 0.9], scale: [0.5, 1], drag: 2 });
  }

  private call(rig: Skeleton, volume: number): void {
    this.oyun.audio.playPreset(SFX.roar, { pitch: VOICE[rig.id], volume });
    this.oyun.platform.haptic('heavy');
    this.juice.shake(0.5 * volume);
    // the call shows in the air: rings from the mouth
    if (this.oyun.reducedMotion) return;
    const b = rig.middle('skull');
    const k = rig.root.scaleX;
    for (let i = 0; i < 3; i++) {
      const ring = this.add.circle(this.layout.cx + rig.root.x + (b.x - 40) * k, this.ground + b.y * k, 60).setStrokeStyle(7 - i, 0xffe6b0, 0.55).setDepth(43).setScale(0.3);
      this.tweens.add({ targets: ring, scale: 5 + i * 1.6, alpha: 0, delay: i * 130, duration: 760, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    }
  }

  private footfall(rig: Skeleton, x: number): void {
    if (!this.show) return;
    this.oyun.audio.playPreset(SFX.footfall, { pitch: rig.id === 'longneck' ? -3 : 0 });
    this.oyun.platform.haptic('medium');
    this.juice.shake(0.34);
    this.dust.emit(this.layout.cx + rig.root.x + x * rig.root.scaleX, this.ground + 2, 9, { tint: PALETTE.sand, speed: [40, 170], angle: -Math.PI / 2, spread: 2.8, gravity: 160, life: [0.4, 0.8], scale: [0.5, 1.3], endScale: 1.6, alpha: 0.4, drag: 2 });
  }

  /** A tap on a giant: a live one answers, an unfinished one only rattles. */
  private poke(): void {
    const rig = this.bay.rig;
    if (this.show || this.poking || !rig.ready) return;
    if (rig.drive.life > 0) {
      this.poking = { rig, t: 0 };
      this.call(rig, 0.6);
      return;
    }
    if (bonesPlaced(this.sim.bones, rig.id).length === 0) return;
    rig.jolt(null, 0.8);
    this.oyun.audio.playPreset(SFX.rattle, { volume: 0.6 });
  }

  private playPoke(dt: number): void {
    const p = this.poking!;
    p.t += dt;
    p.rig.drive.roar = Math.sin(Math.min(1, p.t / 1.3) * Math.PI) ** 0.6;
    if (p.t >= 1.3) {
      p.rig.drive.roar = 0;
      this.poking = null;
    }
  }

  // ---------------------------------------------------------------- tests

  protected override testActions(): Record<string, (payload: unknown) => void> {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      ...super.testActions(),
      back: () => this.backButton.fire(),
      dig: () => this.digButton.fire(),
      pick: (p) => this.select(SKELETONS.findIndex((s) => s.id === p)),
      place: (p) => {
        const item = this.items.find((i) => i.bone === p) ?? this.items[0];
        if (!item || this.held) return;
        this.held = item;
        this.shelf.remove(item.img);
        this.add.existing(item.img).setDepth(200);
        this.home(item, 300);
      },
      skip: () => this.endShow(),
      poke: () => this.poke(),
    };
  }

  protected override testState() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const b = this.sim.bones;
    const id = this.def.id;
    const pos = (o: { x: number; y: number }) => ({ x: Math.round(o.x), y: Math.round(o.y) });
    return {
      id,
      ready: this.bay.rig.ready && this.pan === this.panTo,
      waking: this.show !== null,
      alive: this.bay.rig.drive.life === 1 && this.show === null,
      placed: [...bonesPlaced(b, id)],
      loose: bonesLoose(b, id),
      missing: bonesMissing(b, id),
      total: SKELETON_BY_ID.get(id)!.bones.length,
      luck: this.sim.baseLuck,
      texts: textBoxes(this.children.list),
      ui: {
        shelf: this.items.map((i) => ({ bone: i.bone, ...pos(i.home), to: pos(this.place(i.bone)) })),
        lift: LIFT,
        thumbs: this.thumbSpots.map(pos),
        back: pos(this.backButton),
        dig: pos(this.digButton),
      },
    };
  }
}
