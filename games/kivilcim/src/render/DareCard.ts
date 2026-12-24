/**
 * A friend's challenge, on the title: a sheet with a strip of rose firework paper across it, the
 * height to beat printed on the strip under a string of the same paper flags that mark it in the
 * shaft, and two answers. The card only shows and asks: the caller plays or puts it away.
 */
import type { OyunScene } from '@oyun/core';
import type Phaser from 'phaser';
import type { Dare } from '../sim/dare';
import { HEAT } from '../textures';
import { fitText, inkText, TextPress } from '../ui';
import { BUNTING, flagImage } from './Bunting';
import { isCalm } from './calm';
import { artImage, piece, printedPaper, rgba } from './material';

const H = 766;
const STRIP_H = 224;

export class DareCard {
  private readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Container;
  private readonly play: TextPress;
  private readonly later: TextPress;
  private readonly flags: Phaser.GameObjects.Image[] = [];
  private open = false;

  constructor(
    private readonly scene: OyunScene,
    dare: Dare,
    onPlay: () => void,
    onLater: () => void,
  ) {
    const L = scene.layout;
    const w = L.width - 64;
    const dive = dare.mode === 'dive';
    // The dark around the card is only dark: a challenge is answered, not brushed away.
    const shade = scene.add.rectangle(0, 0, L.width, L.height, 0x0c0216, 0.8).setOrigin(0, 0).setInteractive();
    this.body = scene.add.container(L.cx, L.cy);
    const sheet = piece(scene, 0, 0, w, H, 'label').setInteractive();
    const title = fitText(inkText(scene, 0, -H / 2 + 66, scene.t('dare.title'), 58, HEAT.text, true), w - 80);
    const mode = scene.add.container(0, -H / 2 + 128);
    const icon = scene.add.image(0, 0, dive ? 'ic-dive' : 'ic-endless').setScale(0.5).setTint(HEAT.gold);
    const name = inkText(scene, 0, 0, scene.t(dive ? 'dive.title' : 'hud.endless'), 32, HEAT.gold).setOrigin(0, 0.5);
    const x0 = -(36 + 12 + name.width) / 2;
    icon.setX(x0 + 18);
    name.setX(x0 + 48);
    mode.add([icon, name]);

    const sy = -H / 2 + 170 + STRIP_H / 2;
    const strip = artImage(scene, 0, sy, 'dare-strip', w, STRIP_H, (c) => {
      printedPaper(c, 0, 0, w, STRIP_H, 5);
      const m = c.createLinearGradient(0, 0, 0, STRIP_H);
      m.addColorStop(0, 'rgba(34,8,30,0.25)');
      m.addColorStop(0.55, 'rgba(34,8,30,0.72)');
      m.addColorStop(1, 'rgba(34,8,30,0.4)');
      c.fillStyle = m;
      c.fillRect(0, 0, w, STRIP_H);
      c.fillStyle = rgba(HEAT.brass);
      c.fillRect(0, 0, w, 3);
      c.fillRect(0, STRIP_H - 3, w, 3);
    }, 0);
    const height = fitText(inkText(scene, 0, sy + 22, scene.t('hud.height', { n: dare.height }), 136, HEAT.text, true), w - 90);
    height.setShadow(0, 5, 'rgba(34,8,30,0.9)', 0, false, true);
    this.body.add([sheet, title, mode, strip]);
    // The string of flags hangs across the top of the strip.
    const cord = scene.add.graphics();
    const n = 15;
    const hang = (k: number): number => sy - STRIP_H / 2 + 6 + 20 * Math.sin((Math.PI * k) / (n - 1));
    const fx = (k: number): number => -w / 2 + 24 + (k * (w - 48)) / (n - 1);
    cord.lineStyle(4, 0x2a1238, 0.9);
    for (let k = 1; k < n; k++) cord.lineBetween(fx(k - 1), hang(k - 1), fx(k), hang(k));
    this.body.add(cord);
    for (let k = 0; k < n; k++) {
      const f = flagImage(scene, BUNTING.friend[k % 2]!).setPosition(fx(k), hang(k));
      f.setScale(f.scaleX * 1.15);
      this.flags.push(f);
      this.body.add(f);
    }
    const say = scene.add.text(0, sy + STRIP_H / 2 + 68, scene.t(dive ? 'dare.dive' : 'dare.endless'), { ...name.style.toJSON(), fontSize: '34px', color: rgba(HEAT.text), align: 'center', wordWrap: { width: w - 100 } }).setOrigin(0.5);
    this.play = new TextPress(scene, 0, H / 2 - 190, 400, 108, scene.t('dare.play'), 54, true, onPlay);
    this.later = new TextPress(scene, 0, H / 2 - 76, 300, 76, scene.t('dare.later'), 32, false, onLater);
    this.body.add([height, say, this.play, this.later]);
    this.root = scene.add.container(0, 0, [shade, this.body]).setDepth(310).setVisible(false);
  }

  get shown(): boolean {
    return this.open;
  }

  /** The two buttons (test hook: the same path a finger takes). */
  pressPlay(): void {
    if (this.open) this.play.fire();
  }
  pressLater(): void {
    if (this.open) this.later.fire();
  }

  update(now: number): void {
    if (!this.open || isCalm(this.scene)) return;
    for (let k = 0; k < this.flags.length; k++) this.flags[k]!.setAngle(Math.sin(now / 420 + k * 0.7) * 6);
  }

  show(): void {
    this.open = true;
    this.root.setVisible(true).setAlpha(1);
    this.scene.oyun.audio.play('pop');
    if (isCalm(this.scene)) return;
    const { cy } = this.scene.layout;
    this.root.setAlpha(0);
    this.body.setY(cy + 70);
    this.scene.tweens.add({ targets: this.root, alpha: 1, duration: 140 });
    this.scene.tweens.add({ targets: this.body, y: cy, duration: 240, ease: 'Back.easeOut' });
  }

  /** Answered: it goes for good (each challenge gets its own card). */
  close(): void {
    if (!this.open) return;
    this.open = false;
    const gone = (): void => {
      this.scene.tweens.killTweensOf([this.play, this.later]);
      this.root.destroy();
    };
    if (isCalm(this.scene)) {
      // the button that was pressed is still in its own tap: take the card away after it
      this.root.setVisible(false);
      this.scene.time.delayedCall(1, gone);
      return;
    }
    this.scene.tweens.killTweensOf([this.root, this.body]);
    this.scene.tweens.add({ targets: this.root, alpha: 0, duration: 120, onComplete: gone });
  }
}
