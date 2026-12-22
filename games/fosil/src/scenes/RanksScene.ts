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
import { fossilKey, PALETTE } from '../textures';
import { SCENES } from './keys';
import { duration, questText } from './progress';
import { big, cardRow, fitText, fossilName, frameBand, lang, mult, oddsText, onPaper, page } from './ui';

type Tab = 'ladder' | 'records' | 'goals';

/** Whole numbers as players read them: 1,000 / 1.000 (never 1.00K for a goal count). */
function count(scene: OyunScene, n: number): string {
  return n < 1e6 ? Math.floor(n).toLocaleString(lang(scene) === 'tr' ? 'tr-TR' : 'en-US') : big(scene, n);
}
const TABS: readonly Tab[] = ['ladder', 'records', 'goals'];
/** Where the page starts under the header and its tabs, and the footer's height. */
const TOP = 222;
const FOOT = 140;
const ROW_H = 84;
const GOAL_H = 104;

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
    page(this, this.t('ranks.title'));
    this.motes = new Motes(this, { x: L.left + 10, y: L.top + 120, w: L.right - L.left - 20, h: L.bottom - L.top - 250, count: 12, colors: [0xffffff, PALETTE.gold], alpha: 0.35, scale: [0.2, 0.45], rise: -10 });
    // header with the tabs, and footer: opaque bands over the page, which scrolls under them
    frameBand(this, 0, L.top + TOP - 10, 'bottom').setDepth(100);
    frameBand(this, L.bottom - FOOT, L.height - L.bottom + FOOT, 'top').setDepth(100);
    // Online ranking (Google Play Games): the shared panel from @oyun/core/online.
    this.onlineButton = iconButton(this, L.right - 64, L.top + 58, 'globe', () => openOnline(this.oyun), 88).setDepth(102);
    void gameOnline(this.oyun).sync();
    this.tabBar = tabs(this, L.cx, L.top + 160, TABS.map((id) => this.t(id === 'ladder' ? 'ranks.tabRank' : id === 'records' ? 'ranks.tabRecords' : 'ranks.tabGoals')), TABS.indexOf(this.tab), (i) => this.showTab(at(TABS, i)), { width: L.right - L.left - 40, fontSize: 32 });
    this.tabBar.setDepth(102);
    this.body = this.add.container(0, 0);
    this.backButton = button(this, L.cx - 170, L.bottom - 70, this.t('museum.back'), () => this.goTo(SCENES.dig), { width: 300, height: 104, fontSize: 42, variant: 'secondary' }).setDepth(102);
    this.expButton = button(this, L.cx + 170, L.bottom - 70, this.t('exp.title'), () => this.openConfirm(), { width: 320, height: 104, fontSize: 38 }).setDepth(102);
    if (!this.sim.canExpedition) this.expButton.setLook(PALETTE.teal, PALETTE.mist);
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
    const end = this.tab === 'ladder' ? this.drawLadder(force) : this.tab === 'records' ? this.drawRecords() : this.drawGoals(force);
    this.scroll.max = Math.max(0, end + 24 - (this.layout.bottom - FOOT));
    this.scrollBy(0);
    if (force) {
      // the page slides in, its parts one after another
      this.body.list.forEach((o, i) => {
        const t = o as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.Alpha;
        if (typeof t.setAlpha !== 'function') return;
        const y = t.y;
        t.setAlpha(0).setY(y + 24);
        this.tweens.add({ targets: t, alpha: 1, y, delay: Math.min(400, i * 12), duration: 220, ease: 'Cubic.easeOut' });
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
    const top = L.top + TOP + 16;
    // your card: badge, name, score, progress to the next rank, and what the score is made of
    const card = panel(this, L.cx, top + 150, L.width - 40, 300);
    this.body.add(card);
    // your badge sits in its own light and lands with a pop; the score counts up and the bar fills
    const motion = !this.oyun.reducedMotion;
    const halo = this.add.image(-L.width / 2 + 120, -60, 'glow').setTint(r.color).setScale(1.9).setAlpha(0.5);
    const badge = this.add.image(-L.width / 2 + 120, -60, badgeKey(this, rank)).setScale(0.95);
    card.add([halo, badge]);
    if (motion) {
      this.bodyTweens.push(this.tweens.add({ targets: halo, alpha: 0.8, scale: 2.2, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
      if (fresh) {
        badge.setScale(0.3).setAngle(-25);
        this.bodyTweens.push(this.tweens.add({ targets: badge, scale: 0.95, angle: 0, delay: 120, duration: 420, ease: 'Back.easeOut' }));
      }
    }
    const name = label(this, -L.width / 2 + 220, -100, this.t(`rank.${r.id}`), { size: 40, color: onPaper(r.color) }).setOrigin(0, 0.5);
    fitText(name, L.width - 280);
    const sc = label(this, -L.width / 2 + 220, -52, this.t('ranks.score', { n: big(this, score.total) }), { size: 30, color: PALETTE.ink }).setOrigin(0, 0.5);
    fitText(sc, L.width - 280);
    card.add([name, sc]);
    const barW = L.width - 300;
    const bar = progressBar(this, -L.width / 2 + 220 + barW / 2, -10, barW, 26, { color: r.color, background: PALETTE.paperLine });
    const lo = r.score;
    const fill = next ? (score.total - lo) / (next.score - lo) : 1;
    bar.setValue(Math.min(this.barShown, fill));
    card.add(bar);
    this.bodyTweens.push(
      fillBar(this, bar, fill, 520, fresh ? 160 : 0),
      countTo(this, Math.min(this.scoreShown, score.total), score.total, 520, (v) => {
        if (sc.active) fitText(sc.setText(this.t('ranks.score', { n: big(this, Math.round(v)) })), L.width - 280);
      }, 16, fresh ? 160 : 0),
    );
    this.scoreShown = score.total;
    this.barShown = fill;
    const nextText = label(this, -L.width / 2 + 220, 24, next ? this.t('ranks.next', { n: big(this, next.score - score.total), name: this.t(`rank.${next.id}`) }) : this.t('ranks.top'), { size: 24, color: PALETTE.inkSoft }).setOrigin(0, 0.5);
    fitText(nextText, barW);
    card.add(nextText);
    const parts: [string, number][] = [
      ['score.species', score.species],
      ['score.grades', score.grades],
      ['score.sets', score.sets],
      ['score.depth', score.depth],
      ['score.relics', score.relics],
      ['score.expeditions', score.expeditions],
    ];
    parts.forEach(([k, v], i) => {
      const x = -L.width / 2 + 40 + (i % 2) * ((L.width - 80) / 2);
      const y = 66 + Math.floor(i / 2) * 30; // the third row stays inside the card
      const t = label(this, x, y, `${this.t(k)}  ${big(this, v)}`, { size: 24, color: PALETTE.ink }).setOrigin(0, 0.5);
      fitText(t, (L.width - 100) / 2);
      card.add(t);
    });

    // the whole ladder, highest first
    const listTop = top + 330;
    const x = L.left + 20;
    const w = L.right - L.left - 40;
    RANKS.forEach((rk, i) => {
      const y = listTop + (RANKS.length - 1 - i) * ROW_H;
      const mid = y + (ROW_H - 12) / 2;
      const mine = i === rank;
      const reached = i <= rank;
      const g = this.add.graphics();
      if (reached) cardRow(g, x, y, w, ROW_H - 12, PALETTE.paper, mine ? rk.color : null, 20);
      else g.fillStyle(PALETTE.shadow, 0.28).fillRoundedRect(x, y, w, ROW_H - 12, 20);
      const icon = this.add.image(x + 48, mid, badgeKey(this, i)).setScale(0.44);
      if (!reached) icon.setAlpha(0.5);
      const n = label(this, x + 96, mid, this.t(`rank.${rk.id}`), { size: 30, color: mine ? onPaper(rk.color) : reached ? PALETTE.ink : 0xffffff }).setOrigin(0, 0.5);
      fitText(n, w - 330);
      const pts = label(this, x + w - 24, mid, big(this, rk.score), { size: 28, color: reached ? PALETTE.inkSoft : PALETTE.mist }).setOrigin(1, 0.5);
      this.body.add([g, icon, n, pts]);
      if (mine) {
        const you = label(this, x + w - 130, mid, this.t('ranks.you'), { size: 24, color: 0xffffff }).setOrigin(1, 0.5);
        you.setBackgroundColor(cssColor(PALETTE.coral)).setPadding(12, 4, 12, 4);
        this.body.add(you);
        // (your rung breathes, so the eye finds it in the ladder)
        if (motion) this.bodyTweens.push(this.tweens.add({ targets: you, scale: 1.08, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
      }
    });
    const end = listTop + RANKS.length * ROW_H;
    const rule = label(this, L.cx, end + 8, this.t('ranks.rule'), { size: 24, color: PALETTE.mist, wrap: w - 20 }).setOrigin(0.5, 0);
    this.body.add(rule);
    return end + 8 + rule.height;
  }

  // ------------------------------------------------------------------ records

  private drawRecords(): number {
    const L = this.layout;
    const s = this.sim;
    let y = L.top + TOP + 40;
    const head = (key: 'rec.rare' | 'rec.sets' | 'rec.expedition'): void => {
      this.body.add(label(this, L.left + 30, y, this.t(key), { size: 34, color: 0xffffff }).setOrigin(0, 0.5));
      y += 64;
    };
    const none = (): void => {
      this.body.add(label(this, L.left + 40, y, this.t('rec.none'), { size: 26, color: PALETTE.mist }).setOrigin(0, 0.5));
      y += 44;
    };
    head('rec.rare');
    const rare = s.records.rare;
    if (rare.length === 0) none();
    const dateFmt = new Intl.DateTimeFormat(lang(this) === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    for (const rec of rare) {
      const f = FOSSIL_BY_ID.get(rec.id);
      if (!f) continue;
      const tier = at(TIERS, f.tier);
      const g = this.add.graphics();
      cardRow(g, L.left + 20, y - 36, L.right - L.left - 40, 72, PALETTE.paper, tier.color, 18);
      const icon = this.add.image(L.left + 64, y, fossilKey(f.id)).setScale(0.34);
      const n = label(this, L.left + 110, y - 14, fossilName(this, f), { size: 28, color: PALETTE.ink }).setOrigin(0, 0.5);
      fitText(n, L.width - 360);
      const o = label(this, L.left + 110, y + 16, oddsText(this, f.odds), { size: 25, color: f.tier === 0 ? PALETTE.inkSoft : onPaper(tier.color) }).setOrigin(0, 0.5);
      const d = label(this, L.right - 36, y, rec.at > 0 ? dateFmt.format(new Date(rec.at)) : this.t('rec.noDate'), { size: 24, color: PALETTE.inkSoft }).setOrigin(1, 0.5);
      this.body.add([g, icon, n, o, d]);
      y += 88;
    }
    y += 10;
    head('rec.sets');
    const sets = Object.entries(s.records.sets).sort((a, b) => a[1] - b[1]);
    if (sets.length === 0) none();
    const line = (left: string, right: string): void => {
      const g = this.add.graphics();
      cardRow(g, L.left + 20, y - 28, L.right - L.left - 40, 56, PALETTE.paper, null, 16);
      const a = label(this, L.left + 44, y, left, { size: 27, color: PALETTE.ink }).setOrigin(0, 0.5);
      const b = label(this, L.right - 44, y, right, { size: 27, color: PALETTE.luckInk }).setOrigin(1, 0.5);
      fitText(a, L.width - 130 - b.width);
      this.body.add([g, a, b]);
      y += 70;
    };
    for (const [layer, secs] of sets.slice(0, 5)) line(this.t(`layer.${at(LAYERS, Number(layer)).id}`), duration(this, secs));
    y += 10;
    head('rec.expedition');
    if (s.bestExpedition > 0) line(this.t('exp.badge', { n: s.expeditions + 1 }), duration(this, s.bestExpedition));
    else none();
    return y;
  }

  // ------------------------------------------------------------------ goals

  private drawGoals(fresh: boolean): number {
    const L = this.layout;
    const s = this.sim;
    const top = L.top + TOP + 14;
    const x = L.left + 20;
    const w = L.right - L.left - 40;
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
      cardRow(g, x, y, w, GOAL_H - 14, done ? 0xd9efe2 : PALETTE.paper, null, 20);
      const reward = label(this, x + w - 22, y + 28, done ? `✓ ${this.t('quest.done')}` : this.t('quest.reward', { n: big(this, a.reward * s.blockDust(s.unlocked)) }), { size: 26, color: done ? PALETTE.luckInk : PALETTE.dustInk }).setOrigin(1, 0.5);
      fitText(reward, 200);
      const t = label(this, x + 22, y + 28, questText(this, a), { size: 29, color: PALETTE.ink }).setOrigin(0, 0.5);
      fitText(t, w - 64 - reward.displayWidth);
      const p = Math.min(a.target, s.questProgress(a));
      const barW = w - 200;
      const bar = progressBar(this, x + 22 + barW / 2, y + 64, barW, 20, { color: PALETTE.mint, background: PALETTE.paperLine });
      // the rows on screen fill their bars one after another; the rest are simply set
      if (fresh && i < 11) {
        bar.setValue(0);
        this.bodyTweens.push(fillBar(this, bar, p / a.target, 420, 140 + i * 40));
      } else bar.setValue(p / a.target);
      const pt = fitText(label(this, x + w - 22, y + 64, `${count(this, p)}/${count(this, a.target)}`, { size: 23, color: PALETTE.inkSoft }).setOrigin(1, 0.5), 150);
      this.body.add([g, t, reward, bar, pt]);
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
        const title = label(this, L.cx, L.cy, this.t('exp.started', { n: s.expeditions, s: s.expeditions + 1 }), { size: 52, color: 0xffd23f, wrap: L.width - 80 }).setDepth(1001);
        title.setStroke(cssColor(PALETTE.shadow), 10);
        this.juice.pop(title, 0.3, 400);
        for (let k = 0; k < 6; k++) this.fx.emit(L.left + 60 + k * 120, L.top + 60, 8, { texture: k % 2 ? 'spark' : 'chip', tint: [0xffd23f, 0xf0445f, 0x3d8bf0, 0x4fbf6a][k % 4], speed: [120, 380], angle: Math.PI / 2, spread: 1.6, gravity: 500, life: [1.6, 2.4], scale: [0.6, 1.1], spin: 8, fadeTail: 0.4 });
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
