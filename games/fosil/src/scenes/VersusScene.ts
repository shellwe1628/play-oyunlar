import { type Button, button, iconButton, type IconButton, label, OyunScene, shade, skinImage, STORE_BUILD, toast } from '@oyun/core';
import type { PauseReason } from '@oyun/core/pure';
import { NET } from '@oyun/core/net';
import { playerName } from '@oyun/core/names';
import type { TablePage } from '@oyun/core/table';
import Phaser from 'phaser';
import { CARVED_PAD, carvedText, BAKED } from '../art/skin';
import { helperTier } from '../fx/model';
import { calmShake } from '../fx/Motion';
import { Particles } from '../fx/Particles';
import { LOOKS, Racer } from '../fx/Racer';
import { Scenery } from '../fx/Scenery';
import { backgroundAware, session } from '../session';
import { SFX } from '../sfx';
import { at, FOSSILS, LAYERS } from '../sim/data';
import { BOTS } from '../sim/duelBot';
import { fossilKey, PALETTE } from '../textures';
import { versus, type Versus } from '../versus';
import { StratumBlock } from './Block';
import { textBoxes } from './boxes';
import { SCENES } from './keys';
import { chiselled, fitText, FrameBand, lang, outlined, PAGE_HEADER, whole } from './ui';

/** Height a page needs under the ground's edge; the diggers get the rest. */
const NEED: Record<TablePage, number> = { home: 490, cpu: 568, hunt: 546, friend: 362, room: 578, code: 706, race: 362 };
const NOTE = 82;
/** Room under the header for the two name tags, and the least room for the diggers below them. */
const TAGS = 132;
const DIGGERS = 270;
/** s after which somebody who still waits is offered the computer */
const SLOW = 12;
const BLOCK = { w: 190, h: 168 };

interface Pt {
  x: number;
  y: number;
}

/**
 * The page before a live race (core `Table`): two diggers at one block, mine and whoever is coming,
 * and under them the ways in: a rival from the server, a friend's room, the computer. A build
 * without a match server has the computer's page only. Test actions: press {name}, key {letter}.
 */
export class VersusScene extends OyunScene {
  private vs!: Versus;
  private layer = 0;
  private body!: Phaser.GameObjects.Container;
  /** Follows small changes of the page on show (a letter, the seconds); a new page is built anew. */
  private sync: () => void = () => undefined;
  private shown = '';
  private seen = -1;
  private ground = 0;
  private slab!: FrameBand;
  private site!: Phaser.GameObjects.Container;
  private diggers!: [Racer, Racer];
  private block!: StratumBlock;
  private scenery!: Scenery;
  private chips!: Particles;
  private name!: Phaser.GameObjects.Text;
  private roll!: Button;
  private rival: Phaser.GameObjects.Container | null = null;
  private rivalKey = '';
  private beat = 0;
  private hits = 0;
  private clock = 0;
  private known = false;
  private buttons: Record<string, Button | IconButton> = {};
  /** Where the buttons sit once the page has settled. */
  private places: Record<string, Pt> = {};
  private lastShare = '';

  constructor() {
    super(SCENES.versus);
  }

  /** `stay`: the race sent us here and has already chosen the page. */
  create(data?: { stay?: boolean }): void {
    this.vs = versus(this.oyun);
    if (!data?.stay) this.vs.home();
    const table = this.vs.table;
    // the rival sees me as my assistant looks in my own dig
    table.card = { ...table.card, look: Math.max(0, helperTier(session(this.oyun).sim.level('assistant')) - 1) };
    this.shown = '';
    this.seen = -1;
    this.rival = null;
    this.rivalKey = '';
    this.buttons = {};
    this.places = {};
    this.beat = 0;
    this.hits = 0;
    this.clock = 0;
    this.lastShare = '';
    calmShake(this);
    const L = this.layout;
    this.layer = this.oyun.rng.int(0, LAYERS.length - 1);
    // (the backdrop is baked once per layer: the same place as in the dig itself)
    this.scenery = new Scenery(this, { top: L.top + PAGE_HEADER, bottom: L.bottom - 280, left: L.left, right: L.right });
    this.scenery.setLayer(this.layer);
    this.ground = this.groundFor(table.page);
    this.slab = new FrameBand(this, this.ground, L.height, 'top', this.layer, true).setDepth(5);
    this.buildSite();
    this.chips = new Particles(this, 60, 20);
    new FrameBand(this, 0, L.top + PAGE_HEADER, 'bottom', this.layer).setDepth(100);
    chiselled(fitText(label(this, L.left + 32, L.top + 58, this.t('versus.title'), { size: 50, color: 0xffffff, display: true }).setOrigin(0, 0.5).setDepth(101), L.width - 170));
    this.buttons.close = iconButton(this, L.right - 64, L.top + 56, 'close', () => this.close(), 88).setDepth(102);
    this.places.close = { x: L.right - 64, y: L.top + 56 };
    this.buildMyTag();
    this.body = this.add.container(0, 0).setDepth(40);
    this.draw();
  }

  // ---------------------------------------------------------------- the two diggers

  private groundFor(page: TablePage): number {
    const L = this.layout;
    const top = L.top + PAGE_HEADER + TAGS;
    const need = NEED[page] + (this.vs.table.note && page !== 'code' ? NOTE : 0);
    return Math.round(Math.max(top + DIGGERS, Math.min(top + DIGGERS * 1.85, L.bottom - 24 - need)));
  }

  private buildSite(): void {
    const L = this.layout;
    const calm = this.oyun.reducedMotion;
    this.block = new StratumBlock(this, 0, -BLOCK.h / 2 + 4, BLOCK.w, BLOCK.h).setLayer(this.layer);
    this.block.reducedMotion = calm;
    this.diggers = [new Racer(this, -194, 6, 0, 2, calm), new Racer(this, 194, 6, 1, 2, calm)];
    const cut = carvedText(this, 'VS', 62, '"Alfa Slab One"');
    const vs = this.add.image(-cut.w / 2 - CARVED_PAD, -BLOCK.h - 96 - CARVED_PAD, cut.key).setOrigin(0).setScale(BAKED);
    this.site = this.add.container(L.cx, this.ground, [vs, ...this.diggers.map((d) => d.root), this.block]).setDepth(10);
    this.site.setScale(this.siteScale(this.ground));
    if (!calm) this.tweens.add({ targets: vs, y: vs.y - 7, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private siteScale(ground: number): number {
    return Phaser.Math.Clamp((ground - this.layout.top - PAGE_HEADER - TAGS) / DIGGERS, 1, 1.3);
  }

  private setGround(y: number): void {
    if (y === this.ground) return;
    this.ground = y;
    const scale = this.siteScale(y);
    this.tweens.killTweensOf([this.slab, this.site]);
    if (this.oyun.reducedMotion) {
      this.slab.setY(y);
      this.site.setY(y).setScale(scale);
      return;
    }
    this.tweens.add({ targets: this.slab, y, duration: 240, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: this.site, y, scale, duration: 240, ease: 'Cubic.easeOut' });
  }

  /** Both strike the block in turn; the fourth strike opens it. */
  private dig(who: 0 | 1): void {
    this.diggers[who].strike(() => {
      const f = who === 0 ? -1 : 1;
      const k = this.site.scaleX;
      const x = this.site.x + f * BLOCK.w * 0.47 * k;
      const y = this.site.y - 46 * k;
      const tint = shade(at(at(LAYERS, this.layer).bands, 2), 0.4);
      this.hits += 1;
      if (this.hits < 5) {
        this.block.hit(f * BLOCK.w * 0.4, 30);
        this.block.impact(f * BLOCK.w * 0.4, 1);
        this.block.setDamage(this.hits / 5);
        this.chips.emit(x, y, 5, { texture: 'chip', tint, speed: [120, 320], angle: -Math.PI / 2 + f * 0.7, spread: 1.4, gravity: 1300, life: [0.35, 0.6], scale: [0.5, 1], endScale: 0.5, spin: 12 });
        return;
      }
      this.hits = 0;
      const cy = this.site.y - (BLOCK.h / 2) * k;
      for (let i = 0; i < 4; i++) this.chips.emit(this.site.x + (i - 1.5) * 44, cy, 2, { texture: `chunk-${i}`, tint, speed: [140, 340], angle: -Math.PI / 2 + (i - 1.5) * 0.4, spread: 1.4, gravity: 1700, floor: this.site.y - 2, bounce: 0.3, life: [0.6, 0.9], scale: [0.6, 1], endScale: 0.7, fadeTail: 0.35, spin: 8 });
      this.block.renew('normal');
      const pool = FOSSILS.filter((o) => o.layer === this.layer);
      this.toss(at(pool, Math.floor(Math.random() * pool.length)).id, f, cy);
      if (this.oyun.reducedMotion) return;
      this.tweens.killTweensOf(this.block);
      this.block.setAlpha(0.2).setScale(0.9);
      this.tweens.add({ targets: this.block, alpha: 1, scale: 1, duration: 160, ease: 'Back.easeOut' });
    });
  }

  /** What was in the block flies to whoever opened it. */
  private toss(id: string, f: -1 | 1, y: number): void {
    const k = this.site.scaleX;
    const c = this.add.container(this.site.x, y, [this.add.image(0, 0, 'glow').setTint(PALETTE.gold).setScale(1.1).setAlpha(0.6), this.add.image(0, 0, fossilKey(id)).setScale(0.55)]).setDepth(21).setScale(0.3);
    this.tweens.add({ targets: c, scale: k, duration: 200, ease: 'Back.easeOut' });
    this.tweens.add({ targets: c, x: this.site.x + f * 194 * k, duration: 520, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: c, y: y - 110 * k, duration: 260, yoyo: true, ease: 'Sine.easeOut' });
    this.tweens.add({ targets: c, alpha: 0, scale: 0.3, delay: 520, duration: 150, onComplete: () => c.destroy() });
  }

  // ---------------------------------------------------------------- the name tags

  private get tagY(): number {
    return this.layout.top + PAGE_HEADER + 74;
  }

  private buildMyTag(): void {
    const L = this.layout;
    const w = 336;
    const x = L.left + 18 + w / 2;
    const c = this.add.container(x, this.tagY, [skinImage(this, 0, 0, w, 100, PALETTE.paper)]).setDepth(30);
    const room = w - 134;
    const left = -w / 2 + 22;
    const caption = fitText(label(this, left, -24, this.t('versus.name'), { size: 21, color: PALETTE.inkSoft }).setOrigin(0, 0.5), room);
    this.name = label(this, left, 12, '', { size: 34, color: PALETTE.ink }).setOrigin(0, 0.5).setData('room', room);
    this.roll = button(this, w / 2 - 52, -2, '', () => this.rollName(), { width: 80, height: 80, variant: 'secondary' });
    const die = this.add.graphics();
    die.fillStyle(PALETTE.paper, 1).fillRoundedRect(-20, -20, 40, 40, 8);
    die.fillStyle(PALETTE.ink, 1);
    for (const [dx, dy] of [[-10, -10], [10, -10], [0, 0], [-10, 10], [10, 10]] as const) die.fillCircle(dx, dy, 4);
    die.y = -4;
    this.roll.put([die]).setData('die', die);
    c.add([caption, this.name, this.roll]);
    this.buttons.roll = this.roll;
    this.places.roll = { x: x + w / 2 - 52, y: this.tagY - 2 };
    this.enter(c, -1);
    this.showName();
  }

  private showName(): void {
    fitText(this.name.setText(playerName(this.vs.table.card, lang(this) === 'tr')), this.name.getData('room') as number);
  }

  private rollName(): void {
    this.vs.table.roll();
    this.showName();
    this.oyun.audio.playPreset(SFX.flip, { pitch: 3 });
    if (this.oyun.reducedMotion) return;
    const die = this.roll.getData('die') as Phaser.GameObjects.Graphics;
    this.tweens.killTweensOf(die);
    die.setAngle(0);
    this.tweens.add({ targets: die, angle: 360, duration: 340, ease: 'Cubic.easeOut' });
    this.name.setAlpha(0);
    this.tweens.add({ targets: this.name, alpha: 1, duration: 160 });
  }

  /** The other side: the computer's level, or a question mark until somebody comes. */
  private setRival(): void {
    const t = this.vs.table;
    const cpu = t.page === 'cpu';
    this.known = cpu;
    const key = cpu ? `cpu${this.vs.level}` : '?';
    if (key === this.rivalKey) return;
    const first = this.rivalKey === '';
    this.rivalKey = key;
    this.diggers[1].setLook(cpu ? this.vs.level : 0, !cpu);
    this.rival?.destroy();
    const L = this.layout;
    const w = 312;
    const c = this.add.container(L.right - 18 - w / 2, this.tagY, [skinImage(this, 0, 0, w, 100, cpu ? PALETTE.paper : PALETTE.deep)]).setDepth(30);
    c.add([
      fitText(label(this, 0, -24, this.t(cpu ? 'versus.cpu' : 'race.foe'), { size: 21, color: cpu ? PALETTE.inkSoft : PALETTE.mist }), w - 40),
      cpu ? fitText(label(this, 0, 12, this.t(`versus.level.${this.vs.level}`), { size: 36, color: PALETTE.ink }), w - 40) : label(this, 0, 14, '?', { size: 40, color: PALETTE.glint, display: true }),
    ]);
    this.rival = c;
    if (first) this.enter(c, 1);
    else if (!this.oyun.reducedMotion) this.juice.pop(c, 1.08, 200);
  }

  private enter(c: Phaser.GameObjects.Container, side: -1 | 1): void {
    if (this.oyun.reducedMotion) return;
    const x = c.x;
    c.setX(x + side * 380);
    this.tweens.add({ targets: c, x, duration: 260, delay: 160, ease: 'Back.easeOut', easeParams: [1.1] });
  }

  // ---------------------------------------------------------------- the pages

  /** Shows what the table says: a new page is laid down piece by piece, a small change is followed. */
  private draw(): void {
    const t = this.vs.table;
    this.seen = this.vs.changes;
    const key = `${t.page}|${t.page === 'code' ? '' : t.note}`;
    if (key !== this.shown && t.page !== 'race') {
      this.shown = key;
      this.body.removeAll(true);
      for (const k of Object.keys(this.buttons)) if (k !== 'close' && k !== 'roll') delete this.buttons[k];
      for (const k of Object.keys(this.places)) if (k !== 'close' && k !== 'roll') delete this.places[k];
      this.sync = () => undefined;
      this.setGround(this.groundFor(t.page));
      this.setRival();
      // the name goes out with the search or the room: it is not changed under way
      const free = t.page !== 'hunt' && t.page !== 'room' && t.page !== 'code';
      this.roll.setEnabled(free);
      let y = this.ground + 26 + Math.max(0, (this.layout.bottom - 24 - this.ground - NEED[t.page] - (t.note && t.page !== 'code' ? NOTE : 0)) / 2);
      if (t.note && t.page !== 'code') {
        this.body.add(this.noteStrip(y + 30, this.t(t.note)));
        y += NOTE;
      }
      const pages: Record<Exclude<TablePage, 'race'>, (y: number) => void> = {
        home: (y) => this.home(y),
        cpu: (y) => this.cpu(y),
        hunt: (y) => this.hunt(y),
        friend: (y) => this.friend(y),
        room: (y) => this.room(y),
        code: (y) => this.codePad(y),
      };
      pages[t.page](y);
      this.settle();
    }
    this.sync();
  }

  /** The pieces of a page come up out of the ground one after another. */
  private settle(): void {
    if (this.oyun.reducedMotion) return;
    const rows = [...new Set((this.body.list as Phaser.GameObjects.Container[]).map((o) => Math.round(o.y / 40)))].sort((a, b) => a - b);
    for (const o of this.body.list as Phaser.GameObjects.Container[]) {
      const { y, alpha } = o;
      const delay = rows.indexOf(Math.round(y / 40)) * 32;
      o.setY(y + 46).setAlpha(0);
      this.tweens.add({ targets: o, y, delay, duration: 230, ease: 'Back.easeOut', easeParams: [1.2] });
      this.tweens.add({ targets: o, alpha, delay, duration: 110 });
    }
  }

  private put(name: string, b: Button): Button {
    this.buttons[name] = b;
    this.places[name] = { x: b.x, y: b.y };
    this.body.add(b);
    return b;
  }

  private noteStrip(y: number, text: string): Phaser.GameObjects.Container {
    const w = 660;
    return this.add.container(this.layout.cx, y, [skinImage(this, 0, 0, w, 64, PALETTE.coral, 'face'), fitText(label(this, 0, 0, text, { size: 28, color: 0xffffff }), w - 50)]);
  }

  /** A wide or a square button with art, a title and a line under it. */
  private way(name: string, x: number, y: number, w: number, h: number, o: { title: string; sub: string; art: Phaser.GameObjects.GameObject[]; main?: boolean; tall?: boolean }, onTap: () => void): void {
    const b = button(this, x, y, '', onTap, { width: w, height: h, ...(o.main ? {} : { color: PALETTE.paper }) });
    const soft = o.main ? PALETTE.ink : PALETTE.inkSoft;
    if (o.tall) {
      b.put([
        ...o.art.map((a) => (a as Phaser.GameObjects.Image).setY(-42)),
        fitText(label(this, 0, 26, o.title, { size: 32, color: PALETTE.ink, display: true }), w - 36),
        fitText(label(this, 0, 61, o.sub, { size: 23, color: soft }), w - 36),
      ]);
    } else {
      const left = -w / 2 + 158;
      const room = w - 158 - (o.main ? 96 : 30);
      b.put([
        ...o.art.map((a) => (a as Phaser.GameObjects.Image).setPosition(-w / 2 + 84 + ((a as Phaser.GameObjects.Image).getData('dx') as number | undefined ?? 0), -4)),
        fitText(label(this, left, -24, o.title, { size: o.main ? 46 : 38, color: PALETTE.ink, display: true }).setOrigin(0, 0.5), room),
        fitText(label(this, left, 26, o.sub, { size: 25, color: soft }).setOrigin(0, 0.5), room),
      ]);
    }
    this.put(name, b);
  }

  private head(tier: number, dx: number, flip = false): Phaser.GameObjects.Image {
    return this.add.image(dx, 0, `racer-head-${tier}`).setScale(0.62).setFlipX(flip).setData('dx', dx);
  }

  private home(y: number): void {
    const { cx } = this.layout;
    const table = this.vs.table;
    const w = 672;
    this.way('find', cx, y + 74, w, 148, { title: this.t('versus.find'), sub: this.t('race.find.sub'), art: [this.add.image(0, 0, 'pick-0').setScale(-0.72, 0.72), this.add.image(0, 0, 'pick-0').setScale(0.72)], main: true }, () => table.hunt());
    const half = (w - 20) / 2;
    const y2 = y + 148 + 20 + 90;
    this.way('friend', cx - half / 2 - 10, y2, half, 180, { title: this.t('versus.friend'), sub: this.t('race.friend.sub'), art: [this.head(1, -30), this.head(2, 30, true)], tall: true }, () => table.go('friend'));
    this.way('cpu', cx + half / 2 + 10, y2, half, 180, { title: this.t('versus.cpu'), sub: this.t('race.cpu.sub'), art: [this.head(4, 0, true)], tall: true }, () => table.go('cpu'));
    const y3 = y2 + 90 + 20 + 52;
    this.record(cx - half / 2 - 10, y3, half, 'net');
    this.record(cx + half / 2 + 10, y3, half, 'cpu');
  }

  /** Races so far: never anybody else's, and worth nothing but the pleasure. */
  private record(x: number, y: number, w: number, kind: 'net' | 'cpu'): void {
    const { played, won } = session(this.oyun).sim.versus[kind];
    const n = (k: number): string => whole(this, k);
    this.body.add(
      this.add.container(x, y, [
        skinImage(this, 0, 0, w, 100, 0x2a1c13, 'face'),
        fitText(label(this, 0, -20, this.t(kind === 'net' ? 'race.people' : 'race.computer'), { size: 24, color: PALETTE.mist }), w - 36),
        fitText(label(this, 0, 18, played ? this.t('race.record', { n: n(played), w: n(won) }) : this.t('race.none'), { size: 29, color: played ? PALETTE.glint : 0xffffff }), w - 36),
      ]),
    );
  }

  private cpu(y: number): void {
    const { cx } = this.layout;
    const w = 326;
    const h = 126;
    const spot = (i: number): Pt => ({ x: cx + (i % 2 ? 1 : -1) * (w / 2 + 10), y: y + h / 2 + Math.floor(i / 2) * (h + 20) });
    const frame = this.add.container(spot(this.vs.level).x, spot(this.vs.level).y, [skinImage(this, 0, -1, w + 18, h + 14, PALETTE.yellow, 'face')]);
    this.body.add(frame);
    BOTS.forEach((bot, i) => {
      const { x, y: by } = spot(i);
      const b = button(this, x, by, '', () => this.pick(i, frame, spot(i)), { width: w, height: h, color: PALETTE.paper });
      const left = -w / 2 + 112;
      b.put([
        this.add.image(-w / 2 + 58, -6, `racer-head-${i + 1}`).setScale(0.62).setFlipX(true),
        fitText(label(this, left, -24, this.t(`versus.level.${i}`), { size: 34, color: PALETTE.ink, display: true }).setOrigin(0, 0.5), w - 130),
        fitText(label(this, left, 18, this.t('race.par', { n: whole(this, bot.par) }), { size: 23, color: PALETTE.inkSoft }).setOrigin(0, 0.5), w - 130),
      ]);
      this.put(`level${i}`, b);
    });
    const y2 = y + h * 2 + 20 + 26 + 62;
    this.put('start', button(this, cx, y2, this.t('versus.start'), () => this.vs.table.cpu(this.vs.level), { width: 672, height: 124, fontSize: 52 }));
    this.record(cx, y2 + 62 + 16 + 50, 672, 'cpu');
  }

  private pick(level: number, frame: Phaser.GameObjects.Container, to: Pt): void {
    this.vs.level = level;
    this.setRival();
    this.diggers[1].strike();
    this.tweens.killTweensOf(frame);
    if (this.oyun.reducedMotion) frame.setPosition(to.x, to.y);
    else this.tweens.add({ targets: frame, x: to.x, y: to.y, duration: 170, ease: 'Cubic.easeOut' });
  }

  private hunt(y: number): void {
    const { cx } = this.layout;
    const table = this.vs.table;
    const h = 262;
    const secs = label(this, 0, 20, '', { size: 74, color: PALETTE.ink, display: true });
    const title = fitText(label(this, 0, -h / 2 + 46, this.t('versus.hunt'), { size: 38, color: PALETTE.ink, display: true }), 600);
    const hint = label(this, 0, h / 2 - 54, this.t('versus.huntSlow'), { size: 26, color: PALETTE.inkSoft, wrap: 600 }).setAlpha(0);
    this.body.add(this.add.container(cx, y + h / 2, [skinImage(this, 0, 0, 672, h, PALETTE.paper), title, secs, hint]));
    this.put('cancel', button(this, cx, y + h + 22 + 52, this.t('versus.cancel'), () => this.close(), { width: 420, height: 100, fontSize: 38, variant: 'secondary' }));
    const cpu = this.put('cpu', button(this, cx, y + h + 22 + 100 + 20 + 58, this.t('versus.cpu'), () => table.go('cpu'), { width: 672, height: 112, fontSize: 42 })).setVisible(false);
    let last = -1;
    this.sync = () => {
      const s = table.waited;
      if (s === last) return;
      last = s;
      secs.setText(this.t('race.waited', { n: s }));
      if (s < SLOW || cpu.visible) return;
      cpu.setVisible(true);
      this.tweens.add({ targets: secs, y: -14, duration: 200, ease: 'Cubic.easeOut' });
      this.tweens.add({ targets: hint, alpha: 1, duration: 200 });
      if (!this.oyun.reducedMotion) this.juice.pop(cpu, 0.8, 260);
    };
  }

  private friend(y: number): void {
    const { cx } = this.layout;
    const table = this.vs.table;
    const door = this.add.graphics();
    // a tent for the room, a slab with letters for the code
    door.fillStyle(PALETTE.ink, 1).fillTriangle(-46, 34, 46, 34, 0, -40).fillStyle(PALETTE.yellow, 1).fillTriangle(-34, 28, 34, 28, 0, -26).fillStyle(PALETTE.ink, 1).fillTriangle(-12, 34, 12, 34, 0, -2).fillRect(-3, -50, 6, 14);
    const slab = this.add.graphics();
    slab.fillStyle(PALETTE.ink, 1).fillRoundedRect(-48, -28, 96, 56, 8);
    for (let i = 0; i < 3; i++) slab.fillStyle(PALETTE.glint, 1).fillRect(-38 + i * 27, -14, 21, 28);
    this.way('create', cx, y + 80, 672, 158, { title: this.t('versus.create'), sub: this.t('race.host.sub'), art: [door] }, () => void table.host());
    this.way('join', cx, y + 80 + 158 + 22, 672, 158, { title: this.t('versus.join'), sub: this.t('race.join.sub'), art: [slab] }, () => table.go('code'));
  }

  /** Six places for letters, cut into what they stand on. */
  private slots(y: number, wide: boolean): { c: Phaser.GameObjects.Container; show(text: string): void } {
    const step = wide ? 106 : 100;
    const w = step - 12;
    const c = this.add.container(this.layout.cx, y);
    const faces: Phaser.GameObjects.Container[] = [];
    for (let i = 0; i < NET.codeLength; i++) {
      const x = (i - (NET.codeLength - 1) / 2) * step;
      const letter = label(this, 0, 0, '', { size: 60, color: PALETTE.ink, display: true });
      const face = this.add.container(x, 0, [skinImage(this, 0, -3, w, 106, PALETTE.paperDark), letter]).setVisible(false).setData('letter', letter);
      c.add([skinImage(this, x, 0, w, 106, 0x2a1c13, 'track'), face]);
      faces.push(face);
    }
    const show = (text: string): void => {
      let fresh = 0;
      faces.forEach((f, i) => {
        const letter = f.getData('letter') as Phaser.GameObjects.Text;
        const ch = text[i] ?? '';
        if (letter.text === ch) return;
        letter.setText(ch);
        f.setVisible(ch !== '');
        if (!ch || this.oyun.reducedMotion) return;
        f.setAlpha(0).setY(-46);
        const delay = 60 * fresh++;
        this.tweens.add({ targets: f, y: 0, duration: 190, delay, ease: 'Bounce.easeOut' });
        this.tweens.add({ targets: f, alpha: 1, duration: 60, delay });
      });
    };
    return { c, show };
  }

  private room(y: number): void {
    const { cx } = this.layout;
    const table = this.vs.table;
    const h = 290;
    const mid = y + h / 2;
    const title = label(this, 0, -h / 2 + 44, '', { size: 34, color: PALETTE.ink, display: true });
    const hint = label(this, 0, h / 2 - 46, this.t('versus.codeHint'), { size: 27, color: PALETTE.inkSoft, wrap: 610 });
    this.body.add(this.add.container(cx, mid, [skinImage(this, 0, 0, 672, h, PALETTE.paper), title, hint]));
    const s = this.slots(mid - 6, true);
    this.body.add(s.c);
    const share = this.put('share', button(this, cx, y + h + 20 + 62, this.t('versus.share'), () => void this.share(), { width: 672, height: 120, fontSize: 44 }));
    this.put('cancel', button(this, cx, y + h + 20 + 124 + 16 + 50, this.t('versus.cancel'), () => this.close(), { width: 420, height: 100, fontSize: 38, variant: 'secondary' }));
    this.sync = () => {
      const open = table.code !== '';
      fitText(title.setText(this.t(open ? 'versus.code' : 'versus.opening')), 600);
      hint.setVisible(open);
      s.show(table.code);
      share.setEnabled(open);
    };
  }

  private codePad(y: number): void {
    const { cx } = this.layout;
    const table = this.vs.table;
    const ask = this.add.container(cx, y + 24);
    this.body.add(ask);
    const s = this.slots(y + 116, true);
    this.body.add(s.c);
    const cols = 7;
    const pitch = { x: 98, y: 95 };
    const top = y + 116 + 53 + 24 + 44;
    const keys: Button[] = [...NET.alphabet].map((ch, i) => {
      const x = cx + ((i % cols) - (cols - 1) / 2) * pitch.x;
      return this.put(`key${ch}`, button(this, x, top + Math.floor(i / cols) * pitch.y, ch, () => table.type(ch), { width: 90, height: 88, fontSize: 40, color: PALETTE.paper, textColor: PALETTE.ink }));
    });
    // (31 letters: the last row has room for a wide key that takes one back)
    const wide = pitch.x * 4 - 8;
    const back = this.put('back', button(this, cx + pitch.x * 1.5, top + 4 * pitch.y, '', () => table.type('<'), { width: wide, height: 88, variant: 'secondary' }));
    const arrow = this.add.graphics();
    arrow.fillStyle(0xffffff, 1).fillTriangle(-40, -5, -12, -27, -12, 17).fillRect(-14, -12, 52, 14);
    back.put([arrow]);
    keys.push(back);
    let said = '';
    this.sync = () => {
      const busy = table.race !== null;
      s.show(table.typed);
      for (const k of keys) k.setEnabled(!busy);
      const text = busy ? 'versus.entering' : table.note || 'versus.codeAsk';
      if (text === said) return;
      said = text;
      ask.removeAll(true);
      if (table.note) {
        ask.add(this.noteStrip(0, this.t(text)).setX(0));
        if (!this.oyun.reducedMotion) this.juice.pop(ask, 1.08, 220);
      } else ask.add(fitText(outlined(this, 0, 0, this.t(text), 32, 0xffffff, 6), 660));
    };
  }

  private async share(): Promise<void> {
    const table = this.vs.table;
    const r = await table.share(this.t('race.shareText', { code: table.code }));
    this.lastShare = r;
    if (!this.sys.isActive()) return;
    const position = Math.round(this.ground - 60);
    if (r === 'copied') toast(this, this.t('versus.copied'), { position, duration: 2000 });
    else if (r === 'unavailable') toast(this, this.t('duel.noShare'), { position, duration: 2400 });
  }

  /** One page back; from the first one to the menu. */
  private close(): void {
    const t = this.vs.table;
    if (t.page === 'home' || !t.online) {
      this.vs.end();
      this.goTo(SCENES.menu);
    } else t.go(t.page === 'room' || t.page === 'code' ? 'friend' : 'home');
  }

  // ---------------------------------------------------------------- life

  override update(_t: number, delta: number): void {
    const dt = Math.min(delta, 250) / 1000;
    this.clock += dt;
    const ses = session(this.oyun);
    const r = ses.sim.tick(dt);
    for (const f of r.finds) ses.queueFind(f);
    ses.queueEvents(r.events);
    ses.autosave();
    const table = this.vs.table;
    if (this.vs.pending) this.goTo(SCENES.race);
    if (this.vs.changes !== this.seen) this.draw();
    if (table.page === 'hunt') {
      this.sync();
      // whoever may come: another shape every moment
      if (!this.oyun.reducedMotion) this.diggers[1].setLook(Math.floor(this.clock / 0.7) % LOOKS, true);
    }
    this.scenery.update(dt);
    this.chips.update(dt);
    this.block.animate(dt);
    for (const d of this.diggers) d.update(dt);
    this.beat += dt;
    const gap = this.known ? 0.52 : 0.8;
    if (this.beat > gap) {
      this.beat = 0;
      this.dig(this.known && this.hits % 2 === 1 ? 1 : 0);
    }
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
      press: (p) => this.buttons[String(p)]?.fire(),
      note: (p) => {
        this.vs.table.note = String(p);
        this.vs.changes += 1;
      },
    };
  }

  protected override testState() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const t = this.vs.table;
    return {
      page: t.page,
      online: t.online,
      note: t.note,
      code: t.code,
      typed: t.typed,
      level: this.vs.level,
      name: this.name.text,
      lastShare: this.lastShare,
      ui: Object.fromEntries(Object.entries(this.places).map(([k, p]) => [k, { x: Math.round(p.x), y: Math.round(p.y) }])),
      texts: textBoxes(this.children.list),
    };
  }
}
