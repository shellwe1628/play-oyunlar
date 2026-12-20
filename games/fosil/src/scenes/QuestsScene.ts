import { button, label, OyunScene, progressBar, STORE_BUILD, type Button } from '@oyun/core';
import type { PauseReason } from '@oyun/core/pure';
import Phaser from 'phaser';
import { Motes } from '../fx/Motion';
import { backgroundAware, session } from '../session';
import { bonusOpen, CHALLENGE_BY_ID, CHALLENGE_RULES, slotDone, type ChallengePeriod, type ChallengeSlot } from '../sim/challenges';
import type { DigSim } from '../sim/dig';
import { PALETTE } from '../textures';
import { SCENES } from './keys';
import { challengeText, today } from './progress';
import { big, fitText } from './ui';

/** "5 h 12 min" until the local time `next`. */
function until(scene: OyunScene, next: Date): string {
  const min = Math.max(1, Math.ceil((next.getTime() - Date.now()) / 60_000));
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
    this.cameras.main.setBackgroundColor(0x241812);
    this.add.image(L.cx, L.top + 420, 'glow').setTint(0xd99a3e).setScale(9, 8).setAlpha(0.18);
    this.add.image(L.cx, L.height / 2, 'vignette').setDisplaySize(L.width + 8, L.height + 8).setTint(0x000000).setAlpha(0.55);
    this.motes = new Motes(this, { x: L.left + 10, y: L.top + 120, w: L.right - L.left - 20, h: L.bottom - L.top - 250, count: 10, colors: [PALETTE.ochreLight, 0xffffff], alpha: 0.45, texture: 'spark', scale: [0.2, 0.45], rise: -10, additive: true });
    const g = this.add.graphics();
    g.fillStyle(0x3a2618, 1).fillRect(0, 0, L.width, L.top + 112);
    label(this, L.cx, L.top + 58, this.t('ch.title'), { size: 58, color: PALETTE.ochreLight });
    this.backButton = button(this, L.cx, L.bottom - 70, this.t('ch.back'), () => this.goTo(SCENES.menu), { width: 320, height: 104, fontSize: 42, variant: 'secondary' });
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
    this.shownKey = key;
    this.body?.destroy(true);
    this.claimButtons.clear();
    const L = this.layout;
    const body = this.add.container(0, 0);
    this.body = body;
    // vertical rhythm scaled to the screen between the header and the Back button
    const top = L.top + 130;
    const bottom = L.bottom - 140;
    const k = Math.min(1.15, (bottom - top) / 900);
    let y = top;
    const day = today();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - ((day + 3) % 7)));
    for (const period of ['day', 'week'] as const) {
      const list = period === 'day' ? c.daily : c.weekly;
      const head = label(this, L.left + 30, y + 22 * k, this.t(period === 'day' ? 'ch.daily' : 'ch.weekly'), { size: 36, color: PALETTE.ochreLight }).setOrigin(0, 0.5);
      fitText(head, 380);
      const left = label(this, L.right - 30, y + 22 * k, this.t('ch.resetsIn', { t: until(this, period === 'day' ? tomorrow : monday) }), { size: 22, color: PALETTE.sand }).setOrigin(1, 0.5);
      fitText(left, 260);
      body.add([head, left]);
      y += 56 * k;
      for (const slot of list) {
        this.card(body, slot, period, y, 100 * k);
        y += 112 * k;
      }
      this.chest(body, period, y, 68 * k);
      y += 100 * k;
    }
    const total = label(this, L.cx, L.bottom - 150, this.t('ch.total', { n: c.total }), { size: 22, color: PALETTE.sand }).setAlpha(0.8);
    body.add(total);
  }

  private card(body: Phaser.GameObjects.Container, slot: ChallengeSlot, period: ChallengePeriod, y: number, h: number): void {
    const def = CHALLENGE_BY_ID.get(slot.id);
    if (!def) return;
    const L = this.layout;
    const w = L.right - L.left - 40;
    const x0 = L.left + 20;
    const done = slotDone(slot);
    const g = this.add.graphics();
    g.fillStyle(PALETTE.shadow, 0.5).fillRoundedRect(x0, y + 6, w, h, 22);
    g.fillStyle(slot.claimed ? 0x3d2c20 : done ? 0x6b4a22 : 0x4e3220, 1).fillRoundedRect(x0, y, w, h, 22);
    if (done && !slot.claimed) g.lineStyle(4, PALETTE.ochreLight, 1).strokeRoundedRect(x0 + 2, y + 2, w - 4, h - 4, 20);
    body.add(g);
    const textW = w - 230;
    const goal = label(this, x0 + 24, y + h * 0.3, challengeText(this, def), { size: 30, color: slot.claimed ? PALETTE.sand : 0xffffff }).setOrigin(0, 0.5);
    fitText(goal, textW);
    const bar = progressBar(this, x0 + 24 + (textW - 80) / 2, y + h * 0.68, textW - 80, 16, { color: done ? PALETTE.ochreLight : 0x9ac46a, background: 0x2c1b10, value: Math.min(1, slot.progress / def.target) });
    const n = label(this, x0 + 24 + textW - 70, y + h * 0.68, `${big(this, slot.progress)}/${big(this, def.target)}`, { size: 22, color: PALETTE.sand }).setOrigin(0, 0.5);
    fitText(n, 90);
    body.add([goal, bar, n]);
    const bx = x0 + w - 104;
    const dust = def.reward * this.sim.blockDust(this.sim.unlocked);
    const reward = period === 'week' ? this.t('ch.rewardBoost', { n: big(this, dust), m: Math.round(CHALLENGE_RULES.weekBoost / 60) }) : this.t('ch.reward', { n: big(this, dust) });
    if (done && !slot.claimed) {
      const btn = button(this, bx, y + h / 2, this.t('ch.claim'), () => this.claim(slot.id), { width: 170, height: Math.min(80, h - 16), fontSize: 34 });
      this.tweens.add({ targets: btn, scale: 1.06, yoyo: true, repeat: -1, duration: 600, ease: 'Sine.easeInOut' });
      this.claimButtons.set(slot.id, btn);
      body.add(btn);
      const r = label(this, x0 + 24, y + h * 0.68, reward, { size: 20, color: PALETTE.ochreLight }).setOrigin(0, 0.5);
      fitText(r, textW - 80);
      bar.setVisible(false);
      n.setVisible(false);
      body.add(r);
    } else {
      const r = label(this, bx, y + h / 2, slot.claimed ? `✓ ${this.t('ch.claimed')}` : reward, { size: 22, color: slot.claimed ? 0x9ac46a : PALETTE.sand, wrap: 190 });
      fitText(r, 196);
      body.add(r);
    }
  }

  private chest(body: Phaser.GameObjects.Container, period: ChallengePeriod, y: number, h: number): void {
    const c = this.sim.challenges;
    const L = this.layout;
    const w = L.right - L.left - 40;
    const x0 = L.left + 20;
    const open = bonusOpen(c, period);
    const taken = period === 'day' ? c.dayBonus : c.weekBonus;
    const b = period === 'day' ? CHALLENGE_RULES.dayBonus : CHALLENGE_RULES.weekBonus;
    const g = this.add.graphics();
    g.fillStyle(open ? 0x8a5a1c : 0x2c1b10, open ? 1 : 0.8).fillRoundedRect(x0, y, w, h, 18);
    g.lineStyle(3, PALETTE.ochre, open ? 1 : 0.4).strokeRoundedRect(x0, y, w, h, 18);
    // a little chest on the left
    const cx = x0 + 44;
    const cy = y + h / 2;
    g.fillStyle(0x7a4a22, 1).fillRoundedRect(cx - 24, cy - 12, 48, 30, 6);
    g.fillStyle(0xa8661c, 1).fillRoundedRect(cx - 24, cy - 22, 48, 14, 6);
    g.fillStyle(0xf2cf7a, 1).fillRect(cx - 4, cy - 10, 8, 10);
    body.add(g);
    const dust = b.reward * this.sim.blockDust(this.sim.unlocked);
    const text = label(this, x0 + 84, y + h / 2, `${this.t(period === 'day' ? 'ch.bonusDay' : 'ch.bonusWeek')} · ${this.t('ch.rewardBoost', { n: big(this, dust), m: Math.round(b.boost / 60) })}`, { size: 22, color: open ? 0xffffff : PALETTE.sand }).setOrigin(0, 0.5);
    fitText(text, w - 260);
    body.add(text);
    if (open) {
      const btn = button(this, x0 + w - 90, y + h / 2, this.t('ch.bonusOpen'), () => this.bonus(period), { width: 150, height: Math.min(64, h - 6), fontSize: 30 });
      this.tweens.add({ targets: btn, scale: 1.07, yoyo: true, repeat: -1, duration: 550, ease: 'Sine.easeInOut' });
      this.claimButtons.set(`bonus-${period}`, btn);
      body.add(btn);
    } else if (taken) {
      body.add(label(this, x0 + w - 90, y + h / 2, `✓ ${this.t('ch.bonusTaken')}`, { size: 22, color: 0x9ac46a }));
    }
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
    const t = label(this, L.cx, L.cy, text, { size: 44, color: PALETTE.ochreLight }).setDepth(900);
    t.setStroke('#24160e', 8);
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
