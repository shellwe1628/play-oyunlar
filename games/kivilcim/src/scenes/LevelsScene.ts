/**
 * Level select: five worlds of ten, one world per page. A world is a printed firework paper (tabs
 * and card ends wear it); a card shows its number, stars and a fuse burnt as far as the best run.
 * The next level is the hot one. Boss cards are bound in brass, worlds wait behind star gates.
 * Test actions: pick, world, back.
 */
import { OyunScene, toast, touchHitSize, STORE_BUILD } from '@oyun/core';
import type Phaser from 'phaser';
import { Fuse } from '../render/fuse';
import { artImage, grain, mixColor, printedPaper, rgba, rounded } from '../render/material';
import { countUp, enter, isCalm, pressable, wipeIn, wipeTo } from '../render/menuFx';
import { sparksOf } from '../render/sparks';
import { Workshop } from '../render/Workshop';
import { gameSave } from '../save';
import { totalStars, worldStars, WORLD_STAR_REQ } from '../sim/meta';
import { levelInfo, WORLD_COUNT, WORLD_SIZE, worldOf } from '../sim/levels';
import { levelOpen, levelToPlay, worldUnlocked } from '../sim/progress';
import { HEAT } from '../textures';
import { fitText, type IconTile, inkText } from '../ui';
import type { GameStart } from './GameScene';
import { SCENES, UNLOCKED_KEY } from './keys';
import { menuHead } from './menuHead';

type CardLook = 'open' | 'next' | 'locked' | 'boss';

/** A level card: the world's paper wrapped round its left end, matte body, edge by state. */
function drawCard(c: CanvasRenderingContext2D, w: number, h: number, world: number, look: CardLook): void {
  const strip = 112;
  const hot = look === 'next';
  c.save();
  c.shadowColor = hot ? 'rgba(255,120,24,0.95)' : 'rgba(8,0,16,0.75)';
  c.shadowBlur = hot ? 34 : 16;
  c.shadowOffsetY = hot ? 0 : 8;
  c.fillStyle = hot ? '#ff8a24' : '#0c0216';
  rounded(c, 0, 0, w, h, 10);
  c.fill();
  c.restore();
  c.save();
  rounded(c, 0, 0, w, h, 10);
  c.clip();
  const body = look === 'locked' ? 0x241134 : hot ? 0x5a2436 : HEAT.paper;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgba(mixColor(body, 0xffd9c0, 0.2)));
  g.addColorStop(0.14, rgba(mixColor(body, 0xffd9c0, 0.05)));
  g.addColorStop(1, rgba(mixColor(body, 0x08000f, 0.42)));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  if (hot) {
    const r = c.createRadialGradient(w * 0.62, h, 6, w * 0.62, h, w * 0.62);
    r.addColorStop(0, 'rgba(255,138,36,0.42)');
    r.addColorStop(1, 'rgba(255,138,36,0)');
    c.fillStyle = r;
    c.fillRect(0, 0, w, h);
  }
  grain(c, 0, 0, w, h, 0.26);
  printedPaper(c, 0, 0, strip, h, world, look === 'locked');
  // a darker well under the number, and the shadow of the wrap's edge
  const m = c.createRadialGradient(strip / 2, h / 2, 6, strip / 2, h / 2, 62);
  m.addColorStop(0, 'rgba(24,6,30,0.62)');
  m.addColorStop(1, 'rgba(24,6,30,0)');
  c.fillStyle = m;
  c.fillRect(0, 0, strip, h);
  c.fillStyle = 'rgba(8,0,16,0.4)';
  c.fillRect(strip, 0, 6, h);
  c.fillStyle = rgba(HEAT.brass, look === 'locked' ? 0.35 : 1);
  c.fillRect(strip - 3, 0, 3, h);
  c.restore();
  if (look === 'boss' || hot) {
    const e = c.createLinearGradient(0, 0, 0, h);
    e.addColorStop(0, rgba(hot ? 0xffe9ae : HEAT.brassHi));
    e.addColorStop(0.5, rgba(hot ? 0xffa22e : HEAT.brass));
    e.addColorStop(1, rgba(hot ? 0xd8431a : HEAT.brassLo));
    c.strokeStyle = e;
    c.lineWidth = 5;
    rounded(c, 1.5, 1.5, w - 3, h - 3, 9);
    c.stroke();
    if (!hot) {
      for (const [x, y] of [[w - 14, 14], [w - 14, h - 14]] as const) {
        c.fillStyle = rgba(HEAT.brassHi);
        c.beginPath();
        c.arc(x, y, 3.5, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
}

/** A world tab: a flap of its paper; the open one stands taller, in full colour. */
function drawTab(c: CanvasRenderingContext2D, w: number, h: number, world: number, on: boolean, shut: boolean): void {
  c.save();
  c.shadowColor = on ? 'rgba(255,140,40,0.7)' : 'rgba(8,0,16,0.7)';
  c.shadowBlur = on ? 22 : 10;
  c.shadowOffsetY = on ? 0 : 5;
  c.fillStyle = '#160822';
  rounded(c, 0, 0, w, h, 8);
  c.fill();
  c.restore();
  c.save();
  rounded(c, 0, 0, w, h, 8);
  c.clip();
  printedPaper(c, 0, 0, w, h, world, shut);
  c.fillStyle = on ? 'rgba(20,4,28,0.30)' : 'rgba(20,4,28,0.62)';
  c.fillRect(0, 0, w, h);
  c.fillStyle = on ? rgba(HEAT.gold) : rgba(HEAT.brass, 0.6);
  c.fillRect(0, h - 5, w, 5);
  c.restore();
}

export class LevelsScene extends OyunScene {
  private room!: Workshop;
  private back!: IconTile;
  private cards: Phaser.GameObjects.Container[] = [];
  private tabs: Phaser.GameObjects.Container[] = [];
  private page!: Phaser.GameObjects.Container;
  private gateText!: Phaser.GameObjects.Text;
  private worldTitle!: Phaser.GameObjects.Text;
  private world = 1;
  private t0 = 0;
  private lockedTaps = 0;

  constructor() {
    super(SCENES.levels);
  }

  create(): void {
    const L = this.layout;
    this.t0 = 0;
    this.cards = [];
    this.tabs = [];
    this.world = 0;
    this.room = new Workshop(this, L.width, L.height);
    const save = gameSave(this.oyun).data;
    this.back = menuHead(this, this.t('levels.title'), null).back;
    // All stars, top right: the star spins in, the number counts up.
    const starText = inkText(this, L.right - 30, L.top + 64, `${totalStars(save)}`, 44, HEAT.gold).setOrigin(1, 0.5);
    const starIcon = this.add.image(L.right - 30 - starText.width - 34, L.top + 62, 'star-on').setScale(0.5);
    countUp(this, starText, 0, totalStars(save), (n) => `${n}`, 600, 160);
    if (!isCalm(this)) {
      starIcon.setAngle(-180);
      this.tweens.add({ targets: starIcon, angle: 0, delay: 100, duration: 520, ease: 'Cubic.easeOut' });
    }

    const tw = (L.width - 40) / WORLD_COUNT;
    for (let w = 1; w <= WORLD_COUNT; w++) {
      const x = L.left + 20 + (w - 0.5) * tw;
      const shut = !worldUnlocked(save, w);
      const num = inkText(this, 0, -12, `${w}`, 44, shut ? HEAT.ash : HEAT.text, true);
      const count = inkText(this, 12, 24, `${worldStars(save, w)}/30`, 24, shut ? HEAT.ash : HEAT.text);
      const mark = this.add.image(12 - count.width / 2 - 15, 24, shut ? 'ic-lock' : 'star-on').setScale(shut ? 0.32 : 0.25);
      const art = (on: boolean): Phaser.GameObjects.Image => artImage(this, 0, 0, `tab:${w}:${on ? 1 : 0}:${shut ? 1 : 0}:${Math.round(tw)}`, tw - 12, 92, (c) => drawTab(c, tw - 12, 92, w, on, shut));
      const off = art(false);
      const on = art(true);
      const tab = this.add.container(x, L.top + 178, [off, on, num, count, mark]);
      tab.setData('off', off).setData('on', on);
      const hit = touchHitSize(tw - 6, 92);
      tab.setSize(hit.width, hit.height).setInteractive({ useHandCursor: true });
      pressable(this, tab, () => this.showWorld(w));
      this.tabs.push(tab);
    }
    this.worldTitle = inkText(this, L.cx, L.top + 268, '', 42, HEAT.gold, true);
    this.gateText = inkText(this, L.cx, L.top + 312, '', 28, 0xffb59a);
    this.page = this.add.container(0, 0);
    this.showWorld(worldOf(levelToPlay(save)));
    this.tabs.forEach((tab, i) => enter(this, tab, { dy: -26, delay: 60 + i * 35, duration: 260, ease: 'Back.easeOut' }));
    wipeIn(this);
  }

  private showWorld(w: number): void {
    // Cards come in from the side the new world lies on (from below on the first visit).
    const dir = this.world === 0 ? 0 : Math.sign(w - this.world);
    this.world = w;
    const L = this.layout;
    const save = gameSave(this.oyun).data;
    this.oyun.audio.play('tap');
    this.tabs.forEach((tab, i) => {
      const on = i + 1 === w;
      (tab.getData('on') as Phaser.GameObjects.Image).setVisible(on);
      (tab.getData('off') as Phaser.GameObjects.Image).setVisible(!on);
      tab.setData('rest', on ? 1.06 : 1);
      if (!this.tweens.isTweening(tab)) tab.setScale(on ? 1.06 : 1);
    });
    fitText(this.worldTitle.setText(this.t(`world.${w}` as 'world.1')), L.width - 60, 42);
    let gate = '';
    if (!worldUnlocked(save, w)) {
      const boss = (w - 1) * WORLD_SIZE;
      gate = save.levels[boss - 1]?.done ? this.t('world.needStars', { n: WORLD_STAR_REQ[w - 1]!, m: totalStars(save) }) : this.t('world.needBoss', { n: boss });
    }
    fitText(this.gateText.setText(gate), L.width - 60, 28);

    this.page.removeAll(true);
    this.cards = [];
    const playNext = levelToPlay(save);
    const fresh = isCalm(this) ? -1 : ((this.registry.get(UNLOCKED_KEY) as number | undefined) ?? -1);
    const cw = (L.width - 40 - 20) / 2;
    const top = L.top + (gate ? 342 : 312);
    const pitch = Math.min(236, (L.bottom - 18 - top) / 5);
    const ch = Math.round(pitch - 18);
    for (let i = 0; i < WORLD_SIZE; i++) {
      const id = (w - 1) * WORLD_SIZE + i + 1;
      const info = levelInfo(id);
      const x = L.cx + (i % 2 === 0 ? -1 : 1) * (cw / 2 + 10);
      const y = top + Math.floor(i / 2) * pitch + pitch / 2;
      const rec = save.levels[id - 1]!;
      const locked = !levelOpen(save, id);
      const next = id === playNext && !locked;
      const look: CardLook = next ? 'next' : locked ? 'locked' : info.boss ? 'boss' : 'open';
      const parts: Phaser.GameObjects.GameObject[] = [artImage(this, 0, 0, `card:${w}:${look}:${cw}x${ch}`, cw, ch, (c) => drawCard(c, cw, ch, w, look))];
      const nx = -cw / 2 + 56;
      parts.push(inkText(this, nx, info.boss ? 12 : -2, `${id}`, id >= 10 ? 62 : 74, locked ? 0xb9a3bd : HEAT.text, true));
      if (info.boss) parts.push(this.add.image(nx, -ch / 2 + 32, 'ic-crown').setScale(0.5).setTint(locked ? 0x9a86a0 : HEAT.gold));
      // The right side: stars over the best run's fuse.
      const mx = 58;
      const unlocking = !locked && id === fresh && !rec.done;
      const reveal: (Phaser.GameObjects.Text | Phaser.GameObjects.Image | Phaser.GameObjects.Container)[] = [];
      if (locked) parts.push(this.add.image(mx, -2, 'ic-lock').setScale(0.72).setTint(0x8f7a99));
      else {
        const sy = -ch / 2 + ch * 0.3;
        for (let k = 0; k < 3; k++) {
          const lit = (rec.stars & (1 << k)) !== 0;
          const star = this.add.image(mx + (k - 1) * 56, sy, lit ? 'star-on' : 'star-off').setScale(0.52);
          parts.push(star);
          reveal.push(star);
          // Earned stars are stamped on once the card has landed.
          if (lit && !isCalm(this)) {
            star.setScale(1.1).setAlpha(0);
            this.tweens.add({ targets: star, scale: 0.52, alpha: 1, delay: 160 + i * 24 + k * 60, duration: 180, ease: 'Cubic.easeIn' });
          }
        }
        const best = inkText(this, mx, ch * 0.1, rec.done ? this.t('levels.best', { n: 100 }) : rec.best > 0 ? this.t('levels.best', { n: rec.best }) : info.intro || info.twists.length ? this.t('levels.new') : '', 30, rec.done ? HEAT.gold : HEAT.text);
        const len = cw - 112 - 56;
        const fuse = new Fuse(this, mx - len / 2, ch * 0.32, len, 0.62);
        fuse.rate = next ? 7 : 0;
        const k = rec.done ? 1 : rec.best / 100;
        fuse.set(0).burnTo(k, 420, 200 + i * 30);
        parts.push(best, fuse);
        reveal.push(best, fuse);
      }
      const card = this.add.container(x, y, parts);
      const hit = touchHitSize(cw, ch);
      card.setSize(hit.width, hit.height).setInteractive({ useHandCursor: true });
      pressable(this, card, () => this.pick(id));
      card.setData('id', id);
      enter(this, card, { dx: dir * 80, dy: dir === 0 ? 40 : 0, delay: i * 22, duration: 240 });
      this.page.add(card);
      this.cards.push(card);
      if (unlocking) {
        // The last finish opened this one: its lock shakes and pops off (once).
        this.registry.remove(UNLOCKED_KEY);
        for (const o of reveal) o.setAlpha(0);
        const lock = this.add.image(mx, -2, 'ic-lock').setScale(0.8);
        card.add(lock);
        const at = 420 + i * 22;
        this.tweens.add({ targets: lock, angle: 14, yoyo: true, repeat: 3, delay: at, duration: 55, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: lock, scale: 1.7, alpha: 0, angle: -25, delay: at + 460, duration: 260, ease: 'Cubic.easeOut', onComplete: () => lock.destroy() });
        this.tweens.add({ targets: reveal, alpha: 1, delay: at + 500, duration: 220 });
        this.time.delayedCall(at + 460, () => {
          if (!card.active) return;
          this.oyun.audio.play('coin', { pitch: 8 });
          this.oyun.platform.haptic('light');
          sparksOf(this).burst(x + mx, y, 26, { speed: 620, life: 0.6 });
        });
      }
    }
  }

  override update(_t: number, delta: number): void {
    this.t0 += delta;
    this.room.update(delta / 1000, Math.pow(1 - ((this.t0 / 600) % 1), 3));
  }

  private pick(id: number): void {
    const save = gameSave(this.oyun).data;
    if (!levelOpen(save, id)) {
      // Locked: shake the card and say what opens it.
      const card = this.cards.find((c) => c.getData('id') === id);
      if (card) {
        this.tweens.killTweensOf(card);
        const restX = (card.getData('restX') as number | undefined) ?? card.x;
        card.setScale(1).setAlpha(1).setX(restX);
        this.tweens.add({ targets: card, x: restX + 14, yoyo: true, repeat: 3, duration: 45, onComplete: () => card.setX(restX) });
      }
      this.oyun.audio.play('hit', { volume: 0.4 });
      this.oyun.platform.haptic('error');
      const w = worldOf(id);
      const msg = !worldUnlocked(save, w) && save.levels[(w - 1) * WORLD_SIZE - 1]?.done ? this.t('world.needStars', { n: WORLD_STAR_REQ[w - 1]!, m: totalStars(save) }) : this.t('levels.locked', { n: Math.min(id - 1, save.unlocked) });
      toast(this, msg);
      this.lockedTaps++;
      return;
    }
    this.oyun.audio.play('tap');
    this.oyun.platform.haptic('light');
    wipeTo(this, SCENES.game, { mode: 'level', level: id, phase: 'ready' } satisfies GameStart);
  }

  private goHome(): void {
    wipeTo(this, SCENES.game, { phase: 'title' } satisfies GameStart);
  }

  protected override testState() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const save = gameSave(this.oyun).data;
    return { unlocked: save.unlocked, cards: this.cards.length, lockedTaps: this.lockedTaps, world: this.world, stars: totalStars(save) };
  }

  protected override testActions() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      pick: (p: unknown) => this.pick(Number(p)),
      world: (p: unknown) => this.showWorld(Math.min(WORLD_COUNT, Math.max(1, Number(p)))),
      back: () => this.back.fire(),
    };
  }
}
