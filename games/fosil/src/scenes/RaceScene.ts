import { type Button, button, cssColor, label, progressBar, shade, skinImage, STORE_BUILD } from '@oyun/core';
import type { PauseReason } from '@oyun/core/pure';
import { NET } from '@oyun/core/net';
import { playerName } from '@oyun/core/names';
import type Phaser from 'phaser';
import { BAKED, CARVED_PAD, carvedText } from '../art/skin';
import { countTo, edgeFlash } from '../fx/Motion';
import { Particles } from '../fx/Particles';
import { Racer } from '../fx/Racer';
import { session } from '../session';
import { SFX } from '../sfx';
import { at, LAYERS } from '../sim/data';
import { DUEL } from '../sim/duel';
import { fossilKey, PALETTE } from '../textures';
import { versus, type Versus } from '../versus';
import { DuelScene, HEAD } from './DuelScene';
import { SCENES } from './keys';
import { fitText, lang, newTag, outlined, whole } from './ui';

/** My side is amber, the rival's brick: on the bar, the plates and the diggers. */
const SIDE = [PALETTE.yellow, PALETTE.coral] as const;
/** s before the start: the names leave and the count begins */
const COUNT = 3.3;
/** Lead that pushes the bar's mark half way to its end. */
const HALF = 160;
/** s between two shouts about who leads, and between two of my emotes */
const SHOUT = 1.6;
const HUSH = 1.4;

interface Plate {
  box: Phaser.GameObjects.Container;
  score: Phaser.GameObjects.Text;
  x: number;
  y: number;
}

/**
 * The live race: the challenge dig of DuelScene with somebody else in the same ground at the same
 * moment (`Versus`, over the line or the computer). It has no start card: both names, a count of
 * three, then the minute runs on the race's own clock, tapped or not. The header shows both scores
 * and who pulls the mark. Over the line nothing pauses it; against the computer the clock waits.
 * Test actions: DuelScene's tap, tapSpot, menu; advance {s} (computer only), press {name}.
 */
export class RaceScene extends DuelScene {
  private vs!: Versus;
  private net = false;
  private begins = 0;
  private names: [string, string] = ['', ''];
  private plates!: [Plate, Plate];
  private racers: Racer[] = [];
  private intro: { box: Phaser.GameObjects.Container; dim: Phaser.GameObjects.Rectangle; crew: Phaser.GameObjects.Container[]; gone: boolean } | null = null;
  private digit: Phaser.GameObjects.Image | null = null;
  private count = 0;
  private bar!: Phaser.GameObjects.Graphics;
  private mark!: { box: Phaser.GameObjects.Container; text: Phaser.GameObjects.Text; arrow: Phaser.GameObjects.Graphics };
  /** Where the mark stands (0 … 1), and what was last drawn. */
  private pull = 0.5;
  private drawn = -1;
  private gap = NaN;
  /** Who led last: 1 me, -1 the rival, 0 nobody yet. */
  private lead = 0;
  private quiet = 0;
  private foeShown = 0;
  private strip: { box: Phaser.GameObjects.Container; key: string } | null = null;
  private question: Phaser.GameObjects.Container | null = null;
  private talk: { open: Button; tray: Phaser.GameObjects.Container | null } | null = null;
  private words: Button[] = [];
  private hush = 0;
  private bubbles: (Phaser.GameObjects.Container | null)[] = [null, null];
  /** ms (scene time) the last whistle was heard; the result waits a moment after it */
  private whistle = -1;
  private waiting: Phaser.GameObjects.Container | null = null;
  private wish: Phaser.GameObjects.Container | null = null;
  private party: Particles | null = null;
  private outcome: 'won' | 'lost' | 'draw' | '' = '';
  private seen = -1;

  constructor() {
    super(SCENES.race);
  }

  override create(): void {
    this.vs = versus(this.oyun);
    const { table, round } = this.vs;
    this.vs.pending = false;
    this.net = table.kind !== 'cpu';
    // over the line the clock never stands still, so there is no pausing it
    this.autoPause = !this.net;
    this.begins = round.start;
    const tr = lang(this) === 'tr';
    const foe = table.race?.foe;
    this.names = [playerName(table.card, tr), foe ? playerName(foe, tr) : this.t('race.foe')];
    this.racers = [];
    this.intro = null;
    this.digit = null;
    this.count = 0;
    this.pull = 0.5;
    this.drawn = -1;
    this.gap = NaN;
    this.lead = 0;
    this.quiet = 0;
    this.foeShown = 0;
    this.strip = null;
    this.question = null;
    this.talk = null;
    this.words = [];
    this.hush = 0;
    this.bubbles = [null, null];
    this.whistle = -1;
    this.waiting = null;
    this.wish = null;
    this.party = null;
    this.outcome = '';
    this.seen = -1;
    super.create({ seed: round.seed });
  }

  // ---------------------------------------------------------------- the header

  protected override buildHeader(): void {
    const L = this.layout;
    this.buildLintel();
    const w = 254;
    const h = 126;
    const y = L.top + 14 + h / 2;
    const plate = (side: 0 | 1): Plate => {
      const f = side === 0 ? -1 : 1;
      const x = side === 0 ? L.left + 18 + w / 2 : L.right - 18 - w / 2;
      const score = label(this, 0, 22, '0', { size: 58, color: side === 0 ? PALETTE.glint : 0xffffff, display: true });
      const box = this.add.container(x, y, [
        skinImage(this, 0, 0, w, h, 0x2a1c13, 'track'),
        // each side in its colour, on the outer edge
        this.add.rectangle(f * (w / 2 - 9), 0, 8, h - 34, side === 0 ? SIDE[0] : shade(SIDE[1], 0.2)),
        fitText(label(this, 0, -36, this.names[side], { size: 25, color: side === 0 ? PALETTE.glint : 0xffd2c0 }), w - 50),
        score,
      ]);
      box.setDepth(92);
      return { box, score, x, y };
    };
    this.plates = [plate(0), plate(1)];
    this.clockText = label(this, L.cx, L.top + 72, '', { size: 84, color: 0xffffff, display: true }).setDepth(92);
    const by = L.top + 172;
    skinImage(this, L.cx, by, L.right - L.left - 44, 32, 0x120a06, 'track').setDepth(92);
    this.bar = this.add.graphics({ y: by }).setDepth(93);
    const text = label(this, 0, -1, '', { size: 28, color: PALETTE.ink, display: true });
    const arrow = this.add.graphics();
    this.mark = { box: this.add.container(L.cx, by, [skinImage(this, 0, 0, 116, 46, PALETTE.paper), arrow, text]).setDepth(94), text, arrow };
    this.clockBar = progressBar(this, L.cx, L.top + HEAD - 20, L.right - L.left - 56, 10, { color: 0xff6a20, background: 0x120a06, value: 1 }).setDepth(92);
  }

  protected override refreshHeader(): void {
    const d = this.duel;
    const s = Math.ceil(d.left);
    if (this.clockText.text !== String(s)) this.clockText.setText(String(s)).setColor(s <= 10 ? '#ff8a5a' : '#ffffff');
    this.clockBar.setValue(d.left / DUEL.seconds);
    this.showScore(0, d.score);
    this.showScore(1, this.vs.foe.s);
    this.weigh();
  }

  private showScore(side: 0 | 1, n: number): void {
    const t = this.plates[side].score;
    const text = whole(this, n);
    if (t.text === text) return;
    fitText(t.setText(text), 200);
    if (n > 0 && !this.oyun.reducedMotion) this.juice.pop(t.setData('oyunRestScaleX', t.scaleX).setData('oyunRestScaleY', t.scaleY), 1.16, 160);
  }

  /** Who pulls harder: the difference on the mark, and a shout when the lead changes hands. */
  private weigh(): void {
    const gap = this.duel.score - this.vs.foe.s;
    if (gap === this.gap) return;
    this.gap = gap;
    const side = Math.sign(gap);
    this.mark.text.setText(gap === 0 ? '=' : `${gap > 0 ? '+' : '-'}${whole(this, Math.abs(gap))}`).setColor(cssColor(gap < 0 ? 0xa3402c : gap > 0 ? PALETTE.luckInk : PALETTE.ink));
    fitText(this.mark.text, 78);
    const a = this.mark.arrow.clear();
    // (the arrow points the way the mark is being pulled: towards the one behind)
    if (side !== 0) a.fillStyle(side > 0 ? SIDE[0] : SIDE[1], 1).fillTriangle(side * 66, -15, side * 66, 15, side * 86, 0);
    if (side === 0 || side === this.lead) return;
    const turned = this.lead !== 0;
    this.lead = side;
    this.plates.forEach((p, i) => p.box.setAlpha((i === 0) === side > 0 ? 1 : 0.8));
    if (!this.oyun.reducedMotion) this.juice.pop(this.mark.box, 1.35, 320);
    if (this.phase !== 'play' || !turned || this.quiet > 0) return;
    this.quiet = SHOUT;
    const mine = side > 0;
    this.oyun.audio.playPreset(mine ? SFX.fuse : SFX.slam, { pitch: mine ? 3 : 5, volume: mine ? 1 : 0.6 });
    this.oyun.platform.haptic(mine ? 'success' : 'medium');
    edgeFlash(this, mine ? PALETTE.gold : PALETTE.coral, 420, 580, mine ? 0.9 : 0.7);
    this.shout(this.t(mine ? 'duel.passed' : 'race.behind'), mine);
  }

  /** A slab drops out from under the header with the news and goes back. */
  private shout(text: string, mine: boolean): void {
    const L = this.layout;
    const y = this.site.top + 50;
    const face = mine ? PALETTE.yellow : PALETTE.coral;
    const c = this.add.container(L.cx, y, [skinImage(this, 0, 0, 460, 80, face), fitText(label(this, 0, -2, text, { size: 36, color: mine ? PALETTE.ink : 0xffffff, display: true }), 410)]).setDepth(89);
    const away = (): void => void this.tweens.add({ targets: c, y: y - 110, delay: 950, duration: 180, ease: 'Cubic.easeIn', onComplete: () => c.destroy() });
    if (this.oyun.reducedMotion) return away();
    c.setY(y - 110);
    this.tweens.add({ targets: c, y, duration: 210, ease: 'Back.easeOut', onComplete: away });
  }

  private drawBar(dt: number): void {
    const gap = Number.isNaN(this.gap) ? 0 : this.gap;
    // (a soft curve: every point shows, and no lead throws the mark off the bar)
    const goal = 0.5 + 0.43 * (gap / (Math.abs(gap) + HALF));
    this.pull = this.oyun.reducedMotion ? goal : this.pull + (goal - this.pull) * Math.min(1, dt * 7);
    if (Math.abs(this.pull - this.drawn) < 0.0008) return;
    this.drawn = this.pull;
    const L = this.layout;
    const x0 = L.left + 26;
    const x1 = L.right - 26;
    const m = x0 + (x1 - x0) * this.pull;
    const g = this.bar.clear();
    const half = (a: number, b: number, color: number): void => {
      g.fillStyle(shade(color, -0.18), 1).fillRect(a, -13, b - a, 26);
      g.fillStyle(color, 1).fillRect(a, -13, b - a, 18);
      g.fillStyle(shade(color, 0.4), 0.7).fillRect(a, -12, b - a, 4);
    };
    half(x0, m, SIDE[0]);
    half(m, x1, SIDE[1]);
    g.fillStyle(0x120a06, 0.28);
    for (let x = x0 + 26; x < x1 - 8; x += 26) g.fillRect(x, 2, 3, 11);
    this.mark.box.x = m;
  }

  // ---------------------------------------------------------------- the bottom row

  protected override buildFoot(): Button {
    const L = this.layout;
    const y = L.bottom - 66;
    const look = { width: 300, height: 100, fontSize: 36, variant: 'secondary' } as const;
    const ask = (): void => this.leave();
    if (!this.net) return button(this, L.cx, y, this.t('versus.giveUp'), ask, look).setDepth(100);
    const open = button(this, L.cx - 160, y, this.t('race.say'), () => this.toggleTalk(), look).setDepth(100);
    this.talk = { open, tray: null };
    return button(this, L.cx + 160, y, this.t('versus.giveUp'), ask, look).setDepth(100);
  }

  /** The six things a player can say, over the button that opened them. */
  private toggleTalk(): void {
    const talk = this.talk;
    if (!talk) return;
    if (talk.tray) {
      talk.tray.destroy();
      talk.tray = null;
      this.words = [];
      return;
    }
    const L = this.layout;
    const y = L.bottom - 134;
    const w = 676;
    const h = 252;
    this.words = Array.from({ length: NET.emotes }, (_, i) => button(this, ((i % 2) - 0.5) * 326, -h + 48 + Math.floor(i / 2) * 78, this.t(`versus.word.${i}`), () => this.say(i), { width: 312, height: 72, fontSize: 32, color: PALETTE.paperDark, textColor: PALETTE.ink }));
    talk.tray = this.add.container(L.cx, y, [skinImage(this, 0, -h / 2, w, h, PALETTE.deep).setInteractive(), ...this.words]).setDepth(640);
    if (this.oyun.reducedMotion) return;
    talk.tray.setScale(1, 0.5).setAlpha(0);
    this.tweens.add({ targets: talk.tray, scaleY: 1, alpha: 1, duration: 150, ease: 'Back.easeOut' });
  }

  private say(e: number): void {
    if (this.hush <= 0) {
      this.hush = HUSH;
      this.vs.table.race?.emote(e);
      this.bubble(0, e);
    }
    if (this.talk?.tray) this.toggleTalk();
  }

  /** What somebody says hangs over their name for a moment. */
  private bubble(side: 0 | 1, e: number): void {
    this.bubbles[side]?.destroy();
    const p = this.plates[side];
    // (it hides the name, never the score; its tail is at the outer end, clear of the digits)
    const f = side === 0 ? -1 : 1;
    const tail = this.add.graphics();
    tail.fillStyle(PALETTE.paper, 1).fillTriangle(f * 84, 18, f * 108, 18, f * 112, 40);
    const c = this.add.container(p.x, p.y - 38, [skinImage(this, 0, 0, 250, 54, PALETTE.paper), tail, fitText(label(this, 0, -1, this.t(`versus.word.${e}`), { size: 30, color: PALETTE.ink }), 222)]).setDepth(960);
    this.bubbles[side] = c;
    if (side === 1) this.oyun.audio.playPreset(SFX.tick, { pitch: 4, volume: 0.9 });
    if (!this.oyun.reducedMotion) {
      c.setScale(0.3);
      this.tweens.add({ targets: c, scale: 1, duration: 200, ease: 'Back.easeOut' });
    }
    this.tweens.add({
      targets: c,
      alpha: 0,
      delay: 2100,
      duration: 160,
      onComplete: () => {
        if (this.bubbles[side] === c) this.bubbles[side] = null;
        c.destroy();
      },
    });
  }

  // ---------------------------------------------------------------- before the start

  /** Both names slam in from their sides; when the count begins they leave for the header. */
  protected override showStart(): void {
    if (this.begins - this.now() < COUNT + 0.7) return;
    const L = this.layout;
    const calm = this.oyun.reducedMotion;
    const { cy } = L;
    const dim = this.add.rectangle(L.cx, L.height / 2, L.width + 60, L.height + 60, 0x0a0502, 0.72);
    const box = this.add.container(0, 0, [dim]).setDepth(700);
    const looks = [this.vs.table.card.look, this.vs.table.race?.foe?.look ?? 0];
    const w = 640;
    const h = 196;
    // (the amber has an ammonite at its end: my name stays clear of it, and both are written equally large)
    const names = ([0, 1] as const).map((side) => fitText(label(this, side === 0 ? -128 : 128, 14, this.names[side], { size: 46, color: side === 0 ? PALETTE.ink : 0xffffff, display: true }).setOrigin(side, 0.5), side === 0 ? 308 : 412));
    const scale = Math.min(...names.map((n) => n.scaleX));
    const crew = ([0, 1] as const).map((side) => {
      const f = side === 0 ? -1 : 1;
      const racer = new Racer(this, f * 214, h / 2 - 16, side, 1.6, calm).setLook(this.net || side === 0 ? looks[side]! : this.vs.level);
      this.racers.push(racer);
      const caption = side === 0 ? this.t('versus.you') : this.net ? this.t('race.foe') : `${this.t('versus.cpu')}: ${this.t(`versus.level.${this.vs.level}`)}`;
      const x = f * 128;
      const c = this.add.container(L.cx, cy + f * 172, [
        skinImage(this, 0, 0, w, h, SIDE[side]),
        fitText(label(this, x, -38, caption, { size: 28, color: side === 0 ? PALETTE.powerInk : 0xffd2c0 }).setOrigin(side, 0.5), 400),
        names[side]!.setScale(scale),
        racer.root,
      ]);
      box.add(c);
      if (!calm) {
        c.setX(L.cx + f * 760);
        this.tweens.add({ targets: c, x: L.cx, delay: 160 + side * 260, duration: 240, ease: 'Cubic.easeIn', onComplete: () => this.slam(L.cx - f * 120, c.y, 0.25, side ? 2 : 0) });
      }
      return c;
    });
    const cut = carvedText(this, 'VS', 128, '"Alfa Slab One"');
    const vs = this.add.container(L.cx, cy, [this.add.image(-cut.w / 2 - CARVED_PAD, -cut.h * 0.52 - CARVED_PAD, cut.key).setOrigin(0).setScale(BAKED)]);
    const where = fitText(outlined(this, L.cx, cy + 172 + h / 2 + 56, this.t('race.where', { l: this.t(`layer.${at(LAYERS, this.duel.layer).id}`) }), 32, PALETTE.glint, 7), 660);
    box.add([vs, where]);
    crew.push(vs);
    this.intro = { box, dim, crew, gone: false };
    if (calm) return;
    vs.setScale(3.4).setAlpha(0);
    this.tweens.add({ targets: vs, alpha: 1, delay: 760, duration: 60 });
    this.tweens.add({ targets: vs, scale: 1, delay: 760, duration: 210, ease: 'Cubic.easeIn', onComplete: () => this.slam(L.cx, cy, 0.45, -3) });
    where.setAlpha(0);
    this.tweens.add({ targets: where, alpha: 1, delay: 1050, duration: 180 });
  }

  /** Something heavy lands: a knock, a shake, chips flying off. */
  private slam(x: number, y: number, shake: number, pitch: number): void {
    this.oyun.audio.playPreset(SFX.slam, { pitch, volume: 0.7 });
    this.oyun.platform.haptic('medium');
    this.juice.shake(shake);
    this.dust().emit(x, y, 12, { texture: 'chip', tint: PALETTE.sand, speed: [180, 460], life: [0.3, 0.6], scale: [0.6, 1.2], endScale: 0.4, gravity: 900, spin: 12 });
  }

  /** Particles above every card. */
  private dust(): Particles {
    this.party ??= new Particles(this, 70, 905);
    return this.party;
  }

  private now(): number {
    return this.vs.table.race?.now() ?? 0;
  }

  /** The time before the start, by the race's clock: names, three, two, one, go. */
  private approach(): void {
    if (this.phase !== 'card') return;
    const left = this.begins - this.now();
    if (left <= COUNT) this.clearIntro();
    const n = Math.ceil(left);
    if (n >= 1 && n <= 3 && n !== this.count) {
      this.count = n;
      this.showDigit(String(n));
      this.oyun.audio.playPreset(SFX.tick, { pitch: (3 - n) * 3, volume: 1 });
      this.oyun.platform.haptic('light');
    }
    if (left > 0) return;
    this.showDigit('');
    this.phase = 'play';
    this.duel.begin();
    this.oyun.platform.gameplayStart();
    this.oyun.audio.playPreset(SFX.gong, { pitch: 7, volume: 0.8 });
    this.oyun.platform.haptic('heavy');
    const go = outlined(this, this.layout.cx, this.blockY, this.t('versus.go'), 88, PALETTE.gold, 14).setDepth(620);
    if (!this.oyun.reducedMotion) this.juice.pop(go, 1.6, 240);
    this.tweens.add({ targets: go, alpha: 0, y: this.blockY - 80, delay: 380, duration: 240, onComplete: () => go.destroy() });
  }

  private clearIntro(): void {
    const i = this.intro;
    if (!i || i.gone) return;
    i.gone = true;
    const done = (): void => {
      i.box.destroy();
      this.racers = [];
      this.intro = null;
    };
    if (this.oyun.reducedMotion) return done();
    const [mine, foe, vs] = i.crew;
    this.tweens.killTweensOf(i.crew);
    for (const [c, p] of [[mine, this.plates[0]], [foe, this.plates[1]]] as const) this.tweens.add({ targets: c, x: p.x, y: p.y, scale: 0.36, alpha: 0.2, duration: 260, ease: 'Cubic.easeIn', onComplete: () => this.juice.pop(p.box, 1.12, 220) });
    this.tweens.add({ targets: vs, scale: 0.2, alpha: 0, duration: 180, ease: 'Cubic.easeIn' });
    this.tweens.add({ targets: i.dim, alpha: 0, duration: 300 });
    this.time.delayedCall(320, done);
  }

  private showDigit(text: string): void {
    this.digit?.destroy();
    this.digit = null;
    if (!text) return;
    const cut = carvedText(this, text, 250, '"Alfa Slab One"');
    const img = this.add.image(this.layout.cx, this.blockY, cut.key).setScale(BAKED).setDepth(720);
    this.digit = img;
    if (this.oyun.reducedMotion) return;
    img.setScale(BAKED * 1.9).setAlpha(0);
    this.tweens.add({ targets: img, scale: BAKED, alpha: 1, duration: 190, ease: 'Back.easeOut' });
  }

  // ---------------------------------------------------------------- the minute

  protected override pass(): { missed: boolean; ended: boolean } {
    return this.duel.runTo(this.now() - this.begins);
  }

  protected override scored(): void {
    this.vs.table.race?.report({ s: this.duel.score, x: this.duel.blocks, e: false });
  }

  /** The race's own part of a frame. */
  private step(dt: number): void {
    // the computer waits while the question is open; the line waits for nobody
    if (this.net || !this.question) this.vs.table.race?.tick(dt);
    this.approach();
  }

  override update(time: number, delta: number): void {
    const dt = Math.min(delta, 250) / 1000;
    this.quiet = Math.max(0, this.quiet - dt);
    this.hush = Math.max(0, this.hush - dt);
    this.step(dt);
    super.update(time, delta);
    this.follow();
    this.drawBar(dt);
    this.party?.update(dt);
    for (const r of this.racers) r.update(dt);
    if (this.vs.pending) this.goTo(SCENES.race);
    else if (this.vs.broken) {
      this.vs.home(this.vs.broken);
      this.goTo(SCENES.versus, { stay: true });
    }
  }

  /** What the other side did since the last frame. */
  private follow(): void {
    const { foe, heard, over } = this.vs;
    if (foe.s !== this.foeShown) {
      const more = foe.s - this.foeShown;
      this.foeShown = foe.s;
      if (this.phase === 'play' || this.phase === 'wait') {
        this.rises(more);
        this.refreshHeader();
      }
    }
    const word = heard.shift();
    if (word !== undefined) this.bubble(1, word);
    if (this.vs.changes !== this.seen) {
      this.seen = this.vs.changes;
      this.status();
      this.refreshWish();
    }
    if (over && this.phase !== 'result') this.conclude();
  }

  /** The rival's points drop out from under their plate: a big one is a find to envy. */
  private rises(points: number): void {
    const p = this.plates[1];
    const large = points >= 60;
    const t = outlined(this, p.x + 58, this.site.top + 34, `+${whole(this, points)}`, large ? 42 : 30, large ? PALETTE.gold : 0xffd2c0, 7).setDepth(95);
    if (large) this.oyun.audio.playPreset(SFX.glint, { pitch: -5, volume: 0.7 });
    this.tweens.add({ targets: t, y: t.y + (large ? 38 : 24), alpha: 0, delay: large ? 500 : 160, duration: 320, onComplete: () => t.destroy() });
  }

  /** A lost line, mine or theirs, on a strip under the block. */
  private status(): void {
    const race = this.vs.table.race;
    const key = !race || this.phase === 'result' || this.vs.over ? '' : !race.up ? 'versus.lineLost' : race.foe && !race.foe.here ? 'versus.away' : '';
    this.plates[1].box.setAlpha(key === 'versus.away' ? 0.45 : this.lead > 0 ? 0.8 : 1);
    if (key === (this.strip?.key ?? '')) return;
    this.strip?.box.destroy();
    this.strip = null;
    if (!key) return;
    const box = this.add.container(this.layout.cx, this.site.bottom - 34, [skinImage(this, 0, 0, 560, 60, PALETTE.coral, 'face'), fitText(label(this, 0, 0, this.t(key), { size: 28, color: 0xffffff }), 510)]).setDepth(630);
    this.strip = { box, key };
    if (!this.oyun.reducedMotion) this.tweens.add({ targets: box, alpha: 0.7, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // ---------------------------------------------------------------- the end

  /** My minute is over; the rival's may still have a moment (a slow line). */
  protected override finish(): void {
    const { score, blocks } = this.duel;
    this.phase = 'wait';
    this.vs.table.race?.report({ s: score, x: blocks, e: true });
    this.newBest = session(this.oyun).sim.noteDuel(score);
    session(this.oyun).flush();
    this.blow(this.t('duel.over'));
  }

  private blow(text: string): void {
    this.whistle = this.time.now;
    this.closeQuestion();
    if (this.talk?.tray) this.toggleTalk();
    this.quit.setVisible(false); // nothing left to give up
    this.talk?.open.setX(this.layout.cx);
    this.clearIntro();
    this.showDigit('');
    this.oyun.platform.gameplayStop();
    this.oyun.audio.playPreset(SFX.gong);
    this.oyun.platform.haptic('heavy');
    this.juice.shake(0.4);
    const t = fitText(outlined(this, this.layout.cx, this.blockY, text, 66, 0xffffff, 12), 680).setDepth(700);
    this.waiting = this.add.container(0, 0, [t]).setDepth(700);
    if (!this.oyun.reducedMotion) this.juice.pop(t, 0.4, 300);
    this.time.delayedCall(1100, () => {
      if (this.phase !== 'wait' || this.vs.over || !this.waiting) return;
      t.destroy();
      const c = this.add.container(this.layout.cx, this.blockY, [skinImage(this, 0, 0, 580, 130, PALETTE.paper), fitText(label(this, 0, -3, this.t('versus.waitFoe'), { size: 34, color: PALETTE.ink }), 530)]);
      this.waiting.add(c);
      if (!this.oyun.reducedMotion) this.juice.pop(c, 0.85, 240);
    });
  }

  /** (Giving up leads to the lobby: `left` is me only after a line lost for too long.)
   *  The race is decided: at once when somebody left, else after the whistle has been heard. */
  private conclude(): void {
    const over = this.vs.over!;
    if (this.whistle < 0) {
      this.phase = 'wait';
      this.blow(this.t(over.left === null ? 'duel.over' : over.left === this.vs.me ? 'versus.dropped' : 'versus.foeLeft'));
    }
    if (this.time.now - this.whistle < (this.oyun.reducedMotion ? 500 : 1000)) return;
    this.waiting?.destroy();
    this.waiting = null;
    this.phase = 'result';
    this.outcome = over.winner === 2 ? 'draw' : over.winner === this.vs.me ? 'won' : 'lost';
    this.oyun.platform.track('race_end', { kind: this.vs.table.kind, outcome: this.outcome, score: this.duel.score });
    this.status();
    this.showResult();
  }

  protected override newCard(h: number): Phaser.GameObjects.Container {
    this.talk?.open.setVisible(false);
    return super.newCard(h);
  }

  protected override showResult(): void {
    const L = this.layout;
    const calm = this.oyun.reducedMotion;
    const { table, over, last, me } = this.vs;
    const scores = last ? [last[me], last[me === 0 ? 1 : 0]] as const : [this.duel.score, this.vs.foe.s] as const;
    const won = this.outcome === 'won';
    const h = this.duel.best.length > 0 ? 960 : 740;
    const p = this.newCard(h);
    const top = -h / 2;
    // the two of them, standing on their scores
    const w = 288;
    const base = top + 286;
    this.racers = [];
    ([0, 1] as const).forEach((side) => {
      const f = side === 0 ? -1 : 1;
      const best = this.outcome === 'draw' || (side === 0) === won;
      const x = f * (w / 2 + 8);
      const racer = new Racer(this, x, base + 6, side, 1.6, calm).setMood(this.outcome === 'draw' ? 'idle' : best ? 'cheer' : 'sad').setLook(side === 0 ? table.card.look : this.net ? (table.race?.foe?.look ?? 0) : this.vs.level);
      this.racers.push(racer);
      const score = label(this, x, base + 92, whole(this, scores[side]), { size: 62, color: best && side === 0 ? PALETTE.ink : 0xffffff, display: true });
      p.add([
        racer.root,
        skinImage(this, x, base + 72, w, 140, best ? SIDE[side] : PALETTE.deep),
        fitText(label(this, x, base + 32, this.names[side], { size: 28, color: !best ? PALETTE.mist : side === 0 ? PALETTE.ink : 0xffd2c0 }), w - 34),
        fitText(score, w - 40),
      ]);
      const rest = score.scaleX;
      countTo(this, 0, scores[side], 800, (n) => score.setText(whole(this, Math.round(n))).setScale(rest), 18, 200);
    });
    // the verdict, on a sign nailed over the card
    const face = won ? PALETTE.yellow : this.outcome === 'draw' ? PALETTE.paperDark : PALETTE.coral;
    const sign = this.add.container(0, top + 22, [skinImage(this, 0, 0, 600, 122, face), fitText(label(this, 0, -2, this.t(`versus.${this.outcome}`), { size: 62, color: this.outcome === 'lost' ? 0xffffff : PALETTE.ink, display: true }), 540)]);
    p.add(sign);
    const gap = Math.abs(scores[0] - scores[1]);
    const line = over?.left !== null && over?.left !== undefined ? this.t(over.left === me ? 'versus.dropped' : 'versus.foeLeft') : gap === 0 ? this.t('race.level') : this.t('race.by', { n: whole(this, gap) });
    p.add(fitText(label(this, 0, base + 174, line, { size: 30, color: PALETTE.ink }), 580));
    if (this.duel.best.length > 0) {
      p.add(label(this, 0, base + 216, this.t(this.newBest ? 'duel.newBest' : 'race.finds'), { size: 27, color: this.newBest ? PALETTE.luckInk : PALETTE.inkSoft }));
      this.bestFinds(p, base + 238);
    }
    this.resultButtons(L.cy + h / 2);
    if (!calm) {
      sign.setScale(1.9).setAlpha(0);
      this.tweens.add({ targets: sign, alpha: 1, delay: 160, duration: 70 });
      this.tweens.add({ targets: sign, scale: 1, delay: 160, duration: 210, ease: 'Cubic.easeIn', onComplete: () => this.slam(L.cx, L.cy + top + 40, 0.35, won ? 4 : -4) });
    }
    if (won) this.celebrate();
    else this.oyun.audio.playPreset(this.outcome === 'draw' ? SFX.chime : SFX.crack, { pitch: this.outcome === 'draw' ? 0 : -4 });
  }

  /** What the race brought up rains down over the winner. */
  private celebrate(): void {
    const L = this.layout;
    this.oyun.audio.playPreset(SFX.fanfare);
    this.oyun.platform.haptic('success');
    if (this.oyun.reducedMotion) return;
    edgeFlash(this, PALETTE.gold, 900);
    const finds = this.duel.best;
    for (let i = 0; i < 16; i++) {
      this.time.delayedCall(380 + i * 90, () => {
        if (this.phase !== 'result') return;
        const x = L.left + 40 + Math.random() * (L.right - L.left - 80);
        this.dust().emit(x, -20, 3, { texture: 'spark', tint: i % 2 ? PALETTE.gold : PALETTE.glint, speed: [40, 200], angle: Math.PI / 2, spread: 0.8, gravity: 380, life: [1.2, 2], scale: [0.7, 1.4], endScale: 0.3, spin: 5 });
        const f = finds[i % Math.max(1, finds.length)];
        if (f && i % 3 === 0) this.dust().emit(x, -60, 1, { texture: fossilKey(f.fossil.id), tint: 0xffffff, speed: [60, 160], angle: Math.PI / 2, spread: 0.5, gravity: 520, life: [1.8, 2.2], scale: [0.3, 0.42], endScale: 1, spin: 3 });
      });
    }
  }

  private resultButtons(foot: number): void {
    const { cx } = this.layout;
    const { table } = this.vs;
    const quick = table.kind === 'quick';
    const cpu = table.kind === 'cpu';
    const small = { height: 96, fontSize: 34, variant: 'secondary' } as const;
    const y = foot - 74;
    this.buttons = {
      retry: button(this, cx, y - 112, this.t('versus.rematch'), () => this.again(), { width: 590, height: 112, fontSize: 46 }),
      menu: button(this, quick || cpu ? cx - 150 : cx, y, this.t('duel.menu'), () => this.leave(), { ...small, width: quick || cpu ? 290 : 590 }),
      ...(quick || cpu ? { fresh: button(this, cx + 150, y, this.t(quick ? 'versus.newFoe' : 'race.levels'), () => this.fresh(), { ...small, width: 290 }) } : {}),
    };
    this.card!.add(Object.values(this.buttons));
    this.refreshWish();
  }

  /** The rematch as both see it: asked for, waited for, or nobody there any more. */
  private refreshWish(): void {
    const b = this.buttons.retry;
    if (this.phase !== 'result' || !b || !this.net) return;
    const race = this.vs.table.race;
    const { me } = this.vs;
    const gone = !race || race.gone || this.vs.over?.left !== null;
    const asked = race?.again[me] ?? false;
    const wants = !gone && !asked && (race?.again[me === 0 ? 1 : 0] ?? false);
    b.setLabel(this.t(gone ? 'versus.gone' : asked ? 'versus.rematchWait' : 'versus.rematch')).setEnabled(!gone && !asked);
    if (gone || asked) b.setLook(PALETTE.deep, 0xffffff);
    if (wants === (this.wish !== null)) return;
    this.wish?.destroy();
    this.wish = null;
    if (!wants) return;
    this.wish = newTag(this, b.x, b.y - 68, this.t('versus.rematchAsk'));
    this.card!.add(this.wish);
    this.oyun.audio.playPreset(SFX.chime, { pitch: 2 });
    this.oyun.platform.haptic('light');
    if (!this.oyun.reducedMotion) this.juice.pop(b, 1.07, 260);
  }

  private again(): void {
    this.vs.table.race?.rematch();
  }

  /** Somebody else: the next one in line, or another level of the computer. */
  private fresh(): void {
    const { table } = this.vs;
    if (table.kind === 'quick') table.hunt();
    else table.go('cpu');
    this.goTo(SCENES.versus, { stay: true });
  }

  /** Out of the race: after it straight to the menu, before its end only when that is meant. */
  protected override leave(): void {
    if (this.phase === 'result') {
      this.vs.end();
      this.goTo(SCENES.menu);
      return;
    }
    if (this.question || this.phase === 'wait') return;
    if (this.talk?.tray) this.toggleTalk();
    const L = this.layout;
    const h = 400;
    const p = this.newCard(h);
    p.add([label(this, 0, -76, this.t('versus.giveUpAsk'), { size: 38, color: PALETTE.ink, wrap: 560 })]);
    const stay = button(this, L.cx, L.cy + 44, this.t('versus.stay'), () => this.closeQuestion(), { width: 560, height: 108, fontSize: 40 });
    const go = button(this, L.cx, L.cy + 44 + 108, this.t('versus.giveUp'), () => this.giveUp(), { width: 560, height: 88, fontSize: 34, variant: 'secondary' });
    this.card!.add([stay, go]);
    this.buttons = { start: stay, menu: go };
    this.question = this.card;
  }

  private closeQuestion(): void {
    if (!this.question) return;
    this.question.destroy();
    this.question = null;
    this.card = null;
    this.buttons = {};
    this.quit.setVisible(true);
    this.talk?.open.setVisible(true);
  }

  private giveUp(): void {
    this.oyun.platform.gameplayStop();
    this.vs.home('versus.youLeft');
    this.goTo(SCENES.versus, { stay: true });
  }

  protected override onPlatformPause(reason: PauseReason): void {
    // (the question already holds the computer's clock; after the end there is none)
    this.autoPause = !this.net && this.phase !== 'result' && !this.question;
    super.onPlatformPause(reason);
  }

  // ---------------------------------------------------------------- tests

  protected override testActions(): Record<string, (payload: unknown) => void> {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      ...super.testActions(),
      advance: (p) => {
        for (let left = typeof p === 'number' ? p : 1; left > 0 && (this.phase === 'card' || this.phase === 'play'); left -= 0.05) {
          this.step(0.05);
          if (this.phase === 'play') this.run(0.05);
          this.follow();
        }
      },
      say: (p) => this.say(Number(p)),
      quit: () => this.leave(),
    };
  }

  protected override testState() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const s = super.testState();
    const pos = (o: { x: number; y: number } | undefined) => (o ? { x: Math.round(o.x), y: Math.round(o.y) } : null);
    return {
      ...s,
      net: this.net,
      foe: this.vs.foe.s,
      names: this.names,
      lead: this.lead,
      outcome: this.outcome,
      strip: this.strip?.key ?? '',
      question: this.question !== null,
      until: Math.round((this.begins - this.now()) * 10) / 10,
      ui: { ...s.ui, fresh: pos(this.buttons.fresh), say: pos(this.talk?.open) },
    };
  }
}
