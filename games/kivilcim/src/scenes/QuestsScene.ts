/**
 * Daily quests: three goals for today and a bonus for claiming all three. Each goal is a fuse
 * that burns across its card; when it has burnt through, the reward is hot and can be taken. New
 * quests every local midnight. Test actions: claim {id}, bonus, back.
 */
import { OyunScene, STORE_BUILD } from '@oyun/core';
import type Phaser from 'phaser';
import { Fuse } from '../render/fuse';
import { piece } from '../render/material';
import { enter, gemsToPurse, isCalm, wipeIn } from '../render/menuFx';
import { sparksOf } from '../render/sparks';
import { Workshop } from '../render/Workshop';
import { gameSave } from '../save';
import { dailyKey } from '../sim/endless';
import { claimQuest, claimQuestBonus, QUEST_BY_ID, QUEST_RULES, questBonusOpen, questDone, refreshQuests, type QuestDef } from '../sim/quests';
import { HEAT, PALETTE } from '../textures';
import { fitText, inkText, TextPress, type IconTile, type Purse } from '../ui';
import { SCENES } from './keys';
import { menuHead } from './menuHead';

/** The quest's one line, its target filled in. */
export function questText(scene: OyunScene, def: QuestDef): string {
  return scene.t(`quests.q.${def.metric}` as 'quests.q.runs', { n: def.target });
}

export class QuestsScene extends OyunScene {
  private room!: Workshop;
  private back!: IconTile;
  private purse!: Purse;
  private page!: Phaser.GameObjects.Container;
  private resets!: Phaser.GameObjects.Text;
  private buttons = new Map<string, TextPress>();
  private t0 = 0;
  private clock = 0;

  constructor() {
    super(SCENES.quests);
  }

  create(): void {
    const L = this.layout;
    this.t0 = 0;
    this.clock = 0;
    this.room = new Workshop(this, L.width, L.height);
    gameSave(this.oyun).update((d) => void refreshQuests(d, dailyKey(new Date())));
    const head = menuHead(this, this.t('quests.title'), gameSave(this.oyun).data.gems);
    this.back = head.back;
    this.purse = head.purse!;
    this.resets = inkText(this, L.cx, L.top + 146, '', 30, HEAT.ash);
    this.page = this.add.container(0, 0);
    this.build(true);
    this.tickClock();
    wipeIn(this);
  }

  /** Lay out the three quest cards and the bonus from the save: they share the page's height. */
  private build(first = false): void {
    const L = this.layout;
    this.page.removeAll(true);
    this.buttons.clear();
    const d = gameSave(this.oyun).data;
    const q = d.quests;
    const w = L.width - 48;
    const top = L.top + 186;
    const pitch = Math.min(296, (L.bottom - 24 - top) / (QUEST_RULES.perDay + 0.92));
    const ch = Math.round(pitch - 24);
    q.slots.forEach((s, i) => {
      const def = QUEST_BY_ID.get(s.id);
      if (!def) return;
      const y = top + pitch * (i + 0.5);
      const done = questDone(s);
      const ready = done && !s.claimed;
      const card = this.add.container(L.cx, y, [piece(this, 0, 0, w, ch, 'label', ready ? 0x4c1f3c : s.claimed ? 0x1f0e30 : HEAT.sheet)]);
      const x0 = -w / 2 + 40;
      card.add(fitText(inkText(this, x0, -ch / 2 + 54, questText(this, def), 40, s.claimed ? HEAT.ash : HEAT.text).setOrigin(0, 0.5), w - 80, 40));
      const have = Math.min(s.progress, def.target);
      const fuse = new Fuse(this, x0 + 8, -ch / 2 + 116, w - 96, 1.15);
      fuse.rate = ready ? 0 : 12;
      const k = have / def.target;
      if (first) fuse.burnTo(k, 700, 260 + i * 120);
      else fuse.set(k);
      card.add(fuse);
      // The bottom line: what it pays on the left, how far you are or the button on the right.
      const by = ch / 2 - 56;
      card.add([this.add.image(x0 + 26, by, 'gem').setScale(0.8).setAlpha(s.claimed ? 0.45 : 1), inkText(this, x0 + 60, by, `${def.reward}`, 48, s.claimed ? HEAT.ash : PALETTE.gem).setOrigin(0, 0.5)]);
      if (s.claimed) {
        const t = inkText(this, w / 2 - 40, by, this.t('quests.claimed'), 34, HEAT.ash).setOrigin(1, 0.5);
        card.add([t, this.add.image(w / 2 - 40 - t.width - 32, by, 'ic-tick').setScale(0.5).setTint(HEAT.gold)]);
      } else if (ready) {
        const btn = new TextPress(this, w / 2 - 40 - 125, by - 4, 250, 88, this.t('quests.claim'), 44, true, () => this.claim(s.id));
        card.add(btn);
        this.buttons.set(s.id, btn);
      } else card.add(inkText(this, w / 2 - 40, by, `${have} / ${def.target}`, 40, HEAT.text).setOrigin(1, 0.5));
      this.page.add(card);
      if (first) enter(this, card, { dy: 40, delay: 40 + i * 60, duration: 260 });
    });
    this.buildBonus(top + pitch * QUEST_RULES.perDay + (pitch * 0.92) / 2, w, ch, first);
  }

  /** The bonus: a parcel with three lengths of fuse, one lit for every quest claimed. */
  private buildBonus(y: number, w: number, ch: number, first: boolean): void {
    const q = gameSave(this.oyun).data.quests;
    const open = questBonusOpen(q);
    const h = Math.round(ch * 0.9);
    const card = this.add.container(this.layout.cx, y, [piece(this, 0, 0, w, h, 'label', open ? 0x5a2430 : 0x381530)]);
    const x0 = -w / 2 + 40;
    const text = q.bonus ? this.t('quests.bonusTaken') : open ? this.t('quests.bonusOpen') : this.t('quests.bonus');
    card.add(fitText(inkText(this, x0, -h / 2 + 50, text, 36, q.bonus ? HEAT.ash : HEAT.gold).setOrigin(0, 0.5), w - 80, 36));
    const claimed = q.slots.filter((s) => s.claimed).length;
    const seg = (w - 96 - 2 * 34) / 3;
    for (let i = 0; i < 3; i++) {
      const f = new Fuse(this, x0 + 8 + i * (seg + 34), -h / 2 + 104, seg, 1.15);
      f.rate = 0;
      f.set(i < claimed ? 1 : 0);
      card.add(f);
    }
    const by = h / 2 - 50;
    card.add([this.add.image(x0 + 26, by, 'gem').setScale(0.8).setAlpha(q.bonus ? 0.45 : 1), inkText(this, x0 + 60, by, `${QUEST_RULES.bonus}`, 48, q.bonus ? HEAT.ash : PALETTE.gem).setOrigin(0, 0.5)]);
    if (open && !q.bonus) {
      const btn = new TextPress(this, w / 2 - 40 - 125, by - 4, 250, 84, this.t('quests.claim'), 44, true, () => this.claimBonus());
      card.add(btn);
      this.buttons.set('bonus', btn);
    } else if (!q.bonus) card.add(inkText(this, w / 2 - 40, by, `${claimed} / ${QUEST_RULES.perDay}`, 40).setOrigin(1, 0.5));
    this.page.add(card);
    if (first) enter(this, card, { dy: 40, delay: 220, duration: 260 });
  }

  private claim(id: string): void {
    let paid = 0;
    gameSave(this.oyun).update((d) => void (paid = claimQuest(d, id)));
    if (paid > 0) this.celebrate(this.buttons.get(id));
  }

  private claimBonus(): void {
    let paid = 0;
    gameSave(this.oyun).update((d) => void (paid = claimQuestBonus(d)));
    if (paid > 0) this.celebrate(this.buttons.get('bonus'));
  }

  /** Sparks where the button was, and the gems fly to the purse. */
  private celebrate(from: TextPress | undefined): void {
    this.oyun.audio.play('coin');
    this.oyun.platform.haptic('success');
    const m = from?.getWorldTransformMatrix();
    const x = m?.tx ?? this.layout.cx;
    const y = m?.ty ?? this.layout.cy;
    sparksOf(this).burst(x, y, isCalm(this) ? 2 : 30, { speed: 700, life: 0.6 });
    gemsToPurse(this, this.purse, x, y, gameSave(this.oyun).data.gems);
    this.build();
  }

  /** "New quests in 5 h 12 min" (re-drawn every few seconds); a new day redraws the quests. */
  private tickClock(): void {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const mins = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 60_000));
    const t = mins >= 60 ? this.t('quests.left', { h: Math.floor(mins / 60), m: mins % 60 }) : this.t('quests.leftMin', { m: mins });
    this.resets.setText(this.t('quests.resets', { t }));
    if (gameSave(this.oyun).data.quests.date !== dailyKey(now)) {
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
    this.room.update(delta / 1000, 0.5 + 0.5 * Math.sin(this.t0 / 420));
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
