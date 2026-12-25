/**
 * The live rival in the shaft: a rose wisp at its own height, under every hazard, with its name on a
 * small line behind it. Off the screen it becomes a tag at the edge that says how far. When it
 * crashes it goes up in sparks where it was, and a string of flags hangs at its height: the line to
 * pass.
 */
import type { OyunScene } from '@oyun/core';
import type Phaser from 'phaser';
import type { LiveFoe } from '../sim/foe';
import { lineOver, PX_PER_M } from '../sim/dare';
import { HEAT } from '../textures';
import { bigText, fitText, inkText } from '../ui';
import { Bunting } from './Bunting';
import { isCalm } from './calm';
import { SIDE_COLOR } from './duelArt';
import { GhostView, type GhostFrame } from './GhostView';
import { piece } from './material';

interface Point {
  x: number;
  y: number;
}

export class RivalView {
  private readonly ghost: GhostView;
  private readonly line: Bunting;
  private readonly name: Phaser.GameObjects.Text;
  private readonly tag: Phaser.GameObjects.Container;
  private readonly far: Phaser.GameObjects.Text;
  private readonly arrow: Phaser.GameObjects.Graphics;
  private crashed = false;
  private metres = -1;

  constructor(
    private readonly scene: OyunScene,
    under: Phaser.GameObjects.Container,
    hud: Phaser.GameObjects.Container,
  ) {
    this.line = new Bunting(scene, under, 'friend');
    this.ghost = new GhostView(scene, under, 'rival');
    this.name = bigText(scene, 0, 0, '', 25, SIDE_COLOR.foe).setVisible(false);
    under.add(this.name);
    this.arrow = scene.add.graphics();
    this.arrow.fillStyle(SIDE_COLOR.foe, 1).fillTriangle(-11, 7, 11, 7, 0, -11);
    this.far = inkText(scene, 12, 0, '', 29, SIDE_COLOR.foe);
    this.tag = scene.add.container(0, 0, [piece(scene, 0, 0, 150, 52, 'paper'), this.arrow.setX(-46), this.far]).setVisible(false);
    hud.add(this.tag);
  }

  reset(name: string): void {
    this.crashed = false;
    this.metres = -1;
    this.ghost.reset();
    this.line.hang(null);
    fitText(this.name.setText(name), 250, 25);
    this.name.setVisible(false);
    this.tag.setVisible(false);
  }

  /** Flown past where it crashed: its flags burn off. */
  pass(now: number): void {
    this.line.pass(now);
  }

  /** What the picture shows of it right now (test hook). */
  get state(): { alpha: number; edge: boolean } {
    return { alpha: Math.round(this.ghost.alpha * 100) / 100, edge: this.tag.visible };
  }

  /** `f.at`: the rival's height; true in the frame it crashes. */
  update(foe: LiveFoe, f: GhostFrame, below: number, above: number, to: (x: number, y: number) => Point): boolean {
    const L = this.scene.layout;
    const y = f.at ?? 0;
    const x = foe.xAt(y);
    let burst = false;
    this.ghost.update(foe, f);
    const p = to(x, y);
    const { x: px, y: py } = p;
    if (foe.over && !this.crashed && y >= foe.endY - 1) {
      this.crashed = burst = true;
      this.ghost.burst(f.now, px, py);
      this.line.hang(lineOver(foe.metres), this.name.text, this.scene.t('hud.height', { n: foe.metres }));
    }
    this.line.update(f.track, f.y - below, f.y + above, f.now, f.upright);
    // the name hangs behind the wisp and goes with it where it would sit on the player's spark
    const aside = f.live ? Math.min(1, Math.max(0, (Math.hypot(x - f.x, y - f.y) - 84) / 60)) : 1;
    const a = this.crashed ? 0 : this.ghost.alpha * aside;
    this.name.setVisible(a > 0.05).setAlpha(a);
    if (a > 0.05) {
      const half = this.name.width / 2 + 10;
      this.name.setPosition(Math.min(L.width - half, Math.max(half, x)), -y + 48);
    }
    const top = L.top + 236;
    const bottom = L.bottom - 40;
    const edge = f.live && (py < top - 14 || py > bottom + 26);
    if (edge) {
      const n = Math.max(1, Math.round(Math.abs(y - f.y) / PX_PER_M));
      if (n !== this.metres) this.far.setText(this.scene.t('hud.height', { n }));
      this.metres = n;
      if (!this.tag.visible) {
        this.scene.tweens.killTweensOf(this.tag);
        this.tag.setScale(isCalm(this.scene) ? 1 : 0.4);
        this.scene.tweens.add({ targets: this.tag, scale: 1, duration: 180, ease: 'Back.easeOut' });
      }
      this.arrow.setAngle(py < top ? 0 : 180);
      this.tag.setPosition(Math.min(L.right - 90, Math.max(L.left + 90, px)), py < top ? top + 32 : bottom - 4);
    }
    this.tag.setVisible(edge);
    return burst;
  }
}

/** Colour of a gap: gold in front, rose behind. */
export const gapColor = (m: number): number => (m > 0 ? HEAT.gold : m < 0 ? SIDE_COLOR.foe : HEAT.text);
