/**
 * The 7-day gifts: a sheet of seven rockets on the title. Taken ones are burnt out, today's is
 * hot, the last carries the week's trail. The card only shows and asks: the caller claims.
 */
import type { OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import type { CalendarView } from '../sim/calendar';
import { TRAILS } from '../sim/skins';
import { HEAT } from '../textures';
import { fitText, IconTile, inkText, TextPress } from '../ui';
import { fuseRule } from './fuse';
import { isCalm } from './calm';
import { mixColor, piece } from './material';
import { sparksOf } from './sparks';

export class WeekCard {
  private readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Container;
  private btn: TextPress | null = null;
  private readonly spots: { x: number; y: number }[] = [];
  readonly close: IconTile;

  constructor(
    private readonly scene: OyunScene,
    private readonly onClaim: () => void,
    private readonly onWear: () => void,
    onClose: () => void,
  ) {
    const L = scene.layout;
    const shade = scene.add.rectangle(0, 0, L.width, L.height, 0x0c0216, 0.8).setOrigin(0, 0).setInteractive();
    shade.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, onClose);
    this.body = scene.add.container(L.cx, L.cy);
    // the sheet itself takes taps, so only the dark around it closes the card
    const w = L.width - 48;
    const sheet = piece(scene, 0, 0, w, 900, 'label').setInteractive();
    this.close = new IconTile(scene, w / 2 - 66, -384, 'ic-back', onClose, 80);
    this.body.add([sheet, fitText(inkText(scene, -w / 2 + 44, -384, scene.t('week.title'), 58, HEAT.text, true).setOrigin(0, 0.5), w - 220), this.close, fuseRule(scene, -w / 2 + 36, -318, w - 72, 0.7)]);
    this.root = scene.add.container(0, 0, [shade, this.body]).setDepth(300).setVisible(false);
  }

  get shown(): boolean {
    return this.root.visible;
  }

  private readonly cells: Phaser.GameObjects.Container[] = [];

  /** Draw the week. `justTook` = the day claimed a moment ago (it bursts). */
  fill(view: CalendarView, justTook = -1, canWear = false): void {
    for (const c of this.cells) c.destroy();
    this.cells.length = 0;
    this.spots.length = 0;
    const scene = this.scene;
    const w = scene.layout.width - 48;
    const cw = (w - 72 - 2 * 14) / 3;
    const ch = 192;
    view.days.forEach((day, i) => {
      const last = i === 6;
      const x = last ? 0 : -w / 2 + 36 + cw / 2 + (i % 3) * (cw + 14);
      const y = last ? 202 : -200 + Math.floor(i / 3) * (ch + 14);
      const W = last ? w - 72 : cw;
      const H = last ? 168 : ch;
      const hot = day.cell === 'today';
      const taken = day.cell === 'taken';
      const ink = hot ? HEAT.char : taken ? 0x9a86a4 : HEAT.text;
      const cell = scene.add.container(x, y, [piece(scene, 0, 0, W, H, hot ? 'hot' : 'paper', taken ? 0x1c0c2a : last ? 0x5a2038 : HEAT.paper)]);
      cell.add(inkText(scene, last ? -W / 2 + 44 : 0, last ? -36 : -H / 2 + 38, scene.t('week.day', { n: i + 1 }), 28, hot ? HEAT.char : HEAT.ash).setOrigin(last ? 0 : 0.5, 0.5));
      if (day.trail !== null) {
        const t = TRAILS[day.trail]!;
        const g = scene.add.graphics();
        const x0 = W / 2 - 210;
        for (let k = 0; k < 12; k++) g.lineStyle(20 - k * 1.3, mixColor(t.head, t.tail, k / 11), taken ? 0.4 : 1).lineBetween(x0 + 140 - k * 13, (k % 2 ? 1 : -1) * 22, x0 + 127 - k * 13, (k % 2 ? -1 : 1) * 22);
        cell.add([g, scene.add.image(x0 + 150, -22, 'spark-0').setScale(0.9)]);
        cell.add(fitText(inkText(scene, -W / 2 + 44, 14, scene.t(`trail.${t.id}` as 'trail.white'), 40, hot ? HEAT.char : taken ? ink : HEAT.gold, true).setOrigin(0, 0.5), W - 300));
      } else {
        const gx = last ? -W / 2 + 70 : 0;
        cell.add([scene.add.image(last ? gx : -30, last ? 22 : 6, 'gem').setScale(0.72).setAlpha(taken ? 0.4 : 1), inkText(scene, last ? gx + 36 : 0, last ? 22 : 6, `${day.gems}`, 50, ink).setOrigin(0, 0.5)]);
      }
      if (taken) cell.add(scene.add.image(last ? W / 2 - 50 : W / 2 - 40, H / 2 - 36, 'ic-tick').setScale(0.5).setTint(HEAT.gold));
      this.body.add(cell);
      this.cells.push(cell);
      this.spots.push({ x, y });
      if (i === justTook && !isCalm(scene)) {
        cell.setScale(1.14);
        scene.tweens.add({ targets: cell, scale: 1, duration: 260, ease: 'Back.easeOut' });
        sparksOf(scene).burst(scene.layout.cx + x, scene.layout.cy + y, 40, { speed: 820, life: 0.7 });
      }
    });
    const foot = scene.add.container(0, 0);
    this.btn = null;
    if (view.open) {
      this.btn = new TextPress(scene, 0, 362, 380, 100, scene.t('week.claim'), 50, true, this.onClaim);
      foot.add(this.btn);
    } else if (canWear) {
      this.btn = new TextPress(scene, 0, 362, 380, 100, scene.t('week.wear'), 50, true, this.onWear);
      foot.add(this.btn);
    } else foot.add([inkText(scene, 0, 336, scene.t('week.tomorrow'), 36, HEAT.gold), fitText(inkText(scene, 0, 384, scene.t('week.note'), 27, HEAT.ash), w - 90, 27)]);
    this.body.add(foot);
    this.cells.push(foot);
  }

  /** Screen position of a day's cell (gems fly from here). */
  spot(i: number): { x: number; y: number } {
    const s = this.spots[i] ?? { x: 0, y: 0 };
    return { x: this.scene.layout.cx + s.x, y: this.scene.layout.cy + s.y };
  }

  press(): void {
    this.btn?.fire();
  }

  show(): void {
    this.root.setVisible(true).setAlpha(1);
    if (isCalm(this.scene)) return;
    const tw = this.scene.tweens;
    tw.killTweensOf([this.root, this.body]);
    this.root.setAlpha(0);
    this.body.setY(this.scene.layout.cy + 70);
    tw.add({ targets: this.root, alpha: 1, duration: 140 });
    tw.add({ targets: this.body, y: this.scene.layout.cy, duration: 240, ease: 'Back.easeOut' });
  }

  hide(): void {
    if (isCalm(this.scene)) {
      this.root.setVisible(false);
      return;
    }
    this.scene.tweens.killTweensOf([this.root, this.body]);
    this.scene.tweens.add({ targets: this.root, alpha: 0, duration: 120, onComplete: () => this.root.setVisible(false) });
  }
}
