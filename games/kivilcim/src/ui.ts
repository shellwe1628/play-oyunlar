import { getContext, touchHitSize } from '@oyun/core';
import Phaser from 'phaser';
import { css } from './render/canvasArt';
import { isHot, piece, pieceKey, strike, type Piece } from './render/material';
import { HEAT, PALETTE } from './textures';

const faceOf = (scene: Phaser.Scene, display: boolean): string => {
  const th = getContext(scene.game).theme;
  return display ? th.displayFamily : th.fontFamily;
};

/** Text over the shaft: an ink outline and a drop shadow, so it reads on any colour. Centre origin. */
export function bigText(scene: Phaser.Scene, x: number, y: number, text: string, size: number, color: number = PALETTE.white, display = size >= 44): Phaser.GameObjects.Text {
  const t = scene.add
    .text(x, y, text, {
      fontFamily: faceOf(scene, display),
      fontSize: `${size}px`,
      fontStyle: '800',
      color: css(color),
      stroke: css(PALETTE.ink),
      strokeThickness: strokeFor(size),
      align: 'center',
      // the display face leans past its last letter
      padding: display ? { left: 4, right: Math.ceil(size * 0.12) } : { left: 0, right: 0 },
    })
    .setOrigin(0.5);
  t.setShadow(0, Math.round(size * 0.07), css(PALETTE.ink, 0.6), 0, true, true);
  return t;
}

const strokeFor = (size: number): number => Math.max(5, Math.round(size * 0.13));

/** Text on the menus' dark paper: no outline, printed flat. `display` = the poster face. */
export function inkText(scene: Phaser.Scene, x: number, y: number, text: string, size: number, color: number = HEAT.text, display = false): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, text, {
      fontFamily: faceOf(scene, display),
      fontSize: `${size}px`,
      fontStyle: '800',
      color: css(color),
      align: 'center',
      padding: display ? { left: 4, right: Math.ceil(size * 0.12) } : { left: 0, right: 0 },
    })
    .setOrigin(0.5)
    .setData('flat', true);
}

/**
 * Shrink a text's font until it fits maxWidth (Turkish lines run long). Uses the font size, not
 * the scale, so pulse tweens on the scale keep working. Returns the text.
 */
export function fitText(t: Phaser.GameObjects.Text, maxWidth: number, base?: number): Phaser.GameObjects.Text {
  let size = base ?? (t.getData('baseSize') as number | undefined) ?? parseInt(String(t.style.fontSize), 10);
  t.setData('baseSize', size);
  t.setFontSize(size);
  const flat = t.getData('flat') === true;
  if (!flat) t.setStroke(t.style.stroke, strokeFor(size));
  while (t.width > maxWidth && size > 18) {
    size -= 2;
    t.setFontSize(size);
    if (!flat) t.setStroke(t.style.stroke, strokeFor(size));
  }
  return t;
}

/** Anything on the title that the hold input must not treat as "press to play". */
export interface MenuHit {
  fire(): void;
  hits(x: number, y: number): boolean;
}

/**
 * A pressable piece of the bench. Sinks under the finger (70 ms), strikes sparks, pops on release;
 * fires on release inside (drag off cancels). `fire()` is the same path the test hook uses.
 * Content is added by the caller, centred on 0,0.
 */
export class Press extends Phaser.GameObjects.Container implements MenuHit {
  readonly plate: Phaser.GameObjects.Image;
  private pressed = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    public boxW: number,
    public boxH: number,
    protected kind: Piece,
    private readonly onTap: () => void,
    protected fill: number = HEAT.paper,
  ) {
    super(scene, x, y);
    this.plate = piece(scene, 0, 0, boxW, boxH, kind, fill);
    this.add(this.plate);
    const hit = touchHitSize(boxW, boxH);
    this.setSize(hit.width, hit.height);
    this.setInteractive({ useHandCursor: true });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      this.pressed = true;
      getContext(scene.game).audio.unlock();
      scene.tweens.killTweensOf(this);
      scene.tweens.add({ targets: this, scale: 0.94, duration: 70, ease: 'Quad.easeOut' });
      const m = this.getWorldTransformMatrix();
      strike(scene, m.tx, m.ty, this.boxW, this.boxH, this.kind === 'hot' || this.kind === 'hotlid' || isHot(this.fill));
    });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      if (!this.pressed) return;
      this.pressed = false;
      scene.tweens.add({ targets: this, scale: 1, duration: 90 });
    });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      if (!this.pressed) return;
      this.pressed = false;
      this.fire();
    });
    scene.add.existing(this);
  }

  /** New size or material (e.g. a rank tag that changes with the rank's name). */
  reshape(w: number, h: number, kind: Piece = this.kind): this {
    this.boxW = w;
    this.boxH = h;
    this.kind = kind;
    const hit = touchHitSize(w, h);
    this.setSize(hit.width, hit.height);
    if (this.input) (this.input.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, hit.width, hit.height);
    this.plate.setTexture(pieceKey(this.scene, w, h, kind, this.fill));
    return this;
  }

  fire(): void {
    if (!this.active || !this.visible) return;
    const ctx = getContext(this.scene.game);
    ctx.audio.play('tap');
    ctx.platform.haptic('light');
    this.scene.tweens.killTweensOf(this);
    this.setScale(1.06);
    this.scene.tweens.add({ targets: this, scale: 1, duration: 200, ease: 'Back.easeOut' });
    this.onTap();
  }

  /** Logical-space hit test (for the hold input: presses on UI do not start or steer a run). */
  hits(x: number, y: number): boolean {
    if (!this.visible || !this.active) return false;
    let vis = this.alpha > 0.05;
    for (let p = this.parentContainer; p; p = p.parentContainer) vis = vis && p.visible && p.alpha > 0.05;
    if (!vis) return false;
    const m = this.getWorldTransformMatrix();
    const hit = touchHitSize(this.boxW, this.boxH);
    return Math.abs(x - m.tx) <= hit.width / 2 + 4 && Math.abs(y - m.ty) <= hit.height / 2 + 4;
  }
}

/** Square icon button: a dark tin lid in a brass rim (the same shape as core's icon buttons). */
export class IconTile extends Press {
  private readonly icon: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number, iconKey: string, onTap: () => void, size = 88) {
    super(scene, x, y, size, size, 'lid', onTap);
    this.icon = scene.add.image(0, 0, iconKey).setScale((size * 0.56) / 72).setTint(HEAT.text);
    this.add(this.icon);
  }

  setIcon(key: string): this {
    this.icon.setTexture(key);
    return this;
  }
}

/** Tube with one line of text on it: hot ones are the call to action. */
export class TextPress extends Press {
  readonly label: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, text: string, size: number, hot: boolean, onTap: () => void) {
    super(scene, x, y, w, h, hot ? 'hot' : 'paper', onTap);
    this.label = fitText(inkText(scene, 0, -1, text, size, hot ? HEAT.char : HEAT.text, size >= 32), w - 56, size);
    if (hot) this.label.setShadow(0, 2, 'rgba(255,240,180,0.75)', 0, false, true);
    this.add(this.label);
  }

  setText(text: string): this {
    fitText(this.label.setText(text), this.boxW - 56);
    return this;
  }
}

/** A title-menu card: a paper tube with its icon, a name and a live one-line status under it. */
export class MenuCard extends Press {
  private readonly icon: Phaser.GameObjects.Image;
  private readonly label: Phaser.GameObjects.Text;
  private readonly sub: Phaser.GameObjects.Text;
  private readonly mark: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, iconKey: string, label: string, onTap: () => void) {
    super(scene, x, y, w, h, 'paper', onTap);
    const narrow = w < 260;
    const ix = -w / 2 + (narrow ? 44 : 60);
    this.icon = scene.add.image(ix, 0, iconKey).setScale(narrow ? 0.54 : 0.68).setTint(HEAT.gold);
    const tx = ix + (narrow ? 28 : 42);
    const maxW = w / 2 - tx - 24;
    this.label = fitText(inkText(scene, tx, -14, label, narrow ? 28 : 34).setOrigin(0, 0.5), maxW);
    this.sub = inkText(scene, tx, 17, '', 22, HEAT.ash).setOrigin(0, 0.5);
    this.sub.setData('maxW', maxW);
    this.mark = scene.add.image(tx, 17, 'star-on').setOrigin(0, 0.5).setVisible(false);
    this.add([this.icon, this.label, this.sub, this.mark]);
  }

  setIcon(key: string): this {
    this.icon.setTexture(key).setAlpha(key === 'ic-lock' ? 0.6 : 1);
    return this;
  }

  /** Status line; `mark` puts a star or a gem before a number. */
  setSub(text: string, mark?: 'star-on' | 'gem'): this {
    const x = this.label.x;
    this.mark.setVisible(mark !== undefined);
    const lead = mark ? 30 : 0;
    if (mark) this.mark.setTexture(mark).setScale(24 / this.mark.width);
    const maxW = (this.sub.getData('maxW') as number) - lead;
    fitText(this.sub.setText(text).setX(x + lead), maxW, 22);
    this.sub.setScale(this.sub.width > maxW ? maxW / this.sub.width : 1);
    return this;
  }
}

/** Gem purse of a menu, top right: the gem, the count, and where flying gems land. */
export class Purse extends Phaser.GameObjects.Container {
  readonly gem: Phaser.GameObjects.Image;
  readonly text: Phaser.GameObjects.Text;
  private shown = 0;

  constructor(scene: Phaser.Scene, right: number, y: number, gems: number) {
    super(scene, right, y);
    this.gem = scene.add.image(0, 0, 'gem').setScale(0.62);
    this.text = inkText(scene, 0, 1, '', 40, PALETTE.gem).setOrigin(1, 0.5);
    this.add([this.gem, this.text]);
    this.show(gems);
    scene.add.existing(this);
  }

  /** Put a number up at once. */
  show(n: number): this {
    this.shown = n;
    this.write(n);
    return this;
  }

  /** Count to a new total (spending: the gem dips; flying gems use show() as they land). */
  countTo(n: number): this {
    if (n === this.shown) return this;
    const from = this.shown;
    this.shown = n;
    const c = { k: 0 };
    this.scene.tweens.add({ targets: c, k: 1, duration: getContext(this.scene.game).reducedMotion ? 1 : 420, ease: 'Cubic.easeOut', onUpdate: () => this.active && this.write(Math.round(from + (this.shown - from) * c.k)), onComplete: () => this.active && this.write(this.shown) });
    return this;
  }

  private write(n: number): void {
    this.text.setText(`${n}`);
    this.gem.setX(-this.text.width - 28);
  }

  get value(): number {
    return this.shown;
  }

  /** Screen position of the gem (flying gems aim here). */
  get spot(): { x: number; y: number } {
    return { x: this.x + this.gem.x, y: this.y };
  }
}

/** A button that names a price: a word, a gem, a number. Hot when it can be paid. */
export class PriceButton extends Press {
  private readonly word: Phaser.GameObjects.Text;
  private readonly gem: Phaser.GameObjects.Image;
  private readonly num: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number, onTap: () => void) {
    super(scene, x, y, w, h, 'paper', onTap);
    this.word = inkText(scene, 0, -1, '', 34);
    this.gem = scene.add.image(0, -1, 'gem').setScale(0.56);
    this.num = inkText(scene, 0, -1, '', 36);
    this.add([this.word, this.gem, this.num]);
  }

  set(text: string, price: number | null, hot: boolean): this {
    this.reshape(this.boxW, this.boxH, hot ? 'hot' : 'paper');
    const ink = css(hot ? HEAT.char : HEAT.text);
    this.word.setText(text).setColor(ink);
    this.num.setText(price === null ? '' : `${price}`).setColor(ink);
    this.gem.setVisible(price !== null);
    const tail = price === null ? 0 : 14 + 36 + 6 + this.num.width;
    fitText(this.word, this.boxW - 60 - tail, 34);
    const x0 = -(this.word.width + tail) / 2;
    this.word.setX(x0 + this.word.width / 2);
    this.gem.setX(x0 + this.word.width + 14 + 18);
    this.num.setX(x0 + this.word.width + 14 + 42 + this.num.width / 2);
    return this;
  }
}
