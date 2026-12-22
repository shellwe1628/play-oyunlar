import { button, cssColor, iconButton, label, OyunScene, panel, progressBar, tabs, toast, type Button, type IconButton, type Tabs, STORE_BUILD } from '@oyun/core';
import type { PauseReason } from '@oyun/core/pure';
import Phaser from 'phaser';
import { badgeKey } from '../art/badges';
import { calmShake, countTo, fillBar, Motes } from '../fx/Motion';
import { Particles } from '../fx/Particles';
import { gameOnline, openOnline } from '../online';
import { backgroundAware, session } from '../session';
import { SFX } from '../sfx';
import { ACHIEVEMENTS, at, EXPEDITION, FOSSIL_BY_ID, LAYERS, RANKS, TIERS } from '../sim/data';
import type { DigSim } from '../sim/dig';
import { shade } from '../art/fossils';
import { fossilKey, FRAME, PALETTE, ROCK } from '../textures';
import { SCENES } from './keys';
import { duration, questText } from './progress';
import { bed, big, COLUMN, fitText, fossilName, FrameBand, lang, mult, oddsText, onPaper, page, tick } from './ui';

/** The map unit this page is drawn on (a layer index: trench clay). */
const GROUND = 10;

type Tab = 'ladder' | 'records' | 'goals';

/** Whole numbers as players read them: 1,000 / 1.000 (never 1.00K for a goal count). */
function count(scene: OyunScene, n: number): string {
  return n < 1e6 ? Math.floor(n).toLocaleString(lang(scene) === 'tr' ? 'tr-TR' : 'en-US') : big(scene, n);
}
const TABS: readonly Tab[] = ['ladder', 'records', 'goals'];
/** Where the page starts under the header and its tabs, and the footer's height. */
const TOP = 222;
const FOOT = 140;
const ROW_H = 82;
const GOAL_H = 98;

/**
 * Your own progress, never anyone else's: the rank ladder with the score breakdown, the records
 * board of your bests, the goals list, and the expedition. Test actions: tab {name}, expedition,
 * confirm, cancel, back, online, scroll {px}.
 */
export class RanksScene extends OyunScene {
  protected override autoPause = true;
  private sim!: DigSim;
  private tab: Tab = 'ladder';
  private body!: Phaser.GameObjects.Container;
  private tabBar!: Tabs;
  private backButton!: Button;
  private onlineButton!: IconButton;
  private expButton!: Button;
  private confirm: { box: Phaser.GameObjects.Container; go: Button; cancel: Button } | null = null;
  /** The page slides under the header and footer bands. */
  private scroll = { y: 0, max: 0 };
  private fx!: Particles;
  private bodyKey = '';
  private motes!: Motes;
  /** Counts, fills and pulses of the page on show: cancelled when the page is redrawn. */
  private bodyTweens: (Phaser.Tweens.Tween | null)[] = [];
  /** Score and bar fill the ladder card last showed (a live update continues from them). */
  private scoreShown = 0;
  private barShown = 0;

  constructor() {
    super(SCENES.ranks);
  }

  create(data?: { tab?: Tab }): void {
    const ses = session(this.oyun);
    this.sim = ses.sim;
    this.tab = data?.tab ?? 'ladder';
    this.confirm = null;
    this.bodyKey = '';
    this.scroll = { y: 0, max: 0 };
    this.fx = new Particles(this, 90, 990);
    this.bodyTweens = [];
    this.scoreShown = 0;
    this.barShown = 0;
    calmShake(this);
    const L = this.layout;
    page(this, this.t('ranks.title'), GROUND).head.setVisible(false);
    this.motes = new Motes(this, { x: L.left + 10, y: L.top + 120, w: L.right - L.left - 20, h: L.bottom - L.top - 250, count: 12, colors: [0xffffff, PALETTE.gold], alpha: 0.35, scale: [0.2, 0.45], rise: -10 });
    // header with the tabs, and footer: opaque bands over the page, which scrolls under them
    new FrameBand(this, 0, L.top + TOP - 10, 'bottom', GROUND).setDepth(100);
    new FrameBand(this, L.bottom - FOOT, L.height - L.bottom + FOOT, 'top', GROUND).setDepth(100);
    // Online ranking (Google Play Games): the shared panel from @oyun/core/online.
    this.onlineButton = iconButton(this, L.right - 64, L.top + 58, 'globe', () => openOnline(this.oyun), 88).setDepth(102);
    void gameOnline(this.oyun).sync();
    this.tabBar = tabs(this, L.cx, L.top + 160, TABS.map((id) => this.t(id === 'ladder' ? 'ranks.tabRank' : id === 'records' ? 'ranks.tabRecords' : 'ranks.tabGoals')), TABS.indexOf(this.tab), (i) => this.showTab(at(TABS, i)), { width: L.right - L.left - 40, fontSize: 32 });
    this.tabBar.setDepth(102);
    this.body = this.add.container(0, 0);
    this.backButton = button(this, L.cx - 170, L.bottom - 70, this.t('museum.back'), () => this.goTo(SCENES.dig), { width: 300, height: 104, fontSize: 42, variant: 'secondary' }).setDepth(102);
    this.expButton = button(this, L.cx + 170, L.bottom - 70, this.t('exp.title'), () => this.openConfirm(), { width: 320, height: 104, fontSize: 38 }).setDepth(102);
    if (!this.sim.canExpedition) this.expButton.setLook(PALETTE.paperLine, PALETTE.inkSoft);
    if (this.sim.canExpedition) this.tweens.add({ targets: this.expButton, scale: 1.05, yoyo: true, repeat: -1, duration: 650 });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (!p.isDown || this.confirm) return;
      this.scrollBy(p.prevPosition.y - p.position.y);
    });
    this.input.on(Phaser.Input.Events.POINTER_WHEEL, (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.scrollBy(dy));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => ses.flush());
    this.drawBody(true);
  }

  override update(_t: number, delta: number): void {
    const dt = Math.min(delta, 250) / 1000;
    this.fx.update(dt);
    this.motes.update(dt);
    if (this.confirm) return;
    // the dig goes on while you read: finds and events wait for the dig screen
    const ses = session(this.oyun);
    const r = this.sim.tick(dt);
    for (const f of r.finds) ses.queueFind(f);
    ses.queueEvents(r.events);
    if (r.finds.length || r.events.length) this.drawBody();
    ses.autosave();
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

  private selectTab(id: Tab): void {
    if (!this.confirm) this.tabBar.pick(TABS.indexOf(id));
  }

  private showTab(id: Tab): void {
    this.tab = id;
    this.scroll.y = 0;
    this.drawBody(true);
  }

  private drawBody(force = false): void {
    const key = `${this.tab}|${this.sim.score.total}|${this.sim.quests.length}|${this.sim.records.rare.length}`;
    if (!force && key === this.bodyKey) return;
    this.bodyKey = key;
    for (const tw of this.bodyTweens) tw?.remove();
    this.bodyTweens = [];
    this.body.removeAll(true);
    if (force) {
      this.scoreShown = 0;
      this.barShown = 0;
    }
    const end = this.tab === 'ladder' ? this.drawLadder(force) : this.tab === 'records' ? this.drawRecords() : this.drawGoals();
    this.scroll.max = Math.max(0, end + 24 - (this.layout.bottom - FOOT));
    this.scrollBy(0);
    if (force) {
      // the page slides in, its parts one after another
      this.body.list.forEach((o, i) => {
        const t = o as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.Alpha;
        if (typeof t.setAlpha !== 'function') return;
        // (beds lie on each other: they appear from the top down, none of them moves)
        t.setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, delay: Math.min(260, i * 6), duration: 160, ease: 'Cubic.easeOut' });
      });
    }
  }

  // ------------------------------------------------------------------ ladder

  private drawLadder(fresh: boolean): number {
    const L = this.layout;
    const s = this.sim;
    const score = s.score;
    const rank = s.rank;
    const r = at(RANKS, rank);
    const next = RANKS[rank + 1];
    const top = L.top + TOP;
    const motion = !this.oyun.reducedMotion;
    // where you stand: badge, name, score, the way to the next rank, and what the score is made of
    const x0 = L.left + 210;
    const w0 = L.right - 28 - x0;
    const card = this.add.graphics();
    card.fillStyle(PALETTE.paper, 1).fillRect(0, top, L.width, 326);
    card.fillStyle(PALETTE.paperDark, 1).fillRect(0, top + 200, L.width, 126);
    const badge = this.add.image(L.left + 108, top + 100, badgeKey(this, rank)).setScale(0.95);
    if (motion && fresh) {
      badge.setScale(0.3).setAngle(-25);
      this.bodyTweens.push(this.tweens.add({ targets: badge, scale: 0.95, angle: 0, delay: 120, duration: 420, ease: 'Back.easeOut' }));
    }
    const name = fitText(label(this, x0, top + 42, this.t(`rank.${r.id}`), { size: 42, color: PALETTE.ink, display: true }).setOrigin(0, 0.5), w0);
    const sc = fitText(label(this, x0, top + 88, this.t('ranks.score', { n: big(this, score.total) }), { size: 30, color: PALETTE.ink }).setOrigin(0, 0.5), w0);
    const bar = progressBar(this, x0 + w0 / 2, top + 126, w0, 22, { color: onPaper(r.color), background: PALETTE.paperLine });
    const lo = r.score;
    const fill = next ? (score.total - lo) / (next.score - lo) : 1;
    bar.setValue(Math.min(this.barShown, fill));
    this.bodyTweens.push(
      fillBar(this, bar, fill, 520, fresh ? 160 : 0),
      countTo(this, Math.min(this.scoreShown, score.total), score.total, 520, (v) => {
        if (sc.active) fitText(sc.setText(this.t('ranks.score', { n: big(this, Math.round(v)) })), w0);
      }, 16, fresh ? 160 : 0),
    );
    this.scoreShown = score.total;
    this.barShown = fill;
    const nextText = fitText(label(this, x0, top + 164, next ? this.t('ranks.next', { n: big(this, next.score - score.total), name: this.t(`rank.${next.id}`) }) : this.t('ranks.top'), { size: 25, color: PALETTE.inkSoft }).setOrigin(0, 0.5), w0);
    this.body.add([card, badge, name, sc, bar, nextText]);
    const parts: [string, number][] = [
      ['score.species', score.species],
      ['score.grades', score.grades],
      ['score.sets', score.sets],
      ['score.depth', score.depth],
      ['score.relics', score.relics],
      ['score.expeditions', score.expeditions],
    ];
    // a small table: names left, numbers right
    const colW = (L.right - L.left - 56 - 40) / 2;
    parts.forEach(([k, v], i) => {
      const x = L.left + 28 + (i % 2) * (colW + 40);
      const y = top + 226 + Math.floor(i / 2) * 37;
      const n = label(this, x + colW, y, big(this, v), { size: 26, color: PALETTE.ink }).setOrigin(1, 0.5);
      const t = label(this, x, y, this.t(k), { size: 25, color: PALETTE.inkSoft }).setOrigin(0, 0.5);
      this.body.add([fitText(t, colW - n.width - 12), n]);
    });

    // the whole ladder, highest first: beds lying on each other, the ones above you still dark
    const listTop = top + 326;
    RANKS.forEach((rk, i) => {
      const y = listTop + (RANKS.length - 1 - i) * ROW_H;
      const mid = y + ROW_H / 2;
      const mine = i === rank;
      const reached = i <= rank;
      const g = this.add.graphics();
      const dark = shade(ROCK, i % 2 ? -0.62 : -0.55);
      bed(this, g, y, ROW_H, i, reached ? shade(rk.color, -0.35) : shade(dark, -0.25), mine ? { face: PALETTE.yellow } : reached ? {} : { face: dark });
      const icon = this.add.image(L.left + COLUMN / 2, mid, badgeKey(this, i)).setScale(0.42);
      if (!reached) icon.setAlpha(0.55);
      const right = L.right - 28;
      const pts = label(this, right, mid, big(this, rk.score), { size: 28, color: reached ? PALETTE.ink : PALETTE.mist }).setOrigin(1, 0.5);
      const x = L.left + COLUMN + 22;
      const n = label(this, x, mid, this.t(`rank.${rk.id}`), { size: mine ? 32 : 31, color: reached ? PALETTE.ink : 0xffffff, display: mine }).setOrigin(0, 0.5);
      fitText(n, right - x - (mine ? 230 : 130));
      this.body.add([g, icon, n, pts]);
      if (mine) this.body.add(label(this, right - pts.width - 18, mid, this.t('ranks.you'), { size: 24, color: PALETTE.ink }).setOrigin(1, 0.5));
    });
    const end = listTop + RANKS.length * ROW_H;
    const rule = label(this, L.cx, end + 20, this.t('ranks.rule'), { size: 25, color: PALETTE.mist, wrap: L.width - 70 }).setOrigin(0.5, 0);
    this.body.add(rule);
    return end + 20 + rule.height;
  }

  // ------------------------------------------------------------------ records

  private drawRecords(): number {
    const L = this.layout;
    const s = this.sim;
    let y = L.top + TOP + 40;
    const head = (key: 'rec.rare' | 'rec.sets' | 'rec.expedition'): void => {
      this.body.add(label(this, L.left + 30, y, this.t(key), { size: 34, color: 0xffffff, display: true }).setOrigin(0, 0.5));
      y += 40;
    };
    const none = (): void => {
      this.body.add(label(this, L.left + 30, y + 10, this.t('rec.none'), { size: 27, color: PALETTE.mist }).setOrigin(0, 0.5));
      y += 44;
    };
    head('rec.rare');
    const rare = s.records.rare;
    if (rare.length === 0) none();
    const dateFmt = new Intl.DateTimeFormat(lang(this) === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    rare.forEach((rec, i) => {
      const f = FOSSIL_BY_ID.get(rec.id);
      if (!f) return;
      const tier = at(TIERS, f.tier);
      const g = this.add.graphics();
      const mid = y + 41;
      bed(this, g, y, 82, i, shade(tier.color, -0.15));
      const icon = this.add.image(L.left + COLUMN / 2, mid, fossilKey(f.id)).setScale(0.36);
      const x = L.left + COLUMN + 22;
      const right = L.right - 28;
      const n = label(this, x, mid - 16, fossilName(this, f), { size: 30, color: PALETTE.ink }).setOrigin(0, 0.5);
      fitText(n, right - x - 190);
      const o = label(this, x, mid + 18, oddsText(this, f.odds), { size: 26, color: f.tier === 0 ? PALETTE.inkSoft : onPaper(tier.color) }).setOrigin(0, 0.5);
      const d = label(this, right, mid, rec.at > 0 ? dateFmt.format(new Date(rec.at)) : this.t('rec.noDate'), { size: 25, color: PALETTE.inkSoft }).setOrigin(1, 0.5);
      this.body.add([g, icon, n, o, d]);
      y += 82;
    });
    y += 46;
    head('rec.sets');
    const sets = Object.entries(s.records.sets).sort((a, b) => a[1] - b[1]);
    if (sets.length === 0) none();
    const line = (left: string, right: string, i: number, column: number): void => {
      const g = this.add.graphics();
      bed(this, g, y, 62, i, column);
      const v = label(this, L.right - 28, y + 31, right, { size: 28, color: PALETTE.ink }).setOrigin(1, 0.5);
      const a = label(this, L.left + COLUMN + 22, y + 31, left, { size: 29, color: PALETTE.ink }).setOrigin(0, 0.5);
      fitText(a, L.width - COLUMN - 70 - v.width);
      this.body.add([g, a, v]);
      y += 62;
    };
    sets.slice(0, 5).forEach(([layer, secs], i) => line(this.t(`layer.${at(LAYERS, Number(layer)).id}`), duration(this, secs), i, at(FRAME, Number(layer))));
    y += 46;
    head('rec.expedition');
    if (s.bestExpedition > 0) line(this.t('exp.badge', { n: s.expeditions + 1 }), duration(this, s.bestExpedition), 0, PALETTE.deep);
    else none();
    return y;
  }

  // ------------------------------------------------------------------ goals

  private drawGoals(): number {
    const L = this.layout;
    const s = this.sim;
    const top = L.top + TOP;
    const x = L.left + COLUMN + 22;
    const right = L.right - 28;
    // unfinished first (closest to done on top), then the earned ones
    const rows = [...ACHIEVEMENTS].sort((a, b) => {
      const da = s.quests.includes(a.id) ? 1 : 0;
      const db = s.quests.includes(b.id) ? 1 : 0;
      if (da !== db) return da - db;
      return s.questProgress(b) / b.target - s.questProgress(a) / a.target;
    });
    rows.forEach((a, i) => {
      const y = top + i * GOAL_H;
      const done = s.quests.includes(a.id);
      const g = this.add.graphics();
      const p = Math.min(a.target, s.questProgress(a));
      bed(this, g, y, GOAL_H, i, PALETTE.mint, { fill: p / a.target });
      const mid = y + GOAL_H / 2;
      this.body.add(g);
      if (done) tick(g, L.left + COLUMN / 2, mid, 1.4);
      else this.body.add(fitText(label(this, L.left + COLUMN / 2, mid, `${Math.floor((100 * p) / a.target)}%`, { size: 26, color: 0xffffff, display: true }), COLUMN - 14));
      const reward = fitText(label(this, right, mid, done ? this.t('quest.done') : `+${big(this, a.reward * s.blockDust(s.unlocked))}`, { size: done ? 25 : 30, color: done ? PALETTE.luckInk : PALETTE.ink, display: !done }).setOrigin(1, 0.5), 150);
      this.body.add(reward);
      if (!done) this.body.add(this.add.image(right - reward.displayWidth - 22, mid, 'ico-dust').setScale(0.82));
      const room = right - x - reward.displayWidth - (done ? 16 : 56);
      this.body.add([
        fitText(label(this, x, mid - 17, questText(this, a), { size: 31, color: PALETTE.ink }).setOrigin(0, 0.5), room),
        fitText(label(this, x, mid + 20, this.t('ch.count', { a: count(this, p), b: count(this, a.target) }), { size: 24, color: PALETTE.inkSoft }).setOrigin(0, 0.5), room),
      ]);
    });
    return top + rows.length * GOAL_H;
  }

  /** The page moves as one; the header and footer bands cover what leaves the window. */
  private scrollBy(dy: number): void {
    const sc = this.scroll;
    sc.y = Phaser.Math.Clamp(sc.y + dy, 0, sc.max);
    this.body.setY(-sc.y);
  }

  // ------------------------------------------------------------------ expedition

  private openConfirm(): void {
    if (this.confirm) return;
    if (!this.sim.canExpedition) {
      toast(this, this.t('exp.locked', { name: this.t(`layer.${at(LAYERS, EXPEDITION.needLayer).id}`) }), { position: Math.round(this.layout.bottom - 190) });
      return;
    }
    const L = this.layout;
    const s = this.sim;
    const box = this.add.container(0, 0).setDepth(950);
    const shade = this.add.rectangle(L.cx, L.height / 2, L.width + 40, L.height + 40, 0x000000, 0.8).setInteractive();
    shade.setAlpha(0);
    this.tweens.add({ targets: shade, alpha: 1, duration: 180 });
    const texts: Phaser.GameObjects.Text[] = [];
    const now = s.expeditionMult;
    const after = 1 + EXPEDITION.power * (s.expeditions + 1);
    const lines: [string, number, number][] = [
      [this.t('exp.title'), 52, PALETTE.ink],
      [this.t('exp.keep'), 28, PALETTE.luckInk],
      [this.t('exp.reset'), 28, PALETTE.inkSoft],
      [this.t('exp.gain', { a: mult(this, now), b: mult(this, after) }), 30, PALETTE.dustInk],
      [this.t('exp.harder', { n: s.expeditions + 2, h: mult(this, 1 + EXPEDITION.hard * (s.expeditions + 1)) }), 28, PALETTE.ink],
    ];
    for (const [text, size, color] of lines) texts.push(label(this, 0, 0, text, { size, color, wrap: L.width - 140 }).setOrigin(0.5, 0));
    // the card grows with its text; the buttons sit under the last line
    const textH = texts.reduce((a, t) => a + t.height + 22, 0);
    const cardH = 50 + textH + 230;
    const cardY = L.cy - 20;
    const card = panel(this, L.cx, cardY, L.width - 60, cardH);
    let y = -cardH / 2 + 50;
    for (const t of texts) {
      t.setY(y);
      card.add(t);
      y += t.height + 22;
    }
    const go = button(this, L.cx, cardY + y + 60, this.t('exp.go'), () => this.startExpedition(), { width: 460, height: 100 });
    const cancel = button(this, L.cx, cardY + y + 170, this.t('exp.cancel'), () => this.closeConfirm(), { width: 360, height: 88, fontSize: 34, variant: 'secondary' });
    box.add([shade, card, go, cancel]);
    this.juice.pop(card, 0.5, 300);
    this.oyun.audio.playPreset(SFX.flip);
    this.confirm = { box, go, cancel };
  }

  private closeConfirm(): void {
    const c = this.confirm;
    if (!c) return;
    this.confirm = null;
    // out of the way at once for input, then a quick fade
    for (const o of c.box.list) if (o.input) o.disableInteractive();
    this.tweens.add({ targets: c.box, alpha: 0, duration: 140, onComplete: () => c.box.destroy() });
  }

  /** The descent: the world drops away through every stratum, then a new, deeper Topsoil. */
  private startExpedition(): void {
    const s = this.sim;
    if (!s.expedition()) return;
    const ses = session(this.oyun);
    ses.queueEvents(s.lastEvents);
    ses.flush();
    this.oyun.platform.track('expedition', { count: s.expeditions, score: s.score.total });
    this.closeConfirm();
    const L = this.layout;
    const g = this.add.graphics().setDepth(1000);
    const h = L.height;
    LAYERS.forEach((layer, i) => {
      for (let k = 0; k < 3; k++) g.fillStyle(at(layer.bands, k + 1), 1).fillRect(-20, (i * 3 + k) * (h / 6), L.width + 40, h / 6 + 2);
    });
    g.setY(h);
    this.oyun.audio.playPreset(SFX.rankUp);
    this.oyun.platform.haptic('heavy');
    this.tweens.add({
      targets: g,
      y: -((LAYERS.length * 3) / 6) * h,
      duration: 1600,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        this.add.rectangle(L.cx, L.height / 2, L.width + 40, L.height + 40, PALETTE.night, 1).setDepth(999);
        const title = label(this, L.cx, L.cy, this.t('exp.started', { n: s.expeditions, s: s.expeditions + 1 }), { size: 52, color: 0xf2bd45, wrap: L.width - 80 }).setDepth(1001);
        title.setStroke(cssColor(PALETTE.shadow), 10);
        this.juice.pop(title, 0.3, 400);
        for (let k = 0; k < 6; k++) this.fx.emit(L.left + 60 + k * 120, L.top + 60, 8, { texture: k % 2 ? 'spark' : 'chip', tint: [0xf2bd45, 0xf0445f, 0x3d8bf0, 0x4fbf6a][k % 4], speed: [120, 380], angle: Math.PI / 2, spread: 1.6, gravity: 500, life: [1.6, 2.4], scale: [0.6, 1.1], spin: 8, fadeTail: 0.4 });
        this.oyun.platform.haptic('success');
        this.time.delayedCall(1600, () => this.goTo(SCENES.dig));
      },
    });
  }

  protected override testState() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const s = this.sim;
    return {
      tab: this.tab,
      score: s.score.total,
      rank: s.rank,
      rankId: at(RANKS, s.rank).id,
      ranks: RANKS.length,
      records: s.records.rare.length,
      goals: ACHIEVEMENTS.length,
      goalsDone: s.quests.length,
      canExpedition: s.canExpedition,
      confirm: this.confirm !== null,
      expeditions: s.expeditions,
      scroll: { y: Math.round(this.scroll.y), max: Math.round(this.scroll.max) },
      ui: {
        back: { x: Math.round(this.backButton.x), y: Math.round(this.backButton.y) },
        expedition: { x: Math.round(this.expButton.x), y: Math.round(this.expButton.y) },
      },
    };
  }

  protected override testActions() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      tab: (p: unknown) => this.selectTab(TABS.includes(p as Tab) ? (p as Tab) : 'ladder'),
      expedition: () => this.expButton.fire(),
      confirm: () => this.confirm?.go.fire(),
      cancel: () => this.confirm?.cancel.fire(),
      back: () => this.backButton.fire(),
      online: () => this.onlineButton.fire(),
      scroll: (p: unknown) => this.scrollBy(typeof p === 'number' ? p : 200),
    };
  }
}
