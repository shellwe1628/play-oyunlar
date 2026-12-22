import { button, label, OyunScene, tabs, toast, type Button, type Tabs, STORE_BUILD } from '@oyun/core';
import type { PauseReason } from '@oyun/core/pure';
import Phaser from 'phaser';
import { Particles } from '../fx/Particles';
import { backgroundAware, session } from '../session';
import { SFX } from '../sfx';
import { at } from '../sim/data';
import type { DigSim } from '../sim/dig';
import { branchSkills, coresSpent, SKILL_BRANCHES, skillCost, skillLevel, skillOpen, type Skill, type SkillBranch, type SkillId } from '../sim/skills';
import { PALETTE } from '../textures';
import { SCENES } from './keys';
import { isPercent, SKILL_TEXT_KEYS, skillAmount } from './skillText';
import { bed, COLUMN, fitText, FrameBand, page } from './ui';

/** The map unit this page is drawn on (a layer index: sea green). */
const GROUND = 9;

const TOP = 316;
const FOOT = 140;
/** Each branch's own colour, on its spine and its nodes. */
const COLORS: Record<SkillBranch, number> = { drill: 0xa8622c, luck: 0x5f8040, helper: 0x56707e };

/**
 * The skill tree (sim/skills.ts): one branch at a time, five nodes from the top down on a spine,
 * each with what it does now, what its next level does and what that costs. Cores come from the
 * museum, never from a shop. Test actions: branch {name}, learn {id}, reset, back.
 */
export class SkillsScene extends OyunScene {
  protected override autoPause = true;
  private sim!: DigSim;
  private from: string = SCENES.menu;
  private branch: SkillBranch = 'drill';
  private body!: Phaser.GameObjects.Container;
  private purse!: Phaser.GameObjects.Text;
  private tabBar!: Tabs;
  private backButton!: Button;
  private resetButton!: Button;
  /** A first tap on Reset arms it until this time; the second one does it. */
  private armed = 0;
  private learnButtons = new Map<SkillId, Button>();
  private fx!: Particles;
  private shownCores = -1;

  constructor() {
    super(SCENES.skills);
  }

  create(data?: { from?: string; branch?: SkillBranch }): void {
    const ses = session(this.oyun);
    this.sim = ses.sim;
    this.from = data?.from === SCENES.dig ? SCENES.dig : SCENES.menu;
    this.armed = 0;
    this.shownCores = -1;
    // open where something can be learned
    this.branch = data?.branch ?? SKILL_BRANCHES.find((b) => branchSkills(b).some((k) => this.sim.canLearn(k.id))) ?? 'drill';
    const L = this.layout;
    page(this, this.t('sk.title'), GROUND);
    new FrameBand(this, L.bottom - FOOT, L.height - L.bottom + FOOT, 'top', GROUND).setDepth(100);
    // the purse: cores in hand, and where they come from
    this.add.image(L.left + 58, L.top + 172, 'ico-core').setScale(1.35);
    this.purse = label(this, L.left + 98, L.top + 172, '', { size: 40, color: 0xffffff, display: true }).setOrigin(0, 0.5);
    label(this, L.right - 30, L.top + 172, this.t('sk.rule'), { size: 24, color: PALETTE.mist, wrap: 330, align: 'right' }).setOrigin(1, 0.5);
    this.tabBar = tabs(this, L.cx, L.top + 256, SKILL_BRANCHES.map((b) => this.t(`sk.b.${b}`)), SKILL_BRANCHES.indexOf(this.branch), (i) => {
      this.branch = at(SKILL_BRANCHES, i);
      this.draw(true);
    }, { width: L.right - L.left - 40, fontSize: 32 });
    this.body = this.add.container(0, 0);
    this.fx = new Particles(this, 60, 900);
    this.backButton = button(this, L.cx - 170, L.bottom - 70, this.t('ch.back'), () => this.goTo(this.from), { width: 300, height: 104, fontSize: 42, variant: 'secondary' }).setDepth(101);
    this.resetButton = button(this, L.cx + 170, L.bottom - 70, this.t('sk.reset'), () => this.reset(), { width: 320, height: 104, fontSize: 32, color: PALETTE.paper, textColor: PALETTE.ink }).setDepth(101);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => ses.flush());
    this.draw(true);
  }

  override update(_t: number, delta: number): void {
    const dt = Math.min(delta, 250) / 1000;
    this.fx.update(dt);
    // the dig goes on while you read: finds and events wait for the dig screen
    const ses = session(this.oyun);
    const r = this.sim.tick(dt);
    for (const f of r.finds) ses.queueFind(f);
    ses.queueEvents(r.events);
    ses.autosave();
    if (this.sim.cores !== this.shownCores) this.draw(false);
    if (this.armed > 0 && this.time.now > this.armed) this.disarm();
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

  private draw(slide: boolean): void {
    const L = this.layout;
    this.shownCores = this.sim.cores;
    fitText(this.purse.setText(this.t('sk.cores', { n: this.sim.cores })), 220);
    this.resetButton.setEnabled(coresSpent(this.sim.skills) > 0);
    this.body.removeAll(true);
    this.learnButtons.clear();
    const nodes = branchSkills(this.branch);
    const top = L.top + TOP;
    const step = Math.min(196, (L.bottom - FOOT - 18 - top) / nodes.length);
    nodes.forEach((k, i) => this.node(k, top + i * step, step, i, COLORS[this.branch]));
    if (slide && !this.oyun.reducedMotion) {
      this.body.setAlpha(0).setY(18);
      this.tweens.add({ targets: this.body, alpha: 1, y: 0, duration: 200, ease: 'Cubic.easeOut' });
    } else this.body.setAlpha(1).setY(0);
  }

  /** One node is a bed of the core log: its column fills from below with its level. */
  private node(k: Skill, y: number, h: number, i: number, color: number): void {
    const L = this.layout;
    const s = this.sim;
    const lvl = skillLevel(s.skills, k.id);
    const max = k.cost.length;
    const open = skillOpen(s.skills, k.id);
    const cost = skillCost(s.skills, k.id);
    const main = max === 1;
    const mid = y + h / 2;
    const x = L.left + COLUMN;
    const w = L.right - x;
    const sx = L.left + COLUMN / 2;
    const g = this.add.graphics();
    bed(this, g, y, h, i, color, { fill: open ? lvl / max : 0, ...(open ? {} : { face: 0xcbbda3 }) });
    // a line per level across the column
    for (let l = 1; l < max; l++) g.fillStyle(PALETTE.ink, 0.45).fillRect(0, y + (h * l) / max - 1, x, 3);
    this.body.add(g);
    if (open) this.body.add(label(this, sx, mid, `${lvl}/${max}`, { size: 30, color: 0xffffff, display: true }));
    else this.body.add(this.add.image(sx, mid - 2, 'lock').setScale(0.85));

    const [nameKey, effectKey] = SKILL_TEXT_KEYS(k.id);
    const btnW = 168;
    const textW = w - btnW - 56;
    const tr = this.oyun.lang === 'tr';
    const num = (level: number): string => String(skillAmount(k, level)).replace('.', tr ? ',' : '.');
    const name = label(this, x + 22, y + 32, this.t(nameKey), { size: main ? 31 : 34, color: PALETTE.ink, display: main }).setOrigin(0, 0.5);
    fitText(name, textW);
    // what it does (a node not learned yet shows its first level), then what one more level brings
    const lines = [this.t(effectKey, { n: num(Math.max(1, lvl)) })];
    if (lvl > 0 && cost !== null) lines.push(this.t('sk.next', { t: isPercent(k.id) ? (tr ? `%${num(lvl + 1)}` : `${num(lvl + 1)}%`) : num(lvl + 1) }));
    this.body.add(name);
    // the lines share the room under the name; long ones wrap, then shrink
    const room = h - 60;
    const texts = lines.map((t, i) => label(this, x + 22, 0, t, { size: 26, color: i === 1 ? PALETTE.luckInk : PALETTE.inkSoft, wrap: textW, align: 'left' }).setOrigin(0, 0));
    const tall = texts.reduce((sum, t) => sum + t.height, 0) + 4 * (texts.length - 1);
    const f = Math.min(1, room / tall);
    let ty = y + 54 + Math.max(0, (room - tall) / 3);
    for (const t of texts) {
      t.setScale(f).setY(ty);
      ty += t.height * f + 4;
      this.body.add(t);
    }

    const bx = x + w - btnW / 2 - 18;
    if (cost === null) {
      this.body.add(fitText(label(this, bx, mid, this.t('sk.maxed'), { size: 26, color: PALETTE.luckInk }), btnW));
      return;
    }
    const can = s.canLearn(k.id);
    const btn = button(this, bx, mid, String(cost), () => this.learn(k), { width: btnW, height: 88, fontSize: 38, icon: 'ico-core', iconSize: 40, sfx: null });
    if (!can) btn.setLook(PALETTE.paperLine, PALETTE.inkSoft);
    this.learnButtons.set(k.id, btn);
    this.body.add(btn);
  }

  /** Learn a level; when it cannot be learned, say why. */
  private learn(k: Skill): void {
    const s = this.sim;
    if (!s.learn(k.id)) {
      this.oyun.audio.play('hit', { volume: 0.3 });
      const cost = skillCost(s.skills, k.id) ?? 0;
      toast(this, skillOpen(s.skills, k.id) ? this.t('sk.short', { n: cost - s.cores }) : this.t('sk.locked'), { position: Math.round(this.layout.bottom - 200) });
      return;
    }
    const lvl = skillLevel(s.skills, k.id);
    const btn = this.learnButtons.get(k.id);
    this.oyun.audio.playPreset(k.cost.length === 1 ? SFX.fanfare : SFX.buy, { pitch: lvl * 3 });
    this.oyun.platform.haptic(k.cost.length === 1 ? 'success' : 'medium');
    this.oyun.platform.track('skill_learned', { id: k.id, level: lvl });
    if (btn && !this.oyun.reducedMotion) this.fx.emit(this.layout.left + COLUMN / 2, btn.y, 20, { texture: 'spark', tint: COLORS[k.branch], speed: [120, 340], life: [0.35, 0.7], scale: [0.5, 1], drag: 2 });
    session(this.oyun).flush();
    this.draw(false);
  }

  private reset(): void {
    if (this.time.now > this.armed) {
      this.armed = this.time.now + 4000;
      this.resetButton.setLook(PALETTE.coral, 0xffffff);
      toast(this, this.t('sk.resetAsk'), { position: Math.round(this.layout.bottom - 200), duration: 3200 });
      return;
    }
    this.disarm();
    if (!this.sim.resetSkills()) {
      toast(this, this.t('sk.busy'), { position: Math.round(this.layout.bottom - 200) });
      return;
    }
    this.oyun.audio.playPreset(SFX.flip);
    session(this.oyun).flush();
    this.draw(true);
  }

  private disarm(): void {
    this.armed = 0;
    this.resetButton.setLook();
  }

  protected override testActions(): Record<string, (payload: unknown) => void> {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      ...super.testActions(),
      back: () => this.backButton.fire(),
      branch: (p) => this.tabBar.pick(SKILL_BRANCHES.indexOf(p as SkillBranch)),
      learn: (p) => this.learnButtons.get(p as SkillId)?.fire(),
      reset: () => this.resetButton.fire(),
    };
  }

  protected override testState() {
    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const pos = (o: { x: number; y: number }) => ({ x: Math.round(o.x), y: Math.round(o.y) });
    return {
      cores: this.sim.cores,
      earned: this.sim.coresEarned,
      skills: { ...this.sim.skills },
      branch: this.branch,
      ui: { back: pos(this.backButton), reset: pos(this.resetButton), learn: Object.fromEntries([...this.learnButtons].map(([id, b]) => [id, pos(b)])) },
    };
  }
}
