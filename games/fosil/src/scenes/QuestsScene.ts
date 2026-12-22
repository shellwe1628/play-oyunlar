import { button, cssColor, label, OyunScene, STORE_BUILD, type Button } from '@oyun/core';
import type { PauseReason } from '@oyun/core/pure';
import Phaser from 'phaser';
import { Motes } from '../fx/Motion';
import { backgroundAware, session } from '../session';
import { bonusOpen, CHALLENGE_BY_ID, CHALLENGE_RULES, slotDone, type ChallengePeriod, type ChallengeSlot } from '../sim/challenges';
import type { DigSim } from '../sim/dig';
import { PALETTE } from '../textures';
import { SCENES } from './keys';
import { challengeText, today } from './progress';
import { bed, deposit, big, COLUMN, fitText, FrameBand, page, tick } from './ui';

/** The map unit this page is drawn on (a layer index: fired clay). */
const GROUND = 2;

/** Height of the page at scale 1: two headings, six goals, two chests. */
const PLAN_H = 2 * (60 + 3 * 108 + 108);

/** "5 h 12 min" until the local time `next`. */
function until(scene: OyunScene, next: Date): string {
  const min = Math.max(1, Math.ceil((next.getTime() - Date.now()) / 60_000));
  if (min >= 24 * 60) return scene.t('ch.d', { d: Math.floor(min / 1440), h: Math.floor((min % 1440) / 60) });
  return min >= 60 ? scene.t('ch.h', { h: Math.floor(min / 60), m: min % 60 }) : scene.t('ch.m', { m: min });
}

/**
 * Daily and weekly quests (sim/challenges.ts): three goals a day, three a week, each with its
 * progress bar and a Claim button once done, and a chest for finishing all three. The dig goes on
 * while you read (as on the Ranks screen). Test actions: back, claim {id}, bonus {period}.
 */
export class QuestsScene extends OyunScene {
  protected override autoPause = true;
  private sim!: DigSim;
  private body: Phaser.GameObjects.Container | null = null;
  private backButton!: Button;
  private motes!: Motes;
  private claimButtons = new Map<string, Button>();
  private redrawAt = 0;
  private shownKey = '';

  constructor() {
    super(SCENES.quests);
  }

  create(): void {
    const ses = session(this.oyun);
    this.sim = ses.sim;
    this.sim.refreshChallenges(today());
    this.body = null;
    this.shownKey = '';
    this.claimButtons = new Map();
    const L = this.layout;
    page(this, this.t('ch.title'), GROUND);
    this.motes = new Motes(this, { x: L.left + 10, y: L.top + 120, w: L.right - L.left - 20, h: L.bottom - L.top - 250, count: 10, colors: [0xffffff, PALETTE.gold], alpha: 0.35, scale: [0.2, 0.45], rise: -10 });
    new FrameBand(this, L.bottom - 140, L.height - L.bottom + 140, 'top', GROUND).setDepth(100);
    this.backButton = button(this, L.cx, L.bottom - 70, this.t('ch.back'), () => this.goTo(SCENES.menu), { width: 320, height: 104, fontSize: 42, variant: 'secondary' }).setDepth(101);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => ses.flush());
    this.draw();
  }

  override update(_t: number, delta: number): void {
    const dt = Math.min(delta, 250) / 1000;
    this.motes.update(dt);
    // the dig goes on while you read: finds and events wait for the dig screen
    const ses = session(this.oyun);
    const r = this.sim.tick(dt);
    for (const f of r.finds) ses.queueFind(f);
    ses.queueEvents(r.events);
    if (this.time.now >= this.redrawAt) {
      this.redrawAt = this.time.now + 1000;
      this.sim.refreshChallenges(today());
      this.draw();
    }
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

  /** Rebuild the page when something on it changed (progress, a claim, a new day). */
  private draw(): void {
    const c = this.sim.challenges;
    const now = new Date();
    const key = JSON.stringify([c.daily, c.weekly, c.dayBonus, c.weekBonus, now.getHours(), now.getMinutes()]);
    if (key === this.shownKey) return;
    const first = this.shownKey === '';
    this.shownKey = key;
    this.body?.destroy(true);
    this.claimButtons.clear();
    const L = this.layout;
    const body = this.add.container(0, 0);
    this.body = body;
    // vertical rhythm scaled to the screen between the header and the Back button
    const top = L.top + 146;
    const bottom = L.bottom - 188; // the total stands under the second chest, above the footer band
    const k = Math.min(1.15, (bottom - top) / PLAN_H);
    let y = top;
    const day = today();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - ((day + 3) % 7)));
    for (const period of ['day', 'week'] as const) {
      const list = period === 'day' ? c.daily : c.weekly;
      const head = label(this, L.left + 30, y + 22 * k, this.t(period === 'day' ? 'ch.daily' : 'ch.weekly'), { size: 34, color: 0xffffff, display: true }).setOrigin(0, 0.5);
      fitText(head, 380);
      const left = label(this, L.right - 30, y + 22 * k, this.t('ch.resetsIn', { t: until(this, period === 'day' ? tomorrow : monday) }), { size: 24, color: PALETTE.mist }).setOrigin(1, 0.5);
      fitText(left, 260);
      body.add([head, left]);
      y += 60 * k;
      list.forEach((slot, i) => this.card(body, slot, period, y + i * 108 * k, 108 * k, i));
      y += list.length * 108 * k;
      this.chest(body, period, y, 76 * k);
      y += 108 * k;
    }
    const total = label(this, L.cx, L.bottom - 172, this.t('ch.total', { n: c.total }), { size: 22, color: PALETTE.mist });
    body.add(total);
    if (first) deposit(this, body, top);
  }

  /** One quest is a bed; its colour column fills from below as the quest goes on. */
  private card(body: Phaser.GameObjects.Container, slot: ChallengeSlot, period: ChallengePeriod, y: number, h: number, i: number): void {
    const def = CHALLENGE_BY_ID.get(slot.id);
    if (!def) return;
    const L = this.layout;
    const done = slotDone(slot);
    const ready = done && !slot.claimed;
    const g = this.add.graphics().setData('row', y);
    bed(this, body, y, h, i, PALETTE.mint, { fill: Math.min(1, slot.progress / def.target), ...(ready ? { face: PALETTE.yellow } : {}) });
    body.add(g);
    const cx = L.left + COLUMN / 2;
    const mid = y + h / 2;
    if (slot.claimed) tick(g, cx, mid, 1.5);
    else body.add(fitText(label(this, cx, mid, ready ? '!' : `${Math.floor((100 * slot.progress) / def.target)}%`, { size: ready ? 48 : 28, color: 0xffffff, display: true }), COLUMN - 14));
    const x = L.left + COLUMN + 22;
    const right = L.right - 24;
    const textW = right - x - 190;
    const goal = label(this, x, y + h * 0.34, challengeText(this, def), { size: 32, color: slot.claimed ? PALETTE.inkSoft : PALETTE.ink }).setOrigin(0, 0.5);
    fitText(goal, textW);
    const n = label(this, x, y + h * 0.7, slot.claimed ? this.t('ch.claimed') : this.t('ch.count', { a: big(this, slot.progress), b: big(this, def.target) }), { size: 24, color: slot.claimed ? PALETTE.luckInk : PALETTE.inkSoft }).setOrigin(0, 0.5);
    body.add([goal, fitText(n, textW)]);
    if (slot.claimed) return;
    const dust = def.reward * this.sim.blockDust(this.sim.unlocked);
    const boost = period === 'week' ? this.t('ch.boost', { m: Math.round(CHALLENGE_RULES.weekBoost / 60) }) : '';
    if (ready) {
      const btn = button(this, right - 82, mid - 2, this.t('ch.claim'), () => this.claim(slot.id), { width: 164, height: Math.min(80, h - 20), fontSize: 34, variant: 'secondary' });
      this.tweens.add({ targets: btn, scale: 1.05, yoyo: true, repeat: -1, duration: 600, ease: 'Sine.easeInOut' });
      this.claimButtons.set(slot.id, btn);
      body.add(btn);
      n.setText(`+${big(this, dust)} ${this.t('ch.dust')}${boost ? `, ${boost}` : ''}`).setColor(cssColor(PALETTE.ink));
      fitText(n, textW);
      return;
    }
    this.reward(body, right, boost ? y + h * 0.34 : mid, dust);
    if (boost) body.add(fitText(label(this, right, y + h * 0.7, boost, { size: 24, color: PALETTE.luckInk }).setOrigin(1, 0.5), 180));
  }

  /** Dust as its icon and a number, set right. */
  private reward(body: Phaser.GameObjects.Container, right: number, y: number, dust: number): void {
    const t = fitText(label(this, right, y, `+${big(this, dust)}`, { size: 30, color: PALETTE.ink, display: true }).setOrigin(1, 0.5), 140);
    body.add([t, this.add.image(right - t.displayWidth - 22, y, 'ico-dust').setScale(0.82)]);
  }

  private chest(body: Phaser.GameObjects.Container, period: ChallengePeriod, y: number, h: number): void {
    const c = this.sim.challenges;
    const L = this.layout;
    const open = bonusOpen(c, period);
    const taken = period === 'day' ? c.dayBonus : c.weekBonus;
    const b = period === 'day' ? CHALLENGE_RULES.dayBonus : CHALLENGE_RULES.weekBonus;
    const g = this.add.graphics().setData('row', y);
    const lit = open && !taken;
    bed(this, body, y, h, 1, 0x7a4a22, { face: lit ? PALETTE.yellow : PALETTE.paperLine });
    // the chest stands in the column
    const cx = L.left + COLUMN / 2;
    const cy = y + h / 2 + 2;
    g.fillStyle(0x4c2c12, 1).fillRect(cx - 27, cy - 12, 54, 30);
    g.fillStyle(0xc07a2a, 1).fillPoints([[-27, -12], [-22, -25], [22, -25], [27, -12]].map(([px, py]) => new Phaser.Math.Vector2(cx + (px ?? 0), cy + (py ?? 0))), true);
    g.fillStyle(0xf2cf7a, 1).fillRect(cx - 5, cy - 14, 10, 13);
    body.add(g);
    const x = L.left + COLUMN + 22;
    const right = L.right - 24;
    const dust = b.reward * this.sim.blockDust(this.sim.unlocked);
    const mid = y + h / 2;
    const name = label(this, x, mid, taken ? this.t('ch.bonusTaken') : this.t(period === 'day' ? 'ch.bonusDay' : 'ch.bonusWeek'), { size: 28, color: taken ? PALETTE.luckInk : PALETTE.ink }).setOrigin(0, 0.5);
    body.add(fitText(name, right - x - 330));
    if (taken) return;
    if (lit) {
      const btn = button(this, right - 82, mid - 2, this.t('ch.bonusOpen'), () => this.bonus(period), { width: 164, height: Math.min(68, h - 8), fontSize: 34, variant: 'secondary' });
      this.tweens.add({ targets: btn, scale: 1.05, yoyo: true, repeat: -1, duration: 550, ease: 'Sine.easeInOut' });
      this.claimButtons.set(`bonus-${period}`, btn);
      body.add(btn);
      return;
    }
    const boost = fitText(label(this, right, mid, this.t('ch.boost', { m: Math.round(b.boost / 60) }), { size: 24, color: PALETTE.luckInk }).setOrigin(1, 0.5), 150);
    body.add(boost);
    this.reward(body, right - boost.displayWidth - 18, mid, dust);
  }

  private claim(id: string): void {
    const r = this.sim.claimChallenge(id);
    if (!r) return;
    this.celebrate(r.dust, r.boost);
  }

  private bonus(period: ChallengePeriod): void {
    const r = this.sim.claimChallengeBonus(period);
    if (!r) return;
    this.celebrate(r.dust, r.boost);
  }

  private celebrate(dust: number, boost: number): void {
    const L = this.layout;
    this.oyun.platform.haptic('success');
    this.oyun.audio.play('coin');
    session(this.oyun).flush();
    const text = boost > 0 ? this.t('ch.gotBoost', { n: big(this, dust), m: Math.round(boost / 60) }) : this.t('ch.got', { n: big(this, dust) });
    const t = label(this, L.cx, L.cy, text, { size: 44, color: PALETTE.gold }).setDepth(900);
    t.setStroke(cssColor(PALETTE.shadow), 8);
    fitText(t, L.width - 80);
    this.tweens.add({ targets: t, y: L.cy - 120, alpha: 0, delay: 700, duration: 700, ease: 'Cubic.easeIn', onComplete: () => t.destroy() });
    if (!this.oyun.reducedMotion) this.cameras.main.flash(160, 255, 220, 140);
    this.shownKey = '';
    this.draw();
  }

  protected override testActions(): Record<string, (payload: unknown) => void> {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      ...super.testActions(),
      back: () => this.backButton.fire(),
      claim: (p) => this.claimButtons.get(String((p as { id?: string } | null)?.id ?? ''))?.fire(),
      bonus: (p) => this.claimButtons.get(`bonus-${String((p as { period?: string } | null)?.period ?? 'day')}`)?.fire(),
    };
  }

  protected override testState() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const c = this.sim.challenges;
    return {
      daily: c.daily.map((s) => ({ ...s })),
      weekly: c.weekly.map((s) => ({ ...s })),
      dayBonus: c.dayBonus,
      weekBonus: c.weekBonus,
      dust: Math.floor(this.sim.dust),
    };
  }
}
