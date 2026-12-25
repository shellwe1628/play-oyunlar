/**
 * The lobby of the live race: it draws the pages of the table (@oyun/core/table) on the bench. Home
 * with the ways to a rival, the computer's levels, the wait for a rival, a friend's room and its
 * code. The race itself is flown in the game scene (duel.ts); this scene leaves for it the moment
 * the first round is there. Without a match server there is only the computer's page.
 *
 * Test actions: back, roll, find, friend, cpu, level {n}, start, cancel, create, join, share, key {k}.
 */
import { OyunScene, STORE_BUILD, toast } from '@oyun/core';
import { NET } from '@oyun/core/net';
import { playerName } from '@oyun/core/names';
import type Phaser from 'phaser';
import { flame, wispImage } from '../render/duelArt';
import { FuseRing } from '../render/fuse';
import { launchCollar, launchTicks } from '../render/launchRing';
import { artImage, piece, rgba, rounded } from '../render/material';
import { enter, isCalm, wipeIn, wipeTo } from '../render/menuFx';
import { RaceWindow } from '../render/RaceWindow';
import { Workshop } from '../render/Workshop';
import { gameSave } from '../save';
import { HEAT } from '../textures';
import { fitText, IconTile, inkText, Press, TextPress } from '../ui';
import { versus, type Versus } from '../versus';
import type { GameStart } from './GameScene';
import { SCENES } from './keys';
import { menuHead } from './menuHead';

export interface VersusStart {
  /** Straight on to the next rival (from the result card); without it the table stays as it is. */
  hunt?: boolean;
  /** From the title: begin at the first page. */
  fresh?: boolean;
}

/** s of waiting after which the computer is offered. */
const SLOW = 12;
const LEVELS = 4;

export class VersusScene extends OyunScene {
  private v!: Versus;
  private room!: Workshop;
  private page!: Phaser.GameObjects.Container;
  private back!: IconTile;
  private headTitle = '';
  private built = '';
  private dirty = true;
  private level = 1;
  private calm = false;
  // what changes while a page is up
  private nameText: Phaser.GameObjects.Text | null = null;
  private noteText: Phaser.GameObjects.Text | null = null;
  private secs: Phaser.GameObjects.Text | null = null;
  private slow: Phaser.GameObjects.Container | null = null;
  private slots: Phaser.GameObjects.Text[] = [];
  private window: RaceWindow | null = null;
  private seat: Phaser.GameObjects.Image[] = [];
  private keys: Record<string, Press> = {};

  constructor() {
    super(SCENES.versus);
  }

  create(data: VersusStart = {}): void {
    const L = this.layout;
    this.calm = isCalm(this);
    this.v = versus(this.oyun);
    this.room = new Workshop(this, L.width, L.height);
    this.page = this.add.container(0, 0);
    this.built = '';
    this.dirty = true;
    const { table } = this.v;
    this.level = table.level;
    this.v.changed = () => (this.dirty = true);
    if (data.hunt && table.online) table.hunt();
    else if (data.fresh || table.page === 'race') table.go(table.online ? 'home' : 'cpu');
    this.build();
    wipeIn(this);
  }

  override update(_t: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.room.update(dt, 0);
    const { table } = this.v;
    if (table.page === 'race' && table.race) {
      wipeTo(this, SCENES.game, { mode: 'versus', phase: 'ready' } satisfies GameStart);
      return;
    }
    if (this.dirty) this.build();
    this.window?.update(dt);
    if (this.secs) {
      const s = this.t('duel.waited', { n: table.waited });
      if (this.secs.text !== s) this.secs.setText(s);
      if (this.slow && !this.slow.visible && table.waited >= SLOW) {
        this.slow.setVisible(true);
        enter(this, this.slow, { dy: 40 });
      }
    }
    if (this.calm) return;
    const now = performance.now();
    const [collar, ticks, wisp] = this.seat;
    collar?.setRotation(now * 0.0006);
    ticks?.setRotation(-now * 0.0011);
    wisp?.setAlpha(0.32 + 0.22 * Math.sin(now * 0.004)).setY((wisp.getData('y') as number) + Math.sin(now * 0.0022) * 8);
  }

  // ───────────────────────────────────────────────────────────── pages

  /** Draws the table's page, or only what changed on it. */
  private build(): void {
    this.dirty = false;
    const { table } = this.v;
    const state = table.page === 'room' ? (table.code ? 'code' : 'opening') : table.page === 'code' ? (table.race ? 'entering' : 'typing') : '';
    const id = `${table.page}:${state}`;
    if (id !== this.built) {
      const same = this.built.split(':')[0] === table.page;
      this.built = id;
      this.clear();
      const title = this.t(({ home: 'versus.title', cpu: table.online ? 'versus.cpu' : 'versus.title', hunt: 'versus.find', friend: 'versus.friend', room: 'versus.create', code: 'versus.join', race: 'versus.title' } as const)[table.page]);
      if (title !== this.headTitle) this.head(title);
      if (table.page === 'home') this.home();
      else if (table.page === 'cpu') this.cpu();
      else if (table.page === 'hunt') this.hunt();
      else if (table.page === 'friend') this.friend();
      else if (table.page === 'room') this.roomPage(!same);
      else if (table.page === 'code') this.codePage(!same);
    }
    if (this.nameText) fitText(this.nameText.setText(this.myName), this.layout.width - 230, 50);
    if (this.noteText) fitText(this.noteText.setText(table.note ? this.t(table.note) : ''), this.layout.width - 80, 32);
    this.slots.forEach((s, i) => s.setText(table.typed[i] ?? ''));
  }

  private clear(): void {
    this.tweens.killTweensOf(this.page.getAll());
    this.page.removeAll(true);
    this.nameText = this.noteText = this.secs = this.slow = this.window = null;
    this.slots = [];
    this.seat = [];
    this.keys = {};
  }

  private headParts: Phaser.GameObjects.GameObject[] = [];
  private head(title: string): void {
    for (const o of this.headParts) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.headTitle = title;
    const from = this.children.list.length;
    this.back = menuHead(this, title, null, () => this.goBack()).back;
    this.headParts = this.children.list.slice(from);
  }

  private goBack(): void {
    const { table } = this.v;
    if (table.page === 'room' || table.page === 'code') table.go('friend');
    else if (table.page !== 'home' && table.online) table.go('home');
    else {
      table.stop();
      wipeTo(this, SCENES.game, { phase: 'title' } satisfies GameStart);
    }
  }

  private get myName(): string {
    return playerName(this.v.table.card, this.oyun.lang === 'tr');
  }

  /** Puts one part on the page; parts come in one after the other. */
  private put<T extends Phaser.GameObjects.Container | Phaser.GameObjects.Text>(o: T, i: number, still = false): T {
    this.page.add(o);
    if (!still) enter(this, o, { dy: 44, delay: 30 + i * 45, duration: 250 });
    return o;
  }

  private home(): void {
    const L = this.layout;
    const { table } = this.v;
    const w = L.width - 48;
    const low = L.bottom - 26;
    const cardH = 116;
    const cardY = low - cardH / 2;
    const findY = cardY - cardH / 2 - 26 - 82;
    const noteY = findY - 82 - 28;
    const nameY = noteY - 32 - 62;
    const top = L.top + 136;
    const heroH = Math.min(520, nameY - 62 - 22 - top - 92);
    const y0 = top + Math.max(0, (nameY - 62 - 22 - top - 92 - heroH) / 2);
    this.window = this.put(new RaceWindow(this, L.cx, y0 + heroH / 2, w, heroH), 0);
    const { played, won } = gameSave(this.oyun).data.versus;
    const text = played > 0 ? this.t('duel.record', { n: played, w: won }) : this.t('duel.rule');
    this.put(fitText(inkText(this, L.cx, y0 + heroH + 52, text, played > 0 ? 38 : 28, played > 0 ? HEAT.gold : HEAT.text).setLineSpacing(4), w - 10, played > 0 ? 38 : 28), 1);
    this.namePlate(nameY, 2);
    this.note(noteY);
    const find = new TextPress(this, L.cx, findY, w - 34, 128, this.t('versus.find'), 62, true, () => table.hunt());
    find.add(new FuseRing(this, 0, 0, w + 4, 166, 34));
    this.keys.find = this.put(find, 3);
    const cw = (w - 16) / 2;
    this.keys.friend = this.put(this.wide(L.cx - cw / 2 - 8, cardY, cw, cardH, 'ic-friends', this.t('versus.friend'), '', () => table.go('friend')), 4);
    this.keys.cpu = this.put(this.wide(L.cx + cw / 2 + 8, cardY, cw, cardH, 'ic-cpu', this.t('versus.cpu'), '', () => table.go('cpu')), 5);
  }

  /** Who I am in the race: a made-up name, rolled again as often as you like. */
  private namePlate(y: number, i: number): void {
    const L = this.layout;
    const w = L.width - 48;
    const c = this.add.container(L.cx, y, [piece(this, 0, 0, w, 124, 'label'), inkText(this, -w / 2 + 36, -30, this.t('versus.name'), 26, HEAT.ash).setOrigin(0, 0.5)]);
    this.nameText = inkText(this, -w / 2 + 34, 20, this.myName, 50, HEAT.gold, true).setOrigin(0, 0.5);
    const dice = new IconTile(this, w / 2 - 68, 0, 'ic-dice', () => {
      this.v.table.roll();
      if (this.calm) return;
      dice.setAngle(-50);
      this.tweens.add({ targets: dice, angle: 0, duration: 260, ease: 'Back.easeOut' });
    });
    this.keys.roll = dice;
    c.add([this.nameText, dice]);
    this.put(c, i);
  }

  private note(y: number): void {
    this.noteText = inkText(this, this.layout.cx, y, '', 32, 0xffb08a);
    this.page.add(this.noteText);
  }

  /** A card with an icon in a well, a name, and maybe a line of explanation. */
  private wide(x: number, y: number, w: number, h: number, icon: string, label: string, sub: string, onTap: () => void): Press {
    const p = new Press(this, x, y, w, h, 'paper', onTap);
    const big = w > 400;
    const ix = -w / 2 + (big ? 96 : 62);
    const tx = ix + (big ? 74 : 44);
    const room = w / 2 - tx - 30;
    p.add(this.add.image(ix, 0, icon).setScale(big ? 1.15 : 0.74).setTint(HEAT.gold));
    p.add(fitText(inkText(this, tx, sub ? -22 : -1, label, big ? 48 : 34, HEAT.text, big).setOrigin(0, 0.5), room, big ? 48 : 34));
    if (sub) p.add(fitText(inkText(this, tx, 30, sub, 29, HEAT.ash).setOrigin(0, 0.5), room, 29));
    return p;
  }

  private cpu(): void {
    const L = this.layout;
    const { table } = this.v;
    const w = L.width - 48;
    const alone = !table.online;
    const top = L.top + 136;
    const startY = L.bottom - 26 - 68;
    const name = alone ? 124 + 24 : 0;
    const ruleH = 96;
    const free = startY - 68 - 34 - top - name - ruleH;
    const pitch = Math.min(158, free / LEVELS);
    const h = Math.round(pitch - 16);
    const y0 = top + Math.max(0, (free - pitch * LEVELS) / 2);
    const { played, won } = gameSave(this.oyun).data.versus;
    const text = played > 0 && alone ? this.t('duel.record', { n: played, w: won }) : this.t('duel.rule');
    this.put(fitText(inkText(this, L.cx, y0 + ruleH / 2 - 12, text, 28, HEAT.text).setLineSpacing(4), w - 10, 28), 0);
    if (alone) this.namePlate(y0 + ruleH + 62, 1);
    const cards: { level: number; press: Press; on: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }[] = [];
    const pick = (n: number): void => {
      this.level = n;
      for (const c of cards) {
        const lit = c.level === n;
        c.on.setVisible(lit);
        c.label.setColor(lit ? '#ffd257' : '#fff3e0');
      }
    };
    for (let n = 0; n < LEVELS; n++) {
      const y = y0 + ruleH + name + pitch * (n + 0.5);
      const press = new Press(this, L.cx, y, w, h, 'paper', () => pick(n));
      // the chosen one is bound in brass with an ember glow
      const on = artImage(this, 0, 0, `versus-pick:${w}x${h}`, w, h, (c) => {
        rounded(c, 4, 4, w - 8, h - 8, 14);
        const g = c.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, 'rgba(226,72,26,0.55)');
        g.addColorStop(1, 'rgba(255,150,40,0.1)');
        c.fillStyle = g;
        c.fill();
        c.shadowColor = rgba(HEAT.ember);
        c.shadowBlur = 20;
        c.strokeStyle = rgba(HEAT.gold);
        c.lineWidth = 4;
        c.stroke();
      });
      const label = inkText(this, -w / 2 + 50, -1, this.t(`versus.level.${n}`), 48, HEAT.text, true).setOrigin(0, 0.5);
      press.add([on, label]);
      for (let k = 0; k < LEVELS; k++) press.add(flame(this, w / 2 - 64 - (LEVELS - 1 - k) * 44, 0, k <= n));
      cards.push({ level: n, press, on, label });
      this.keys[`level${n}`] = this.put(press, 1 + n);
    }
    pick(this.level);
    this.keys.start = this.put(new TextPress(this, L.cx, startY, w - 60, 124, this.t('versus.start'), 62, true, () => table.cpu(this.level)), 5);
  }

  /** The launch ring with nobody in it: a rival is on the way. */
  private emptySeat(y: number, k: number): void {
    const { cx } = this.layout;
    const wisp = wispImage(this).setPosition(cx, y).setAlpha(0.45);
    wisp.setScale(wisp.scaleX * 1.9 * k).setData('y', y);
    const collar = launchCollar(this, cx, y);
    const ticks = launchTicks(this, cx, y);
    for (const r of [collar, ticks]) r.setScale(r.scaleX * k);
    this.seat = [collar, ticks, wisp];
    this.page.add(this.seat);
  }

  private hunt(): void {
    const L = this.layout;
    const { table } = this.v;
    const w = L.width - 48;
    const y = L.top + 136 + (L.bottom - L.top - 136) * 0.27;
    this.emptySeat(y, 1.15);
    this.put(fitText(inkText(this, L.cx, y + 236, this.t('versus.hunt'), 48, HEAT.text, true), w, 48), 0);
    this.secs = this.put(inkText(this, L.cx, y + 300, '', 40, HEAT.gold), 1);
    const by = L.bottom - 26 - 54;
    this.keys.cancel = this.put(new TextPress(this, L.cx, by, 380, 104, this.t('versus.cancel'), 42, false, () => table.go('home')), 2);
    const sy = Math.max(y + 480, by - 200);
    const text = inkText(this, 0, -62, this.t('versus.huntSlow'), 30, HEAT.text).setWordWrapWidth(w - 70).setLineSpacing(4);
    const cpu = new TextPress(this, 0, 50, 380, 96, this.t('versus.cpu'), 40, true, () => table.go('cpu'));
    this.keys.slowCpu = cpu;
    this.slow = this.add.container(L.cx, sy, [piece(this, 0, 0, w, 236, 'label'), text, cpu]).setVisible(false);
    this.page.add(this.slow);
  }

  private friend(): void {
    const L = this.layout;
    const { table } = this.v;
    const w = L.width - 48;
    const y0 = L.top + 170 + 100;
    this.keys.create = this.put(this.wide(L.cx, y0, w, 196, 'ic-friends', this.t('versus.create'), this.t('duel.hostSub'), () => void table.host()), 0);
    this.keys.join = this.put(this.wide(L.cx, y0 + 224, w, 196, 'ic-key', this.t('versus.join'), this.t('duel.joinSub'), () => table.go('code')), 1);
    this.note(y0 + 372);
    this.emptySeat((y0 + 400 + L.bottom) / 2, 0.95);
  }

  /** Six paper tiles for a room's code. */
  private tiles(y: number, code: string, i: number, still: boolean): void {
    const L = this.layout;
    const c = this.add.container(L.cx, y);
    const pitch = Math.min(108, (L.width - 72) / NET.codeLength);
    for (let k = 0; k < NET.codeLength; k++) {
      const x = (k - (NET.codeLength - 1) / 2) * pitch;
      const t = inkText(this, x, -2, code[k] ?? '', 62, HEAT.gold, true);
      this.slots.push(t);
      c.add([piece(this, x, 0, pitch - 12, 118, 'groove'), t]);
    }
    this.put(c, i, still);
  }

  private roomPage(first: boolean): void {
    const L = this.layout;
    const { table } = this.v;
    const w = L.width - 48;
    const y0 = L.top + 136;
    const open = table.code !== '';
    this.put(inkText(this, L.cx, y0 + 34, this.t(open ? 'versus.code' : 'versus.opening'), 44, HEAT.text, true), 0, !first);
    this.tiles(y0 + 138, table.code, 1, !first);
    if (open) {
      // (the slots show what the table has: here the room's letters)
      this.slots.forEach((s, k) => enter(this, s, { scale: 2, delay: k * 50, duration: 180, ease: 'Cubic.easeIn' }));
      this.slots = [];
      this.put(fitText(inkText(this, L.cx, y0 + 240, this.t('versus.codeHint'), 32, HEAT.ash), w, 32), 2);
      const share = new TextPress(this, L.cx, y0 + 338, w - 60, 124, this.t('versus.share'), 54, true, () => void this.share());
      this.keys.share = this.put(share, 3);
    }
    const by = L.bottom - 26 - 54;
    const seatY = (y0 + 420 + by - 60) / 2;
    this.emptySeat(seatY, Math.min(1.1, (by - 60 - y0 - 420) / 320));
    this.keys.cancel = this.put(new TextPress(this, L.cx, by, 380, 104, this.t('versus.cancel'), 42, false, () => table.go('friend')), 4, !first);
  }

  private async share(): Promise<void> {
    const { table } = this.v;
    const got = await table.share(this.t('duel.shareText', { code: table.code }));
    if (got === 'copied' && this.scene.isActive()) toast(this, this.t('versus.copied'), { position: 'bottom' });
  }

  private codePage(first: boolean): void {
    const L = this.layout;
    const { table } = this.v;
    const y0 = L.top + 136;
    const entering = table.race !== null;
    this.put(fitText(inkText(this, L.cx, y0 + 34, this.t(entering ? 'versus.entering' : 'versus.codeAsk'), 40, HEAT.text, true), L.width - 60, 40), 0, !first);
    this.tiles(y0 + 138, '', 1, !first);
    this.note(y0 + 232);
    if (entering) {
      this.emptySeat((y0 + 260 + L.bottom) / 2, 1.1);
      return;
    }
    // Seven keys a row, low on the screen where thumbs are; the last row ends in a wide delete.
    const cols = 7;
    const all = [...NET.alphabet];
    const pw = (L.width - 32) / cols;
    const rows = Math.ceil((all.length + 1) / cols);
    const ph = Math.min(112, (L.bottom - 16 - (y0 + 262)) / rows);
    const ky = L.bottom - 16 - rows * ph;
    const pad = this.add.container(0, 0);
    all.forEach((k, i) => {
      const x = 16 + pw * ((i % cols) + 0.5);
      const key = new Press(this, x, ky + ph * (Math.floor(i / cols) + 0.5), pw - 8, ph - 8, 'paper', () => table.type(k));
      key.add(inkText(this, 0, -1, k, 46, HEAT.text, true));
      this.keys[`key${k}`] = key;
      pad.add(key);
    });
    const from = all.length % cols;
    const dw = pw * (cols - from);
    const del = new Press(this, 16 + pw * from + dw / 2, ky + ph * (rows - 0.5), dw - 8, ph - 8, 'paper', () => table.type('<'));
    del.add(this.add.image(0, 0, 'ic-del').setScale(0.7).setTint(HEAT.gold));
    this.keys.del = del;
    pad.add(del);
    this.put(pad, 2, !first);
  }

  // ───────────────────────────────────────────────────────────── test hook

  override testState() {
    if (STORE_BUILD) throw new Error('unreachable');
    const { table } = this.v;
    const at: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const [k, p] of Object.entries({ ...this.keys, back: this.back })) {
      if (!p.active || (k === 'slowCpu' && !this.slow?.visible)) continue;
      const m = p.getWorldTransformMatrix();
      at[k] = { x: Math.round(m.tx), y: Math.round(m.ty), w: Math.round(p.boxW), h: Math.round(p.boxH) };
    }
    const { played, won } = gameSave(this.oyun).data.versus;
    return { page: table.page, online: table.online, name: this.myName, note: table.note, code: table.code, typed: table.typed, entering: table.page === 'code' && table.race !== null, level: this.level, waited: table.waited, played, won, buttons: at };
  }

  override testActions(): Record<string, (args?: unknown) => void> {
    if (STORE_BUILD) throw new Error('unreachable');
    const fire = (k: string) => (): void => this.keys[k]?.fire();
    const arg = (a: unknown, k: string): string | number => (a as Record<string, string | number> | undefined)?.[k] ?? '';
    return {
      back: () => this.back.fire(),
      ...Object.fromEntries(['roll', 'find', 'friend', 'cpu', 'start', 'cancel', 'create', 'join', 'share', 'slowCpu'].map((k) => [k, fire(k)])),
      level: (a) => this.keys[`level${arg(a, 'n')}`]?.fire(),
      key: (a) => this.keys[arg(a, 'k') === '<' ? 'del' : `key${arg(a, 'k')}`]?.fire(),
    };
  }
}
