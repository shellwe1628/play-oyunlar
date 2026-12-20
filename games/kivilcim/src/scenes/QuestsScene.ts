/**
 * Daily quests: three goals for today with progress bars and gem rewards, a CLAIM button on each
 * finished one, and a bonus for claiming all three. New quests every local midnight.
 * Test actions: claim {id}, bonus, back.
 */
import { OyunScene, STORE_BUILD } from '@oyun/core';
import type Phaser from 'phaser';
import { Backdrop } from '../render/Backdrop';
import { ensureCanvasArt } from '../render/canvasArt';
import { enter, isCalm, Motes, wipeIn, wipeTo } from '../render/menuFx';
import { gameSave } from '../save';
import { dailyKey } from '../sim/endless';
import { claimQuest, claimQuestBonus, QUEST_BY_ID, QUEST_RULES, questBonusOpen, questDone, refreshQuests, type QuestDef } from '../sim/quests';
import { PALETTE, PALETTES } from '../textures';
import { bigText, fitText, IconTile, NeonButton } from '../ui';
import type { GameStart } from './GameScene';
import { SCENES } from './keys';

const COLORS = [0xffaa4a, 0x3ff6ff, 0xff6fb5] as const;

/** The quest's one line, its target filled in. */
export function questText(scene: OyunScene, def: QuestDef): string {
  return scene.t(`quests.q.${def.metric}` as 'quests.q.runs', { n: def.target });
}

export class QuestsScene extends OyunScene {
  private backdrop!: Backdrop;
  private motes!: Motes;
  private back!: IconTile;
  private page!: Phaser.GameObjects.Container;
  private wallet!: Phaser.GameObjects.Text;
  private resets!: Phaser.GameObjects.Text;
  private buttons = new Map<string, NeonButton>();
  private t0 = 0;
  private clock = 0;

  constructor() {
    super(SCENES.quests);
  }

  create(): void {
    ensureCanvasArt(this);
    const L = this.layout;
    this.t0 = 0;
    this.clock = 0;
    this.backdrop = new Backdrop(this, PALETTES[6]!, L.width, L.height);
    this.motes = new Motes(this, L.width, L.height, PALETTES[6]!.edge);
    const title = fitText(bigText(this, L.cx, L.top + 70, this.t('quests.title'), 64), 2 * (L.right - 230 - L.cx));
    enter(this, title, { dy: -50, duration: 380, ease: 'Back.easeOut' });
    this.back = new IconTile(this, L.left + 70, L.top + 70, 'ic-back', null, () => wipeTo(this, SCENES.game, { phase: 'title' } satisfies GameStart), { radius: 46 });
    this.wallet = bigText(this, L.right - 110, L.top + 72, '', 44, PALETTE.gem);
    this.add.image(L.right - 170, L.top + 72, 'gem').setScale(0.6);
    this.resets = bigText(this, L.cx, L.top + 146, '', 30, 0xd8c8ff);
    this.page = this.add.container(0, 0);
    gameSave(this.oyun).update((d) => void refreshQuests(d, dailyKey(new Date())));
    this.build(true);
    this.tickClock();
    wipeIn(this);
  }

  /** Lay out the three quest cards and the bonus row from the save. */
  private build(first = false): void {
    const L = this.layout;
    this.page.removeAll(true);
    this.buttons.clear();
    const d = gameSave(this.oyun).data;
    this.wallet.setText(`${d.gems}`);
    const q = d.quests;
    const w = L.width - 64;
    const ch = 200;
    q.slots.forEach((s, i) => {
      const def = QUEST_BY_ID.get(s.id);
      if (!def) return;
      const color = COLORS[i % COLORS.length]!;
      const y = L.top + 300 + i * (ch + 28);
      const card = this.add.container(L.cx, y);
      const g = this.add.graphics();
      g.fillStyle(PALETTE.ink, 0.6).fillRoundedRect(-w / 2, -ch / 2 + 8, w, ch, 30);
      g.fillStyle(0x12052a, 0.88).fillRoundedRect(-w / 2, -ch / 2, w, ch, 30);
      g.fillStyle(color, s.claimed ? 0.06 : 0.14).fillRoundedRect(-w / 2, -ch / 2, w, ch, 30);
      g.lineStyle(4, color, s.claimed ? 0.4 : 1).strokeRoundedRect(-w / 2, -ch / 2, w, ch, 30);
      const text = fitText(bigText(this, -w / 2 + 34, -ch / 2 + 46, questText(this, def), 36).setOrigin(0, 0.5), w - 290, 36);
      const reward = bigText(this, -w / 2 + 34, ch / 2 - 40, this.t('quests.got', { n: def.reward }), 32, PALETTE.gem).setOrigin(0, 0.5);
      // progress bar
      const bw = w - 300;
      const bx = -w / 2 + 34;
      const by = 6;
      const k = Math.min(1, s.progress / def.target);
      g.fillStyle(0x000000, 0.5).fillRoundedRect(bx, by - 14, bw, 28, 14);
      if (k > 0) g.fillStyle(color, 1).fillRoundedRect(bx, by - 14, Math.max(28, bw * k), 28, 14);
      const count = bigText(this, bx + bw / 2, by, `${Math.min(s.progress, def.target)} / ${def.target}`, 22).setOrigin(0.5);
      card.add([g, text, reward, count]);
      const done = questDone(s);
      if (s.claimed) {
        card.add(bigText(this, w / 2 - 120, 0, `✓ ${this.t('quests.claimed')}`, 32, 0x9dff3a));
      } else if (done) {
        const btn = new NeonButton(this, w / 2 - 120, 0, 200, 96, 0x9dff3a, () => this.claim(s.id));
        btn.add(fitText(bigText(this, 0, -2, this.t('quests.claim'), 40, 0x9dff3a), 170, 40));
        card.add(btn);
        this.buttons.set(s.id, btn);
        if (!isCalm(this)) this.tweens.add({ targets: btn, scale: 1.06, yoyo: true, repeat: -1, duration: 520, ease: 'Sine.easeInOut' });
      }
      this.page.add(card);
      if (first) enter(this, card, { dx: i % 2 ? 80 : -80, delay: 80 + i * 90, duration: 360, ease: 'Back.easeOut' });
    });
    // bonus row
    const by = L.top + 300 + QUEST_RULES.perDay * (ch + 28) + 10;
    if (q.bonus) this.page.add(bigText(this, L.cx, by, this.t('quests.bonusTaken'), 32, 0x9dff3a));
    else if (questBonusOpen(q)) {
      const btn = new NeonButton(this, L.cx, by, Math.min(520, w), 100, PALETTE.gold, () => this.claimBonus());
      btn.add(fitText(bigText(this, 0, -2, this.t('quests.bonusOpen', { n: QUEST_RULES.bonus }), 40, PALETTE.gold), 460, 40));
      this.page.add(btn);
      this.buttons.set('bonus', btn);
      if (!isCalm(this)) this.tweens.add({ targets: btn, scale: 1.05, yoyo: true, repeat: -1, duration: 600, ease: 'Sine.easeInOut' });
    } else this.page.add(fitText(bigText(this, L.cx, by, `${this.t('quests.bonus')} (+${QUEST_RULES.bonus} ◆)`, 30, 0xd8c8ff), w, 30));
  }

  private claim(id: string): void {
    let paid = 0;
    gameSave(this.oyun).update((d) => void (paid = claimQuest(d, id)));
    if (paid > 0) this.celebrate(paid, this.buttons.get(id));
  }

  private claimBonus(): void {
    let paid = 0;
    gameSave(this.oyun).update((d) => void (paid = claimQuestBonus(d)));
    if (paid > 0) this.celebrate(paid, this.buttons.get('bonus'));
  }

  private celebrate(gems: number, from: NeonButton | undefined): void {
    this.oyun.audio.play('coin');
    this.oyun.platform.haptic('success');
    const m = from?.getWorldTransformMatrix();
    const x = m?.tx ?? this.layout.cx;
    const y = m?.ty ?? this.layout.cy;
    const pop = bigText(this, x, y - 40, this.t('quests.got', { n: gems }), 52, PALETTE.gem).setDepth(50);
    this.tweens.add({ targets: pop, y: y - 140, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => pop.destroy() });
    if (!isCalm(this)) this.cameras.main.flash(160, 255, 240, 160);
    this.build();
  }

  /** "New quests in 5h 12m" (re-drawn every few seconds); a new day redraws the quests. */
  private tickClock(): void {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const mins = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 60_000));
    const t = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
    this.resets.setText(this.t('quests.resets', { t }));
    const d = gameSave(this.oyun).data;
    if (d.quests.date !== dailyKey(now)) {
      gameSave(this.oyun).update((s) => void refreshQuests(s, dailyKey(now)));
      this.build();
    }
  }

  override update(_t: number, delta: number): void {
    this.t0 += delta;
    this.clock += delta;
    if (this.clock > 5000) {
      this.clock = 0;
      this.tickClock();
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.t0 / 420);
    this.backdrop.update(0.5, delta * 0.1, pulse, 380, delta / 1000);
    this.motes.update(delta / 1000, pulse);
  }

  protected override testState() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const d = gameSave(this.oyun).data;
    return { quests: d.quests.slots.map((s) => ({ ...s })), bonus: d.quests.bonus, gems: d.gems, date: d.quests.date };
  }

  protected override testActions() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      claim: (p: unknown) => this.claim(String(p)),
      bonus: () => this.claimBonus(),
      back: () => this.back.fire(),
    };
  }
}
