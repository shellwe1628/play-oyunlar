/**
 * A live race inside the game scene: two sparks in the same shaft at the same moment. The scene
 * flies the player's own run as always; this object holds everything between the two players: the
 * race clock that starts every round, the rival in the shaft, the countdown, the names and the gap
 * in the HUD, the sheets after a round and after the race, and the words they call out.
 *
 * A race pays nothing: no gems, records, quests or ghosts come from it, and both fly with the same
 * power-ups (sim/versus.ts). Over the line nothing here can stop the clock, so there is no pause.
 */
import type { OyunScene } from '@oyun/core';
import { NET } from '@oyun/core/net';
import { playerName } from '@oyun/core/names';
import { RACES } from '@oyun/core/race';
import type Phaser from 'phaser';
import { Bunting } from '../render/Bunting';
import { ResultCard, RoundCard, type Round } from '../render/DuelCard';
import { medal, nameBanner, Pips, SIDE_COLOR, Speech, WordTray } from '../render/duelArt';
import { Fuse } from '../render/fuse';
import type { GhostFrame } from '../render/GhostView';
import { piece } from '../render/material';
import { burnOver, isCalm } from '../render/menuFx';
import { gapColor, RivalView } from '../render/RivalView';
import { sparksOf } from '../render/sparks';
import { lineOver, PX_PER_M } from '../sim/dare';
import type { LiveFoe } from '../sim/foe';
import type { RunSim } from '../sim/run';
import { SPARK_Y } from '../sim/twist';
import { heightM, screenX } from '../sim/versus';
import { HEAT, PALETTE } from '../textures';
import { bigText, fitText, inkText, TextPress } from '../ui';
import { versus, type News, type Side, type Versus } from '../versus';

/** What the race needs of the scene that flies the run. */
export interface DuelHost {
  readonly sim: RunSim;
  readonly flying: boolean;
  /** The app came back to a run that waits for a finger. */
  readonly waiting: boolean;
  /** A new shaft, the spark waiting at its foot. */
  shaft(seed: number): void;
  /** The climb begins; `time` on the performance.now() clock. */
  launch(time: number): void;
  /** The round is decided while this spark still flies: it stops where it is. */
  halt(): void;
  carryOn(): void;
  hud(on: boolean): void;
  exitButton(on: boolean): void;
  banner(text: string, sub: string, color: number, size?: number): void;
  cheer(): void;
  /** Back to the lobby; `hunt`: straight on to the next rival. */
  lobby(hunt: boolean): void;
}

type RoundNews = Extract<News, { k: 'round' }>;
type OverNews = Extract<News, { k: 'over' }>;

const NEED = RACES.kivilcim.need;
/** ms from the moment a round is decided to its sheet: the crash or the pass is seen first. */
const LET_SEE = 950;
/** s before the start at which the sheet makes room for the next shaft. */
const COUNT_IN = 3.5;
/** A run that waits for a finger after the app came back goes on by itself after this (ms). */
const WAIT_MOST = 2500;
/** m: closer than this the two are level; an overtaking counts from here on. */
const LEVEL = 8;

export class Duel {
  private readonly v: Versus;
  private readonly view: RivalView;
  /** The height the player crashed at: what the rival has to pass. */
  private readonly mark: Bunting;
  private readonly names: [string, string];
  private stage: 'intro' | 'run' | 'decided' | 'card' | 'result' = 'intro';
  private round: RoundNews | null = null;
  private next: RoundNews | null = null;
  private end: OverNews | null = null;
  private rounds: Round[] = [];
  private wins: [number, number] = [0, 0];
  private foe: LiveFoe | null = null;
  private decidedAt = 0;
  private swapping = false;
  private card: RoundCard | null = null;
  private result: ResultCard | null = null;
  private resultKey = '';
  private marked = false;
  /** who is in front, once it was clear: 1 me, -1 the rival */
  private front = 0;
  private passAt = -1e9;
  private gap = 0;
  private gapShown = NaN;
  private waitedFrom = 0;
  private readonly calm: boolean;
  private left = false;

  // the HUD's second row
  private readonly pips: [Pips, Pips];
  private readonly gapText: Phaser.GameObjects.Text;
  private readonly status: Phaser.GameObjects.Container;
  private readonly statusText: Phaser.GameObjects.Text;
  private readonly speech: Record<Side, Speech>;
  private readonly tray: WordTray;
  private leaveSheet: Phaser.GameObjects.Container | null = null;
  private leaveKeys: [TextPress, TextPress] | null = null;

  // the countdown
  private intro: { root: Phaser.GameObjects.Container; me: Phaser.GameObjects.Container; foe: Phaser.GameObjects.Container; medal: Phaser.GameObjects.Container; title: Phaser.GameObjects.Text; fuse: Fuse; from: number } | null = null;
  private readonly digit: Phaser.GameObjects.Text;
  private count = 0;

  constructor(
    private readonly scene: OyunScene,
    private readonly host: DuelHost,
    under: Phaser.GameObjects.Container,
    hud: Phaser.GameObjects.Container,
  ) {
    const L = scene.layout;
    this.v = versus(scene.oyun);
    this.calm = isCalm(scene);
    const tr = scene.oyun.lang === 'tr';
    this.names = [playerName(this.v.table.card, tr), this.v.foeCard ? playerName(this.v.foeCard, tr) : ''];
    this.mark = new Bunting(scene, under, 'own');
    this.view = new RivalView(scene, under, hud);

    // Names left and right of the gap, the rounds won under them.
    const y = L.top + 130;
    const side = (i: 0 | 1): Pips => {
      const x = i === 0 ? L.left + 26 : L.right - 26;
      const name = fitText(bigText(scene, x, y, this.names[i], 29, SIDE_COLOR[i === 0 ? 'me' : 'foe']).setOrigin(i, 0.5), L.width / 2 - 128, 29);
      const pips = new Pips(scene, i === 0 ? x + 32 : x - 32, y + 36, NEED, i === 0 ? 'me' : 'foe', 26);
      hud.add([name, pips]);
      return pips;
    };
    this.pips = [side(0), side(1)];
    this.gapText = inkText(scene, L.cx, y - 1, '', 32, HEAT.text);
    hud.add([piece(scene, L.cx, y, 172, 56, 'paper'), this.gapText]);
    this.statusText = inkText(scene, 0, -1, '', 28, HEAT.text);
    this.status = scene.add.container(L.cx, 0, [piece(scene, 0, 0, 520, 54, 'paper'), this.statusText]).setDepth(215).setVisible(false);
    this.digit = bigText(scene, L.cx, SPARK_Y - 190, '', 190, PALETTE.gold, true).setDepth(214).setVisible(false);
    this.speech = { me: new Speech(scene, L.left + 146, L.top + 236, 'me', 230), foe: new Speech(scene, L.right - 146, L.top + 236, 'foe', 230) };
    this.tray = new WordTray(scene, (e) => {
      this.v.table.race?.emote(e);
      this.speech.me.say(scene.t(`versus.word.${e}`));
    }, 225);
  }

  /** The shaft to begin with: the round that opened this scene is waiting in the news. */
  get seed(): number {
    const first = this.v.news.find((n) => n.k === 'round');
    return first?.seed ?? 0;
  }

  /** 1 for the first round. */
  get number(): number {
    return (this.round?.n ?? 0) + 1;
  }

  get net(): boolean {
    return this.v.net;
  }

  /** The computer waits; people do not. After the race there is nothing to pause either. */
  get pausable(): boolean {
    return !this.net && this.stage !== 'result';
  }

  // ───────────────────────────────────────────────────────────── the clock

  /** Every frame before the run moves. `dt`: seconds since the last one. */
  frame(now: number, dt: number): void {
    if (this.left) return;
    const { host } = this;
    if (host.waiting) {
      this.waitedFrom ||= now;
      if (this.net && now - this.waitedFrom > WAIT_MOST) host.carryOn();
    } else this.waitedFrom = 0;
    if (this.net || !host.waiting) this.v.table.race?.tick(dt);
    this.read();
    if (this.left) return;
    // (the race ended before this scene was there)
    if (!this.v.table.race) return this.quit(false);
    const clock = this.v.now();
    this.tray.update(now);

    if (this.stage === 'decided' && now - this.decidedAt >= LET_SEE) this.open();
    if (this.next && !this.swapping && (this.next.n === 0 || this.next.start - clock < COUNT_IN)) this.begin(this.next, clock);
    if (this.stage === 'intro' && this.round && !this.swapping) this.countIn(this.round.start - clock, now);
    if (this.result) {
      this.result.update(dt);
      this.tellResult();
    }
    this.tellLine();
  }

  /** Every frame after the run has moved: where this phone is, and the gap. */
  after(now: number, dt: number): void {
    if (this.left || this.stage !== 'run') return;
    const { sim } = this.host;
    const race = this.v.table.race;
    race?.report({ s: heightM(sim.y), x: screenX(sim.x), e: !sim.alive });
    if (!this.foe) return;
    // (samples come in fits: the number between two living climbers is smoothed, the end is exact)
    const raw = (sim.y - this.foe.height(this.v.now(), sim.speed)) / PX_PER_M;
    const both = sim.alive && !this.foe.over;
    this.gap += (raw - this.gap) * (both ? Math.min(1, dt * 4) : 1);
    const gap = Math.round(this.gap);
    const shown = Math.abs(gap) < LEVEL ? 0 : gap;
    if (shown !== this.gapShown) {
      this.gapShown = shown;
      const m = this.scene.t('hud.height', { n: Math.abs(shown) });
      fitText(this.gapText.setText(shown === 0 ? this.scene.t('duel.even') : `${shown > 0 ? '+' : '−'}${m}`), 136, 32);
      const c = gapColor(shown);
      this.gapText.setColor(`#${c.toString(16).padStart(6, '0')}`);
    }
    const front = Math.abs(gap) < LEVEL ? this.front : Math.sign(gap);
    if (front === this.front) return;
    const first = this.front === 0;
    this.front = front;
    if (first || !sim.alive || this.foe.over || now - this.passAt < 2200) return;
    this.passAt = now;
    this.host.banner(this.scene.t(front > 0 ? 'duel.passed' : 'duel.overtaken'), '', gapColor(front), 54);
    this.scene.oyun.audio.play(front > 0 ? 'win' : 'pop', { volume: 0.5 });
    this.scene.oyun.platform.haptic('light');
  }

  /** The rival's picture; true while the view should follow it (the player is out). */
  draw(f: GhostFrame, below: number, above: number, to: (x: number, y: number) => { x: number; y: number }): void {
    const { foe } = this;
    if (!foe) return;
    foe.update(this.v.now(), f.dt);
    const live = this.stage === 'run' || this.stage === 'decided';
    const { sim } = this.host;
    // (nobody to make room for once the player is out)
    if (this.view.update(foe, { ...f, x: sim.alive ? f.x : -1e6, live, at: foe.shown }, below, above, to)) {
      this.scene.oyun.audio.play('hit', { volume: 0.5 });
      this.scene.oyun.platform.haptic('medium');
      const ahead = this.stage === 'run' && sim.y < lineOver(foe.metres);
      if (sim.alive) this.host.banner(this.scene.t('duel.foeOut'), ahead ? this.scene.t('duel.foeOutHint', { n: foe.metres }) : '', HEAT.gold, 58);
    }
    if (foe.over && sim.y >= lineOver(foe.metres)) this.view.pass(f.now);
    if (this.marked && foe.shown >= this.mark.y) this.mark.pass(f.now);
    this.mark.update(f.track, f.y - below, f.y + above, f.now, f.upright);
  }

  /** Height the view looks at once the player is out: it goes over to the rival. */
  watch(ry: number, dt: number): number {
    const { foe } = this;
    if (!foe || (this.stage !== 'run' && this.stage !== 'decided')) return ry;
    const to = Math.max(0, foe.shown);
    if (this.calm && Math.abs(to - ry) > 300) return to;
    return ry + (to - ry) * Math.min(1, dt * 5);
  }

  /** The player's own spark hit something. */
  crashed(): void {
    const m = heightM(this.host.sim.y);
    this.marked = true;
    this.mark.hang(lineOver(m), this.scene.t('duel.mark'), this.scene.t('hud.height', { n: m }));
  }

  /** The pieces of the crash have flown: while the rival is still on, say what it takes. */
  mourned(): void {
    if (this.stage !== 'run' || this.foe?.over) return;
    this.host.banner(this.scene.t('duel.youOut', { n: heightM(this.host.sim.y) }), this.scene.t('duel.youOutHint'), SIDE_COLOR.foe, 54);
    if (this.net) this.tray.show(true);
  }

  // ───────────────────────────────────────────────────────────── what the race says

  private read(): void {
    const { news } = this.v;
    while (news.length) {
      const n = news.shift()!;
      if (n.k === 'round') {
        this.next = n;
        if (n.n === 0) {
          this.end = null;
          this.rounds = [];
          this.wins = [0, 0];
        }
      } else if (n.k === 'scored') {
        this.rounds.push({ score: n.score, winner: n.winner });
        this.wins = n.wins;
        this.decide();
      } else if (n.k === 'over') {
        this.end = n;
        if (this.stage !== 'decided') this.decide();
      } else if (n.k === 'emote') this.speech[n.side].say(this.scene.t(`versus.word.${n.e % NET.emotes}`));
      else {
        this.quit(false);
        return;
      }
    }
  }

  private decide(): void {
    this.stage = 'decided';
    this.decidedAt = performance.now();
    this.closeIntro();
    this.closeLeave();
    if (this.host.flying || this.host.waiting) this.host.halt();
  }

  /** The sheet after a round, or after the race. */
  private open(): void {
    const { scene, end } = this;
    if (!end) {
      const last = this.rounds[this.rounds.length - 1];
      // back from the background with the next start near: straight to it
      if (!last || (this.next && this.next.start - this.v.now() < COUNT_IN + 0.6)) return;
      this.stage = 'card';
      this.card = new RoundCard(scene, last, this.names, this.wins, NEED);
      this.pips.forEach((p, i) => p.set(this.wins[i as 0 | 1]));
      this.sound(last.winner);
      if (this.net) this.tray.show(true);
      return;
    }
    this.stage = 'result';
    this.host.hud(false);
    this.host.exitButton(false);
    this.resultKey = '';
    const { table } = this.v;
    this.result = new ResultCard(
      scene,
      { winner: end.winner, names: this.names, wins: this.wins, rounds: this.rounds, quick: this.net && table.kind === 'quick', foot: this.net ? 206 : 20 },
      {
        again: () => {
          if (this.canAgain) table.race?.rematch();
        },
        other: () => this.quit(true),
        menu: () => this.quit(false),
      },
    );
    for (const s of [this.speech.me, this.speech.foe]) s.move(this.result.underNames);
    this.tellResult();
    this.sound(end.winner);
    if (end.winner === 'me') this.host.cheer();
    if (this.net && !table.race?.gone && !end.left) this.tray.show(true);
  }

  private sound(winner: Side | null): void {
    this.scene.oyun.audio.play(winner === 'me' ? 'win' : winner ? 'lose' : 'pop', { volume: 0.8 });
    this.scene.oyun.platform.haptic(winner === 'me' ? 'success' : 'light');
  }

  private get canAgain(): boolean {
    const race = this.v.table.race;
    return race !== null && !race.gone && !this.end?.left && !race.again[race.me];
  }

  private tellResult(): void {
    const race = this.v.table.race;
    if (!race || !this.result) return;
    const mine = race.again[race.me];
    const theirs = race.again[race.me === 0 ? 1 : 0];
    // (whoever gives up goes to the lobby at once and never sees this: my own seat left is a line that was gone too long)
    const key = this.end?.left === 'foe' ? 'foeLeft' : this.end?.left ? 'dropped' : race.gone ? 'gone' : mine ? 'rematchWait' : theirs ? 'rematchAsk' : '';
    const id = `${key}:${this.canAgain}`;
    if (id === this.resultKey) return;
    this.resultKey = id;
    if (race.gone || this.end?.left) this.tray.show(false);
    this.result.tell(key ? this.scene.t(`versus.${key}`) : '', this.canAgain ? 'yes' : key === 'rematchWait' ? 'asked' : 'no', key === 'rematchAsk');
  }

  /** A line that is down, mine or theirs, said where it covers nothing. */
  private tellLine(): void {
    const race = this.v.table.race;
    const key = !this.net || !race || this.stage === 'result' ? '' : !race.up ? 'versus.lineLost' : race.foe && !race.foe.here ? 'versus.away' : '';
    this.status.setVisible(key !== '');
    if (!key) return;
    const L = this.scene.layout;
    this.status.setY(this.stage === 'run' || this.stage === 'decided' ? L.top + 222 : SPARK_Y + 124);
    const text = this.scene.t(key);
    if (this.statusText.text !== text) fitText(this.statusText.setText(text), 470, 28);
  }

  // ───────────────────────────────────────────────────────────── the countdown

  private begin(r: RoundNews, clock: number): void {
    this.next = null;
    const swap = (): void => {
      this.swapping = false;
      this.card?.close();
      this.card = null;
      this.result?.close();
      this.result = null;
      this.tray.show(false);
      for (const s of [this.speech.me, this.speech.foe]) s.hush(this.scene.layout.top + 236);
      this.closeLeave();
      this.closeIntro();
      const first = this.round === null;
      this.round = r;
      this.foe = r.foe;
      this.front = 0;
      this.gap = 0;
      this.gapShown = NaN;
      this.marked = false;
      this.mark.hang(null);
      this.view.reset(this.names[1]);
      this.pips.forEach((p, i) => p.set(this.wins[i as 0 | 1]));
      if (!first) this.host.shaft(r.seed);
      this.stage = 'intro';
      this.count = 0;
      this.host.exitButton(true);
      this.openIntro(r.start - this.v.now());
    };
    // The first shaft is there already; and with the start at hand there is no time for a sheet.
    if (this.round === null || r.start - clock < 1) return swap();
    this.swapping = true;
    burnOver(this.scene, swap);
  }

  /** Two banners slam in, the VS lands between them, and a fuse burns down to the waiting spark. */
  private openIntro(left: number): void {
    if (left < 0.8) return;
    const { scene } = this;
    const L = scene.layout;
    const root = scene.add.container(0, 0).setDepth(212);
    const y0 = L.top + 214;
    const y1 = y0 + 252;
    const me = nameBanner(scene, 'me', this.names[0], NEED, this.wins[0]).setY(y0);
    const foe = nameBanner(scene, 'foe', this.names[1], NEED, this.wins[1]).setY(y1);
    const m = medal(scene, L.cx, (y0 + y1) / 2);
    const title = bigText(scene, L.cx, L.top + 72, scene.t('duel.round', { n: (this.round?.n ?? 0) + 1 }), 52, HEAT.gold, true);
    const top = y1 + 96;
    const fuse = new Fuse(scene, L.cx, top, SPARK_Y - 74 - top, 1.5).setAngle(90);
    root.add([fuse, me, foe, m, title]);
    this.intro = { root, me, foe, medal: m, title, fuse, from: Math.max(left, 0.1) };
    if (this.calm) return;
    const pool = sparksOf(scene);
    const tw = scene.tweens;
    me.x -= L.width + 100;
    foe.x += L.width + 100;
    tw.add({ targets: me, x: L.cx, duration: 260, delay: 60, ease: 'Back.easeOut' });
    tw.add({ targets: foe, x: L.cx, duration: 260, delay: 190, ease: 'Back.easeOut' });
    m.setScale(3.2).setAlpha(0);
    tw.add({
      targets: m,
      scale: 1,
      alpha: 1,
      delay: 440,
      duration: 190,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        if (!m.active) return;
        pool.burst(m.x, m.y, 40, { speed: 760, life: 0.6 });
        scene.juice.shake(0.3);
        scene.oyun.audio.play('hit', { volume: 0.7 });
        scene.oyun.platform.haptic('medium');
      },
    });
    title.setAlpha(0);
    tw.add({ targets: title, alpha: 1, delay: 620, duration: 200 });
    fuse.setAlpha(0);
    tw.add({ targets: fuse, alpha: 1, delay: 560, duration: 160 });
  }

  /** The intro leaves the way it came; the medal bursts. */
  private closeIntro(): void {
    const i = this.intro;
    this.digit.setVisible(false);
    if (!i) return;
    this.intro = null;
    const { scene } = this;
    const tw = scene.tweens;
    tw.killTweensOf([i.me, i.foe, i.medal, i.title, i.fuse]);
    if (this.calm) return void i.root.destroy();
    const W = scene.layout.width + 120;
    i.fuse.setVisible(false);
    tw.add({ targets: i.me, x: i.me.x - W, duration: 230, ease: 'Cubic.easeIn' });
    tw.add({ targets: i.foe, x: i.foe.x + W, duration: 230, ease: 'Cubic.easeIn' });
    tw.add({ targets: [i.medal, i.title], scale: 1.7, alpha: 0, duration: 180, ease: 'Cubic.easeOut' });
    tw.add({ targets: i.root, alpha: 1, duration: 260, onComplete: () => i.root.destroy() });
  }

  private countIn(left: number, now: number): void {
    const { scene } = this;
    if (left <= 0) {
      this.stage = 'run';
      this.closeIntro();
      this.host.hud(true);
      // (a phone that comes back late begins now, not in the past)
      this.host.launch(now - Math.min(100, -left * 1000));
      this.host.banner(scene.t('duel.go'), '', PALETTE.gold, 76);
      sparksOf(scene).burst(scene.layout.cx, SPARK_Y, 34, { speed: 720, life: 0.5 });
      scene.oyun.platform.haptic('medium');
      return;
    }
    this.intro?.fuse.set(1 - left / this.intro.from);
    const c = Math.ceil(left);
    if (c > 3 || c === this.count) return;
    this.count = c;
    this.digit.setText(`${c}`).setVisible(true).setAlpha(1).setScale(1);
    scene.oyun.audio.play('tap', { pitch: (3 - c) * 4 });
    scene.oyun.platform.haptic('light');
    scene.tweens.killTweensOf(this.digit);
    if (!this.calm) {
      this.digit.setScale(2);
      scene.tweens.add({ targets: this.digit, scale: 1, duration: 200, ease: 'Back.easeOut' });
    }
    scene.tweens.add({ targets: this.digit, alpha: 0, delay: 620, duration: 260 });
  }

  // ───────────────────────────────────────────────────────────── leaving

  /** Over the line giving up is asked for first, below the spark: the climb goes on meanwhile. */
  askLeave(): void {
    if (this.leaveSheet || this.stage === 'result') return;
    const { scene } = this;
    const L = scene.layout;
    const w = L.width - 48;
    const h = 232;
    const c = scene.add.container(L.cx, L.bottom - h / 2 - 18).setDepth(240);
    const text = fitText(inkText(scene, 0, -h / 2 + 62, scene.t('versus.giveUpAsk'), 34), w - 90, 34);
    const bw = (w - 84) / 2;
    const stay = new TextPress(scene, -bw / 2 - 8, 36, bw, 96, scene.t('versus.stay'), 38, true, () => this.closeLeave());
    const go = new TextPress(scene, bw / 2 + 8, 36, bw, 96, scene.t('versus.giveUp'), 38, false, () => this.quit(false));
    c.add([piece(scene, 0, 0, w, h, 'label'), text, stay, go]);
    this.leaveSheet = c;
    this.leaveKeys = [stay, go];
    this.tray.show(false);
    if (this.calm) return;
    const y = c.y;
    c.setY(y + h + 40);
    scene.tweens.add({ targets: c, y, duration: 220, ease: 'Back.easeOut' });
  }

  private closeLeave(): void {
    const c = this.leaveSheet;
    if (!c) return;
    const keys = this.leaveKeys!;
    this.leaveSheet = this.leaveKeys = null;
    c.setVisible(false);
    // (the key that was pressed is still in its own tap)
    this.scene.time.delayedCall(1, () => {
      this.scene.tweens.killTweensOf([c, ...keys]);
      c.destroy();
    });
  }

  private quit(hunt: boolean): void {
    if (this.left) return;
    this.left = true;
    this.v.leave(this.end === null);
    this.host.lobby(hunt);
  }

  /** Is this press for a button of the race (and not for the spark)? */
  isUi(x: number, y: number): boolean {
    if (this.stage === 'result') return true;
    if (this.leaveSheet && y > this.leaveSheet.y - 130) return true;
    return this.tray.shown && this.tray.keys.some((k) => k.hits(x, y));
  }

  // ───────────────────────────────────────────────────────────── test hook

  /** Plain values for the tests, with the middle of everything that can be pressed. */
  state() {
    const at = (o: Phaser.GameObjects.Container | null | undefined): { x: number; y: number } | null => {
      if (!o?.active) return null;
      const m = o.getWorldTransformMatrix();
      return { x: Math.round(m.tx), y: Math.round(m.ty) };
    };
    const { foe } = this;
    return {
      stage: this.swapping ? 'swap' : this.stage,
      net: this.net,
      round: this.round?.n ?? -1,
      count: this.count,
      startsIn: this.round ? Math.round((this.round.start - this.v.now()) * 100) / 100 : null,
      names: this.names,
      wins: this.wins,
      rounds: this.rounds.map((r) => ({ score: [...r.score], winner: r.winner })),
      foe: foe ? { m: foe.metres, y: Math.round(foe.shown), x: Math.round(foe.xAt(foe.shown)), over: foe.over, ...this.view.state } : null,
      gap: Number.isNaN(this.gapShown) ? null : this.gapShown,
      winner: this.end ? (this.end.winner ?? 'draw') : null,
      left: this.end?.left ?? null,
      note: this.resultKey,
      up: this.v.table.race?.up ?? false,
      buttons: { again: at(this.result?.again), other: at(this.result?.other), menu: at(this.result?.menu), stay: at(this.leaveKeys?.[0]), giveUp: at(this.leaveKeys?.[1]), words: this.tray.shown ? this.tray.keys.map((k) => at(k)) : [] },
    };
  }
}
