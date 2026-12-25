import Phaser from 'phaser';
import { RACER_ZOOM } from '../art/fxTextures';
import { PALETTE } from '../textures';

/** How many looks a digger can have (cap and trowel … goggles and drill): a card's `look` picks one. */
export const LOOKS = 4;

const K = 1 / RACER_ZOOM;
/** s of one swing, and of its way down */
const SWING = 0.34;
const DOWN = 0.09;

type Mood = 'idle' | 'cheer' | 'sad';

/**
 * One of the two diggers of a live race, standing on (x, y) with its feet: the assistant drawn
 * large. Until the rival is known it is only a dark shape. Moved by hand every frame.
 */
export class Racer {
  readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly head: Phaser.GameObjects.Image;
  private readonly arm: Phaser.GameObjects.Container;
  private readonly sleeve: Phaser.GameObjects.Image;
  private readonly tool: Phaser.GameObjects.Image;
  private mood: Mood = 'idle';
  private look = 1;
  private clock: number;
  private swing = 9;
  private struck = true;
  private land: (() => void) | null = null;

  /** `side` 0: mine, facing right; 1: the rival, facing left */
  constructor(scene: Phaser.Scene, x: number, y: number, private readonly side: 0 | 1, private readonly size = 2, private readonly calm = false) {
    this.clock = side * 1.7;
    this.body = scene.add.image(0, -35, `racer-body-${side}`).setScale(K);
    this.head = scene.add.image(0, -78, 'racer-head-1').setScale(K);
    this.sleeve = scene.add.image(0, 0, `racer-arm-${side}`).setOrigin(0.05, 0.5).setScale(K);
    this.tool = scene.add.image(18, 0, 'racer-tool-1').setOrigin(0.12, 0.5).setScale(K);
    this.arm = scene.add.container(8, -44, [this.sleeve, this.tool]);
    this.root = scene.add.container(x, y, [this.body, this.arm, this.head]);
    this.update(0);
  }

  /** What it wears; `dark`: nobody known yet, only its shape. */
  setLook(look: number, dark = false): this {
    this.look = (Math.abs(look) % LOOKS) + 1;
    this.tool.setTexture(`racer-tool-${this.look}`);
    this.face();
    for (const i of [this.body, this.head, this.sleeve, this.tool]) {
      if (dark) i.setTint(PALETTE.shadow).setTintMode(Phaser.TintModes.FILL).setAlpha(0.8);
      else i.clearTint().setTintMode(Phaser.TintModes.MULTIPLY).setAlpha(1);
    }
    return this;
  }

  setMood(mood: Mood): this {
    this.mood = mood;
    this.face();
    return this;
  }

  /** The mood shows on the face as well as in the stance. */
  private face(): void {
    this.head.setTexture(`racer-head-${this.look}${this.mood === 'idle' ? '' : `-${this.mood}`}`);
  }

  /** One strike; `land` runs when the tool comes down. */
  strike(land?: () => void): void {
    this.swing = 0;
    this.struck = false;
    this.land = land ?? null;
  }

  update(dt: number): void {
    this.clock += dt;
    this.swing += dt;
    const c = this.clock;
    const s = this.swing;
    let hop = 0;
    let lean = 0;
    let arm = 0.5 + Math.sin(c * 2) * 0.07;
    let squash = 1 + Math.sin(c * 3) * 0.015;
    let nod = 0;
    if (s < SWING) {
      const k = s / DOWN;
      arm = k < 1 ? -1.7 + k * 2.6 : 0.9 - ((s - DOWN) / (SWING - DOWN)) * 0.4;
      lean = k < 1 ? 0.13 : 0.05;
    } else if (this.mood === 'cheer') {
      hop = this.calm ? 0 : Math.abs(Math.sin(c * 7)) * 20;
      arm = -2.2 + Math.sin(c * 14) * (this.calm ? 0 : 0.3);
      squash = 1.03;
    } else if (this.mood === 'sad') {
      arm = 1.25;
      lean = 0.07;
      nod = 7;
      squash = 0.96 + Math.sin(c * 1.6) * 0.01;
    }
    if (!this.struck && s >= DOWN) {
      this.struck = true;
      this.land?.();
    }
    const f = this.side === 0 ? 1 : -1;
    this.arm.setRotation(arm);
    this.head.setPosition(nod * 0.4, -78 + nod);
    this.body.y = -35 - hop;
    this.head.y -= hop;
    this.arm.y = -44 - hop;
    this.root.setRotation(lean * f).setScale(f * this.size, this.size * squash);
  }
}
