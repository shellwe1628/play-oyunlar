import { label, skinImage, type OyunScene } from '@oyun/core';
import type Phaser from 'phaser';
import { SFX } from '../sfx';
import { formatOddsNumber } from '../sim/format';
import { BONES, type BoneFind } from '../sim/skeletons';
import { PALETTE } from '../textures';
import { fitText, lang } from '../scenes/ui';
import { boneTexture } from './Skeleton';

const W = 690;
const H = 112;
/** How long the tag can be read, ms. */
const REST = 1700;

interface Host {
  scene: OyunScene;
  /** Where it comes out of (block centre). */
  origin(): { x: number; y: number };
  /** Centre line and lower edge of the tag: the plate of the rare finds, a size smaller. */
  tray(): { x: number; bottom: number };
  /** Where the bone goes: the Museum button. */
  target(): { x: number; y: number };
  /** Something else is on the tray (a rare find's plate, a tip): wait. */
  busy(): boolean;
  landed(): void;
}

/**
 * A bone of a giant comes up: it leaps out of the block, lies on a small paper tag at the
 * last-find strip (whose bone, which bone, its true chance) and flies on into the Museum button.
 * Nothing stops and nothing takes a tap: the digging goes on underneath.
 */
export class BoneFinds {
  private queue: BoneFind[] = [];
  private running = false;

  constructor(private readonly host: Host) {}

  show(b: BoneFind): void {
    this.queue.push(b);
  }

  /** Every frame. */
  update(): void {
    if (this.running || !this.queue.length || this.host.busy()) return;
    this.play(this.queue.shift()!);
  }

  private play(b: BoneFind): void {
    this.running = true;
    const s = this.host.scene;
    const calm = s.oyun.reducedMotion;
    const o = this.host.origin();
    const tray = this.host.tray();
    const y = tray.bottom - H / 2;
    const well = tray.x - W / 2 + 76;
    const t = boneTexture(s, b.skeleton, b.bone);
    const fit = (w: number, h: number): number => Math.min(w / t.box.w, h / t.box.h, 1.6) * t.unit;
    const bone = s.add.image(o.x, o.y + 50, t.key).setDepth(707).setScale(fit(60, 60));
    const box = s.add.container(tray.x, y + 70).setDepth(705).setAlpha(0);
    const x0 = -W / 2 + 152;
    const room = W / 2 - 22 - x0;
    const line = (dy: number, text: string, size: number, color: number, display = false): Phaser.GameObjects.Text => fitText(label(s, x0, dy, text, { size, color, display }).setOrigin(0, 0.5), room);
    const count = label(s, W / 2 - 22, -34, `${b.found}/${b.total}`, { size: 25, color: PALETTE.inkSoft }).setOrigin(1, 0.5);
    box.add([
      skinImage(s, 0, 0, W, H, PALETTE.paper),
      skinImage(s, -W / 2 + 76, 0, 124, H - 20, 0x3a291d, 'face'),
      line(-34, s.t('hall.newBone'), 24, 0xa3402c),
      count,
      line(-1, `${s.t(`giant.${b.skeleton}`)}: ${s.t(`bone.${b.bone}`)}`, 33, PALETTE.ink, true),
      line(33, s.t('bone.odds', { n: formatOddsNumber(BONES.odds, lang(s)) }), 24, PALETTE.inkSoft),
    ]);
    s.oyun.audio.playPreset(SFX.bone);
    s.oyun.platform.haptic('medium');
    s.juice.burst(o.x, o.y + 20, { count: 10, color: 0xe2c896, texture: 'chip', distance: 190 });

    // out of the rock, over it, down onto its tag
    s.tweens.add({ targets: bone, y: o.y - 90, scale: fit(190, 130), angle: calm ? 0 : { from: -40, to: 6 }, duration: 260, ease: 'Back.easeOut' });
    s.tweens.add({ targets: box, y, alpha: 1, delay: 260, duration: 200, ease: 'Cubic.easeOut' });
    s.tweens.add({ targets: bone, x: well, delay: 380, duration: 280, ease: 'Sine.easeInOut' });
    s.tweens.add({ targets: bone, y, scale: fit(104, 74), angle: 0, delay: 380, duration: 280, ease: 'Cubic.easeIn' });
    s.time.delayedCall(660, () => {
      s.oyun.audio.playPreset(SFX.snap, { volume: 0.5, pitch: 4 });
      s.oyun.platform.haptic('light');
      if (!calm) s.tweens.add({ targets: [box, bone], y: '+=7', duration: 60, yoyo: true, ease: 'Quad.easeOut' });
    });
    // and off to the museum
    s.time.delayedCall(660 + REST, () => {
      const to = this.host.target();
      s.tweens.add({ targets: box, alpha: 0, y: y + 24, duration: 180, ease: 'Cubic.easeIn', onComplete: () => box.destroy() });
      s.tweens.add({ targets: bone, x: to.x, duration: 320, ease: 'Sine.easeInOut' });
      s.tweens.add({
        targets: bone, y: to.y, scale: fit(46, 34), duration: 320, ease: 'Back.easeIn',
        onComplete: () => {
          bone.destroy();
          this.running = false;
          this.host.landed();
        },
      });
    });
  }

  get showing(): boolean {
    return this.running;
  }
}
