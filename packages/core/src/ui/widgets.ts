import Phaser from 'phaser';
import type { SfxName } from '../audio/presets';
import { getContext } from '../context';
import { openExternal } from '../link';
import type { HapticKind } from '../platform';
import { MIN_TOUCH, toastY, touchHitSize, type ToastPosition } from './layout';
import { cssColor, shade, type SkinPart, type Theme } from './theme';

const theme = (scene: Phaser.Scene): Theme => getContext(scene.game).theme;

export interface TextOptions {
  size?: number;
  color?: number;
  /** Max line width before wrapping, px. */
  wrap?: number;
  align?: 'left' | 'center' | 'right';
  /** Set in the theme's display face (titles, buttons, big numbers). */
  display?: boolean;
}

/** Rough brightness of a colour, 0..1. */
const luminance = (c: number): number => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

/** Corner cuts of a hewn slab, as parts of the radius: top left, top right, bottom right, bottom left. */
const CUTS = [0.55, 1, 0.45, 0.8] as const;

/**
 * The outline every widget is drawn with: a rounded rectangle, or (theme corner 'cut') a slab with
 * four unequal corners struck off. Use it for a game's own cards, so they match the buttons.
 */
export function platePoints(x: number, y: number, w: number, h: number, r: number): Phaser.Math.Vector2[] {
  const c = Math.min(r, h * 0.3, w * 0.3);
  const [a, b, d, e] = CUTS.map((k) => k * c) as [number, number, number, number];
  const V = (px: number, py: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(px, py);
  return [V(x + a, y), V(x + w - b, y), V(x + w, y + b * 0.8), V(x + w, y + h - d), V(x + w - d * 1.3, y + h), V(x + e, y + h), V(x, y + h - e * 0.7), V(x, y + a * 0.8)];
}

function fillPlate(g: Phaser.GameObjects.Graphics, corner: Theme['corner'], x: number, y: number, w: number, h: number, r: number): void {
  if (corner === 'cut') g.fillPoints(platePoints(x, y, w, h, r), true);
  else g.fillRoundedRect(x, y, w, h, r);
}

/** Texture px per layout px of a painted plate (screens are denser than the 720 px layout). */
const SKIN_SCALE = 1.5;

/** The texture of one painted plate; painted once per size, colour and part. */
function skinTexture(scene: Phaser.Scene, w: number, h: number, fill: number, part: SkinPart): string {
  const skin = theme(scene).skin!;
  const W = Math.round(w);
  const H = Math.round(h);
  const key = `skin:${part}:${W}x${H}:${fill.toString(16)}`;
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, Math.ceil((W + skin.pad * 2) * SKIN_SCALE), Math.ceil((H + skin.pad * 2) * SKIN_SCALE));
  if (!tex) return '__WHITE';
  const ctx = tex.context;
  ctx.scale(SKIN_SCALE, SKIN_SCALE);
  ctx.translate(skin.pad, skin.pad);
  skin.paint(ctx, W, H, fill, part);
  tex.refresh();
  return key;
}

/** A plate in the game's own material (theme `skin`), centred on (x, y). */
export function skinImage(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill: number, part: SkinPart = 'panel'): Phaser.GameObjects.Image {
  return scene.add.image(x, y, skinTexture(scene, w, h, fill, part)).setScale(1 / SKIN_SCALE);
}

/** Themed text, centred origin. Use for every label so the font stays consistent. */
export function label(scene: Phaser.Scene, x: number, y: number, text: string, opts: TextOptions = {}): Phaser.GameObjects.Text {
  const th = theme(scene);
  return scene.add
    .text(x, y, text, {
      fontFamily: opts.display ? th.displayFamily : th.fontFamily,
      fontSize: `${Math.round((opts.size ?? 40) * (opts.display ? 1 : th.fontScale))}px`,
      fontStyle: '800',
      color: cssColor(opts.color ?? th.colors.text),
      align: opts.align ?? 'center',
      ...(opts.wrap ? { wordWrap: { width: opts.wrap, useAdvancedWrap: true } } : {}),
    })
    .setOrigin(0.5);
}

/**
 * A small underlined text link to an outside page (the game's privacy policy on the main menu):
 * opens it with openExternal (system browser in the native apps, a new tab on the web). Fires on
 * release over the link, so a drag that starts on it does not leave the game. The hit area is
 * never smaller than MIN_TOUCH; place it with that much free room around (x, y).
 */
export function linkLabel(scene: Phaser.Scene, x: number, y: number, text: string, url: string, opts: TextOptions = {}): Phaser.GameObjects.Container {
  const th = theme(scene);
  const color = opts.color ?? th.colors.textDim;
  const t = label(scene, 0, 0, text, { size: opts.size ?? 26, color });
  const underline = scene.add.rectangle(0, Math.round(t.height / 2) - 2, t.width, 3, color);
  const c = scene.add.container(x, y, [t, underline]);
  const hit = touchHitSize(t.width + 32, t.height + 16);
  c.setSize(hit.width, hit.height).setInteractive({ useHandCursor: true });
  let pressed = false;
  c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => (pressed = true));
  c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => (pressed = false));
  c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    if (!pressed) return;
    pressed = false;
    getContext(scene.game).audio.play('tap');
    openExternal(url);
  });
  return c;
}

export interface ButtonOptions {
  /** Visual size, lip included; the hit area is never smaller than 88×88. Defaults 380×112. */
  width?: number;
  height?: number;
  variant?: 'primary' | 'secondary';
  /** Face colour instead of the variant's (a claim button in the success colour). */
  color?: number;
  textColor?: number;
  /** Texture key drawn left of the label (a price's coin). */
  icon?: string;
  /** Shown size of the icon, px (default 40). */
  iconSize?: number;
  fontSize?: number;
  /** Sound on tap (default 'tap'); null for none. */
  sfx?: SfxName | null;
  /** Haptic on tap (default 'light'); null for none. */
  haptic?: HapticKind | null;
  /** Phaser key name that also triggers the button, e.g. 'ENTER', 'SPACE', 'ESC'. */
  hotkey?: string;
  /** Rewarded-ad button: a "▶ AD" tag on its top-right corner, so the player knows an ad plays. */
  ad?: boolean;
}

/**
 * Rounded button standing on a darker lip: a press sinks the face into it, release pops it back. Fires on release inside the button
 * (drag off to cancel). The callback is your real handler; expose the same one in testActions().
 */
export class Button extends Phaser.GameObjects.Container {
  private readonly face: Phaser.GameObjects.Container;
  private readonly text: Phaser.GameObjects.Text;
  private readonly plate: { base: Phaser.GameObjects.Graphics; face: Phaser.GameObjects.Graphics };
  private readonly icon: Phaser.GameObjects.Image | null;
  private readonly look: { fill: number; text: number };
  private readonly sink: number;
  private enabled = true;
  private pressed = false;

  private readonly skinned: { base: Phaser.GameObjects.Image; face: Phaser.GameObjects.Image } | null;
  private painted = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    labelText: string,
    private readonly onTap: () => void,
    private readonly opts: ButtonOptions = {},
  ) {
    super(scene, x, y);
    const th = theme(scene);
    const w = opts.width ?? 380;
    const h = opts.height ?? 112;
    const primary = (opts.variant ?? 'primary') === 'primary';
    const fill = opts.color ?? (primary ? th.colors.primary : th.colors.secondary);
    const textColor = opts.textColor ?? (primary ? th.colors.primaryText : th.colors.secondaryText);
    const lip = Math.min(th.depth, h * 0.12);
    this.look = { fill, text: textColor };
    this.sink = lip;

    // the lip stays put; the face (and the words on it) sinks onto it while pressed
    this.plate = { base: scene.add.graphics(), face: scene.add.graphics() };
    this.skinned = th.skin ? { base: skinImage(scene, 0, lip / 2, w, h - lip, fill, 'side'), face: skinImage(scene, 0, -lip / 2, w, h - lip, fill, 'face') } : null;
    this.text = label(scene, 0, -lip / 2, labelText, { size: opts.fontSize ?? 44, color: textColor, display: (opts.fontSize ?? 44) >= 34 });
    this.icon = opts.icon ? scene.add.image(0, -lip / 2, opts.icon) : null;
    if (this.icon) this.icon.setScale((opts.iconSize ?? 40) / Math.max(1, this.icon.width));
    this.face = scene.add.container(0, 0, [this.plate.face, ...(this.skinned ? [this.skinned.face] : []), this.text, ...(this.icon ? [this.icon] : [])]);
    this.paint(fill);
    this.fitLabel();
    this.add([this.plate.base, ...(this.skinned ? [this.skinned.base] : []), this.face]);
    if (opts.ad) this.add(adTag(scene, w / 2 - 12, -h / 2 + 2));

    const hit = touchHitSize(w, h);
    this.setSize(hit.width, hit.height);
    this.setInteractive({ useHandCursor: true });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      if (!this.enabled) return;
      this.pressed = true;
      getContext(scene.game).audio.unlock();
      scene.tweens.killTweensOf(this);
      scene.tweens.add({ targets: this, scale: 0.97, duration: 70, ease: 'Quad.easeOut' });
      this.setSunk(true);
      if (th.skin?.press) {
        const m = this.getWorldTransformMatrix();
        th.skin.press(scene, m.tx, m.ty, w, h, this.painted);
      }
    });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      if (!this.pressed) return;
      this.pressed = false;
      this.setSunk(false);
      scene.tweens.add({ targets: this, scale: 1, duration: 90 });
    });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      if (!this.pressed) return;
      this.pressed = false;
      this.fire();
    });
    if (opts.hotkey && scene.input.keyboard) {
      const event = `keydown-${opts.hotkey}`;
      const handler = (): void => this.fire();
      scene.input.keyboard.on(event, handler);
      this.once(Phaser.GameObjects.Events.DESTROY, () => scene.input.keyboard?.off(event, handler));
    }
    scene.add.existing(this);
  }

  setLabel(text: string): this {
    this.text.setText(text);
    this.fitLabel();
    return this;
  }

  /** Repaint the button (an unaffordable price turns grey); no argument = its own colours again. */
  setLook(fill = this.look.fill, textColor = this.look.text): this {
    this.paint(fill);
    this.text.setColor(cssColor(textColor));
    return this;
  }

  /** Put own art on the button's face (a card-like button): it sinks with the face on a press. */
  put(children: Phaser.GameObjects.GameObject[]): this {
    this.face.add(children);
    return this;
  }

  /** Show or hide the icon; the label takes its room. */
  setIconVisible(on: boolean): this {
    this.icon?.setVisible(on);
    this.fitLabel();
    return this;
  }

  private paint(fill: number): void {
    const th = theme(this.scene);
    this.painted = fill;
    const w = this.opts.width ?? 380;
    const h = this.opts.height ?? 112;
    const lip = this.sink;
    const fh = h - lip;
    const r = Math.min(th.radius, fh / 2);
    const { base, face } = this.plate;
    if (this.skinned) {
      this.skinned.base.setTexture(skinTexture(this.scene, w, fh, fill, 'side'));
      this.skinned.face.setTexture(skinTexture(this.scene, w, fh, fill, 'face'));
      // the words are cut into the material: a lit edge under dark letters, a dark one over light ones
      const dark = luminance(fill) > 0.32;
      this.text.setShadow(0, dark ? 2 : -2, cssColor(dark ? shade(fill, 0.6) : shade(fill, -0.6)), 0, false, true);
      return;
    }
    base.clear();
    if (th.corner === 'cut') {
      // a slab: its side in the same stone, and one lit edge along the top
      base.fillStyle(shade(fill, -0.38), 1).fillPoints(platePoints(-w / 2, -h / 2 + lip, w, fh, th.radius), true);
      face.clear();
      face.fillStyle(shade(fill, 0.42), 1).fillPoints(platePoints(-w / 2, -h / 2, w, fh, th.radius), true);
      face.fillStyle(fill, 1).fillPoints(platePoints(-w / 2, -h / 2 + 4, w, fh - 4, th.radius), true);
      return;
    }
    base.fillStyle(th.colors.shadow, 0.28).fillRoundedRect(-w / 2, -h / 2 + lip + 6, w, fh, r);
    base.fillStyle(shade(fill, -0.32), 1).fillRoundedRect(-w / 2, -h / 2 + lip, w, fh, r);
    face.clear();
    face.fillStyle(fill, 1).fillRoundedRect(-w / 2, -h / 2, w, fh, r);
    face.lineStyle(3, shade(fill, 0.35), 0.9).strokeRoundedRect(-w / 2 + 1.5, -h / 2 + 1.5, w - 3, fh - 3, Math.max(1, r - 1.5));
  }

  /** Words never run over the edge of the button: a long label shrinks to fit, beside its icon. */
  private fitLabel(): void {
    const w = this.opts.width ?? 380;
    const icon = this.icon?.visible ? this.icon : null;
    const room = icon ? icon.displayWidth + 8 : 0;
    this.text.setScale(Math.min(1, (w - 32 - room) / Math.max(1, this.text.width)));
    const all = this.text.displayWidth + room;
    this.text.setX(room / 2);
    icon?.setX(-all / 2 + icon.displayWidth / 2);
  }

  private setSunk(down: boolean): void {
    this.scene.tweens.killTweensOf(this.face);
    this.scene.tweens.add({ targets: this.face, y: down ? this.sink * 0.8 : 0, duration: down ? 50 : 130, ease: down ? 'Quad.easeOut' : 'Back.easeOut' });
  }

  setEnabled(enabled: boolean): this {
    this.enabled = enabled;
    this.setAlpha(enabled ? 1 : 0.45);
    return this;
  }

  /** Same path as a real tap: feedback, then the callback. */
  fire(): void {
    if (!this.enabled || !this.active) return;
    const ctx = getContext(this.scene.game);
    if (this.opts.sfx !== null) ctx.audio.play(this.opts.sfx ?? 'tap');
    if (this.opts.haptic !== null) ctx.platform.haptic(this.opts.haptic ?? 'light');
    this.setSunk(false);
    this.scene.tweens.killTweensOf(this);
    this.setScale(1.05);
    this.scene.tweens.add({ targets: this, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.onTap();
  }
}

export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  onTap: () => void,
  opts: ButtonOptions = {},
): Button {
  return new Button(scene, x, y, text, onTap, opts);
}

/** "▶ AD" pill (core.ad), right edge at `right`, centred on `y`. The triangle is drawn, not a glyph. */
function adTag(scene: Phaser.Scene, right: number, y: number): Phaser.GameObjects.Container {
  const th = theme(scene);
  const text = label(scene, 0, 0, getContext(scene.game).t('core.ad'), { size: 22, color: th.colors.shadow });
  const ph = 36;
  const pw = text.width + 44;
  const c = scene.add.container(right - pw / 2, y);
  const g = scene.add.graphics();
  g.fillStyle(th.colors.accent, 1).fillRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
  g.lineStyle(3, th.colors.shadow, 1).strokeRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
  const x0 = -pw / 2 + 13;
  g.fillStyle(th.colors.shadow, 1).fillTriangle(x0, -7, x0, 7, x0 + 12, 0);
  text.setPosition(x0 + 18 + text.width / 2, -1);
  c.add([g, text]);
  return c;
}

export type IconName = 'pause' | 'play' | 'sound-on' | 'sound-off' | 'home' | 'replay' | 'close' | 'globe' | 'vibrate-on' | 'vibrate-off';

function drawIcon(g: Phaser.GameObjects.Graphics, icon: IconName, color: number, s: number): void {
  g.clear();
  g.fillStyle(color, 1);
  g.lineStyle(s * 0.12, color, 1);
  const u = s / 2;
  switch (icon) {
    case 'pause':
      g.fillRoundedRect(-u * 0.5, -u * 0.55, u * 0.32, u * 1.1, 4).fillRoundedRect(u * 0.18, -u * 0.55, u * 0.32, u * 1.1, 4);
      break;
    case 'play':
      g.fillTriangle(-u * 0.38, -u * 0.55, -u * 0.38, u * 0.55, u * 0.55, 0);
      break;
    case 'sound-on':
    case 'sound-off':
      g.fillRect(-u * 0.6, -u * 0.22, u * 0.3, u * 0.44);
      // the cone: a quad from the box out to its wide mouth
      g.beginPath().moveTo(-u * 0.34, -u * 0.22).lineTo(u * 0.02, -u * 0.54).lineTo(u * 0.02, u * 0.54).lineTo(-u * 0.34, u * 0.22).closePath().fillPath();
      if (icon === 'sound-on') {
        g.beginPath();
        g.arc(u * 0.08, 0, u * 0.28, -0.8, 0.8);
        g.strokePath();
        g.beginPath();
        g.arc(u * 0.08, 0, u * 0.56, -0.8, 0.8);
        g.strokePath();
      } else {
        g.lineBetween(u * 0.24, -u * 0.2, u * 0.64, u * 0.2).lineBetween(u * 0.24, u * 0.2, u * 0.64, -u * 0.2);
      }
      break;
    case 'home':
      g.fillTriangle(-u * 0.6, -u * 0.02, u * 0.6, -u * 0.02, 0, -u * 0.6);
      g.fillRect(-u * 0.42, -u * 0.05, u * 0.84, u * 0.6);
      break;
    case 'replay':
      g.beginPath();
      g.arc(0, 0, u * 0.45, -2.6, 2.2);
      g.strokePath();
      g.fillTriangle(-u * 0.62, -u * 0.5, -u * 0.12, -u * 0.42, -u * 0.5, -u * 0.05);
      break;
    case 'globe':
      // online ranking
      g.lineStyle(s * 0.08, color, 1);
      g.strokeCircle(0, 0, u * 0.55);
      g.strokeEllipse(0, 0, u * 0.5, u * 1.1);
      g.lineBetween(-u * 0.55, 0, u * 0.55, 0);
      g.lineBetween(-u * 0.45, -u * 0.3, u * 0.45, -u * 0.3).lineBetween(-u * 0.45, u * 0.3, u * 0.45, u * 0.3);
      break;
    case 'close':
      g.lineBetween(-u * 0.4, -u * 0.4, u * 0.4, u * 0.4).lineBetween(-u * 0.4, u * 0.4, u * 0.4, -u * 0.4);
      break;
    case 'vibrate-on':
    case 'vibrate-off':
      // a phone with buzz marks on both sides (crossed out when off)
      g.lineStyle(s * 0.08, color, 1);
      g.strokeRoundedRect(-u * 0.24, -u * 0.48, u * 0.48, u * 0.96, u * 0.1);
      g.fillRect(-u * 0.08, u * 0.32, u * 0.16, u * 0.06);
      if (icon === 'vibrate-on') {
        g.lineBetween(-u * 0.42, -u * 0.25, -u * 0.42, u * 0.25).lineBetween(u * 0.42, -u * 0.25, u * 0.42, u * 0.25);
        g.lineBetween(-u * 0.6, -u * 0.14, -u * 0.6, u * 0.14).lineBetween(u * 0.6, -u * 0.14, u * 0.6, u * 0.14);
      } else {
        g.lineStyle(s * 0.1, color, 1);
        g.lineBetween(-u * 0.55, -u * 0.55, u * 0.55, u * 0.55);
      }
      break;
  }
}

/** Icon button: a rounded square on the same lip as Button (visual 96 px, hit area ≥ 88). */
export class IconButton extends Phaser.GameObjects.Container {
  private readonly glyph: Phaser.GameObjects.Graphics;
  private pressed = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private icon: IconName,
    private readonly onTap: () => void,
    private readonly size = 96,
  ) {
    super(scene, x, y);
    const th = theme(scene);
    const bg = scene.add.graphics();
    const fill = th.colors.secondary;
    const lip = Math.min(th.depth, size * 0.1);
    const r = size * 0.32;
    const cut = th.corner === 'cut';
    const art = th.skin ? [skinImage(scene, 0, lip / 2, size, size - lip, fill, 'side'), skinImage(scene, 0, -lip / 2, size, size - lip, fill, 'face')] : [];
    if (!cut) bg.fillStyle(th.colors.shadow, 0.28).fillRoundedRect(-size / 2, -size / 2 + lip + 4, size, size - lip, r);
    bg.fillStyle(shade(fill, -0.32), 1);
    fillPlate(bg, th.corner, -size / 2, -size / 2 + lip, size, size - lip, cut ? th.radius : r);
    bg.fillStyle(fill, 1);
    fillPlate(bg, th.corner, -size / 2, -size / 2, size, size - lip, cut ? th.radius : r);
    if (!cut) bg.lineStyle(3, shade(fill, 0.35), 0.9).strokeRoundedRect(-size / 2 + 1.5, -size / 2 + 1.5, size - 3, size - lip - 3, r - 1.5);
    this.glyph = scene.add.graphics({ y: -lip / 2 });
    drawIcon(this.glyph, icon, th.colors.secondaryText, size * 0.6);
    this.add([bg, ...art, this.glyph]);
    const hit = touchHitSize(size, size);
    this.setSize(hit.width, hit.height);
    this.setInteractive({ useHandCursor: true });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      this.pressed = true;
      getContext(scene.game).audio.unlock();
      scene.tweens.add({ targets: this, scale: 0.9, duration: 70 });
      if (th.skin?.press) {
        const m = this.getWorldTransformMatrix();
        th.skin.press(scene, m.tx, m.ty, size, size, fill);
      }
    });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      if (this.pressed) scene.tweens.add({ targets: this, scale: 1, duration: 90 });
      this.pressed = false;
    });
    this.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      if (!this.pressed) return;
      this.pressed = false;
      this.fire();
    });
    scene.add.existing(this);
  }

  setIcon(icon: IconName): this {
    this.icon = icon;
    drawIcon(this.glyph, icon, theme(this.scene).colors.secondaryText, this.size * 0.6);
    return this;
  }

  get iconName(): IconName {
    return this.icon;
  }

  fire(): void {
    if (!this.active) return;
    const ctx = getContext(this.scene.game);
    ctx.audio.play('tap');
    ctx.platform.haptic('light');
    this.scene.tweens.killTweensOf(this);
    this.setScale(1.12);
    this.scene.tweens.add({ targets: this, scale: 1, duration: 180, ease: 'Back.easeOut' });
    this.onTap();
  }
}

export function iconButton(scene: Phaser.Scene, x: number, y: number, icon: IconName, onTap: () => void, size?: number): IconButton {
  return new IconButton(scene, x, y, icon, onTap, size);
}

/** Speaker icon that toggles and persists mute. */
export function muteButton(scene: Phaser.Scene, x: number, y: number): IconButton {
  const audio = getContext(scene.game).audio;
  const btn: IconButton = iconButton(scene, x, y, audio.muted ? 'sound-off' : 'sound-on', () => {
    const muted = audio.toggleMute();
    btn.setIcon(muted ? 'sound-off' : 'sound-on');
    if (!muted) audio.play('pop');
  });
  return btn;
}

/** Phone icon that toggles and persists vibration (haptics); turning it on gives one light tap. */
export function vibrateButton(scene: Phaser.Scene, x: number, y: number, size?: number): IconButton {
  const ctx = getContext(scene.game);
  const btn: IconButton = iconButton(
    scene,
    x,
    y,
    ctx.vibration.on ? 'vibrate-on' : 'vibrate-off',
    () => {
      const on = ctx.vibration.toggle();
      btn.setIcon(on ? 'vibrate-on' : 'vibrate-off');
      if (on) ctx.platform.haptic('medium');
    },
    size,
  );
  return btn;
}

export interface PanelOptions {
  color?: number;
  alpha?: number;
  radius?: number;
  /** Outline colour (default: the theme's line); null for none. */
  line?: number | null;
}

/** Rounded card with a lip, a thin outline and a soft shadow, centred on (x, y). Add children with panel.add(). */
export function panel(scene: Phaser.Scene, x: number, y: number, width: number, height: number, opts: PanelOptions = {}): Phaser.GameObjects.Container {
  const th = theme(scene);
  const r = opts.radius ?? th.radius;
  const g = scene.add.graphics();
  const color = opts.color ?? th.colors.surface;
  const alpha = opts.alpha ?? 1;
  const line = opts.line === undefined ? th.colors.line : opts.line;
  if (th.skin && alpha === 1) return scene.add.container(x, y, [skinImage(scene, 0, 0, width, height, color, 'panel')]);
  if (th.corner === 'cut') {
    if (alpha === 1 && th.depth > 0) g.fillStyle(shade(color, -0.3), 1).fillPoints(platePoints(-width / 2, -height / 2 + th.depth * 0.8, width, height, r), true);
    g.fillStyle(color, alpha).fillPoints(platePoints(-width / 2, -height / 2, width, height, r), true);
    return scene.add.container(x, y, [g]);
  }
  g.fillStyle(th.colors.shadow, 0.3 * alpha).fillRoundedRect(-width / 2, -height / 2 + th.depth + 8, width, height, r);
  if (alpha === 1 && th.depth > 0) g.fillStyle(shade(line ?? color, -0.25), 1).fillRoundedRect(-width / 2, -height / 2 + th.depth * 0.8, width, height, r);
  g.fillStyle(color, alpha).fillRoundedRect(-width / 2, -height / 2, width, height, r);
  if (line !== null) g.lineStyle(4, line, alpha).strokeRoundedRect(-width / 2 + 2, -height / 2 + 2, width - 4, height - 4, Math.max(1, r - 2));
  return scene.add.container(x, y, [g]);
}

export interface ProgressBarOptions {
  color?: number;
  background?: number;
  /** Start value 0..1. */
  value?: number;
}

/** Horizontal bar, centred on (x, y). setValue(v) with v in 0..1. */
export class ProgressBar extends Phaser.GameObjects.Container {
  private readonly fill: Phaser.GameObjects.Graphics;
  private current: number;
  private shown: number;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private readonly barWidth: number,
    private readonly barHeight: number,
    private readonly opts: ProgressBarOptions = {},
  ) {
    super(scene, x, y);
    const th = theme(scene);
    const bg = scene.add.graphics();
    bg.fillStyle(opts.background ?? th.colors.shadow, th.corner === 'cut' ? 1 : 0.7);
    if (th.corner === 'cut') {
      bg.fillRect(-barWidth / 2, -barHeight / 2, barWidth, barHeight);
      // a groove: its upper wall in shadow, its lower lip catching the light
      bg.fillStyle(0x000000, 0.35).fillRect(-barWidth / 2, -barHeight / 2, barWidth, Math.max(2, barHeight * 0.18));
      bg.fillStyle(0xffffff, 0.16).fillRect(-barWidth / 2, barHeight / 2, barWidth, 2);
    }
    else bg.fillRoundedRect(-barWidth / 2, -barHeight / 2, barWidth, barHeight, barHeight / 2);
    this.fill = scene.add.graphics();
    this.add([bg, this.fill]);
    this.current = Math.min(1, Math.max(0, opts.value ?? 1));
    this.shown = this.current;
    this.redraw();
    scene.add.existing(this);
  }

  get value(): number {
    return this.current;
  }

  /** Set 0..1. animate=true eases toward the value over ~200 ms. */
  setValue(value: number, animate = false): this {
    this.current = Math.min(1, Math.max(0, value));
    if (!animate) {
      this.shown = this.current;
      this.redraw();
      return this;
    }
    this.scene.tweens.addCounter({
      from: this.shown,
      to: this.current,
      duration: 200,
      ease: 'Cubic.easeOut',
      onUpdate: (tw) => {
        this.shown = tw.getValue() ?? this.current;
        this.redraw();
      },
    });
    return this;
  }

  private redraw(): void {
    const th = theme(this.scene);
    const w = this.barWidth;
    const h = this.barHeight;
    const inner = Math.max(0, (w - 8) * this.shown);
    this.fill.clear();
    if (inner <= 0) return;
    if (th.corner === 'cut') {
      const c = this.opts.color ?? th.colors.accent;
      const l = w * this.shown;
      this.fill.fillStyle(c, 1).fillRect(-w / 2, -h / 2, l, h);
      this.fill.fillStyle(shade(c, 0.4), 0.8).fillRect(-w / 2, -h / 2 + h * 0.12, l, h * 0.22);
      this.fill.fillStyle(shade(c, -0.35), 0.8).fillRect(-w / 2, h / 2 - h * 0.2, l, h * 0.2);
      if (this.shown < 1 && l > 6) this.fill.fillStyle(shade(c, 0.7), 1).fillRect(-w / 2 + l - 3, -h / 2, 3, h);
      return;
    }
    this.fill.fillStyle(this.opts.color ?? th.colors.accent, 1).fillRoundedRect(-w / 2 + 4, -h / 2 + 4, Math.max(inner, h - 8), h - 8, (h - 8) / 2);
    // a light edge along the top, so the bar reads as a tube
    if (h >= 18 && inner > h) this.fill.fillStyle(0xffffff, 0.3).fillRoundedRect(-w / 2 + h / 2, -h / 2 + 6, inner - h + 8, Math.max(3, h * 0.16), Math.max(1, h * 0.08));
  }
}

export function progressBar(scene: Phaser.Scene, x: number, y: number, width: number, height: number, opts?: ProgressBarOptions): ProgressBar {
  return new ProgressBar(scene, x, y, width, height, opts);
}

export interface ToastOptions {
  /** ms on screen. Default 1600. */
  duration?: number;
  color?: number;
  /**
   * Where the toast sits. Default `'center'` (middle of the safe area), clear of the top HUD band
   * and of bottom controls. `'top'` = just under the safe top edge (the old default), `'bottom'`,
   * or a centre y in logical px. Always clamped inside the safe area.
   */
  position?: ToastPosition;
}

const toasts = new WeakMap<Phaser.Scene, Phaser.GameObjects.Container>();

/** Short message that fades in (default: mid-screen, see `position`). A new toast replaces the old one. */
export function toast(scene: Phaser.Scene, text: string, opts: ToastOptions = {}): Phaser.GameObjects.Container {
  const ctx = getContext(scene.game);
  toasts.get(scene)?.destroy();
  const { width, height } = ctx.info;
  const safe = ctx.safeArea();
  const t = label(scene, 0, 0, text, { size: 36, color: ctx.theme.colors.onSurface, wrap: width - 160 });
  const w = Math.min(width - 80, t.width + 80);
  const h = Math.max(MIN_TOUCH * 0.9, t.height + 40);
  const y = toastY(opts.position, { top: safe.top, bottom: height - safe.bottom }, h);
  const box = panel(scene, width / 2, y + 24, w, h, { color: opts.color ?? ctx.theme.colors.surface });
  box.add(t).setDepth(2000).setAlpha(0);
  toasts.set(scene, box);
  scene.tweens.add({ targets: box, y, alpha: 1, duration: 220, ease: 'Back.easeOut' });
  scene.tweens.add({
    targets: box,
    alpha: 0,
    y: y - 24,
    delay: opts.duration ?? 1600,
    duration: 240,
    onComplete: () => box.destroy(),
  });
  return box;
}

/** Red dot with a number (or empty) for "something to collect here"; add it to a button. */
export function badge(scene: Phaser.Scene, x: number, y: number, text = ''): Phaser.GameObjects.Container {
  const th = theme(scene);
  const t = label(scene, 0, -1, text, { size: 24, color: 0xffffff });
  const w = Math.max(34, t.width + 20);
  const g = scene.add.graphics();
  g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2 - 4, -21, w + 8, 42, 21);
  g.fillStyle(th.colors.danger, 1).fillRoundedRect(-w / 2, -17, w, 34, 17);
  return scene.add.container(x, y, [g, t]);
}

export interface TabsOptions {
  width?: number;
  height?: number;
  fontSize?: number;
}

/** A row of equal tabs in one track, centred on (x, y); the chosen one is filled. */
export class Tabs extends Phaser.GameObjects.Container {
  private readonly labels: Phaser.GameObjects.Text[];
  private readonly thumb: Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;
  private readonly cell: number;
  private readonly n: number;
  private chosen: number;

  constructor(scene: Phaser.Scene, x: number, y: number, names: readonly string[], chosen: number, private readonly onPick: (i: number) => void, opts: TabsOptions = {}) {
    super(scene, x, y);
    const th = theme(scene);
    const w = opts.width ?? 600;
    const h = Math.max(MIN_TOUCH, opts.height ?? MIN_TOUCH);
    const r = Math.min(th.radius, h / 2);
    this.n = names.length;
    this.cell = w / names.length;
    this.chosen = chosen;
    const track = scene.add.graphics();
    const cut = th.corner === 'cut';
    track.fillStyle(cut ? th.colors.shadow : th.colors.surface, cut ? 0.38 : 1);
    fillPlate(track, th.corner, -w / 2, -h / 2, w, h, r);
    if (!cut) track.lineStyle(4, th.colors.line, 1).strokeRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, Math.max(1, r - 2));
    if (th.skin) {
      track.clear();
      this.add(skinImage(scene, 0, 0, w, h, th.colors.shadow, 'track'));
      this.thumb = skinImage(scene, 0, 0, this.cell, h, th.colors.primary, 'face');
    } else {
      const g = scene.add.graphics().fillStyle(th.colors.primary, 1);
      if (cut) fillPlate(g, 'cut', -this.cell / 2, -h / 2, this.cell, h, r);
      else g.fillRoundedRect(-this.cell / 2 + 8, -h / 2 + 8, this.cell - 16, h - 16, Math.max(1, r - 8));
      this.thumb = g;
    }
    this.add([track, this.thumb]);
    this.labels = names.map((n, i) => {
      const t = label(scene, this.at(i), 0, n, { size: opts.fontSize ?? 32 });
      t.setScale(Math.min(1, (this.cell - 28) / Math.max(1, t.width)));
      const hit = scene.add.zone(this.at(i), 0, this.cell, h).setInteractive({ useHandCursor: true });
      hit.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => this.pick(i));
      this.add([t, hit]);
      return t;
    });
    this.place(false);
    scene.add.existing(this);
  }

  get value(): number {
    return this.chosen;
  }

  /** Same path as a tap. */
  pick(i: number): void {
    if (i === this.chosen || i < 0 || i >= this.labels.length) return;
    this.chosen = i;
    const ctx = getContext(this.scene.game);
    ctx.audio.play('tap');
    ctx.platform.haptic('light');
    this.place(true);
    this.onPick(i);
  }

  private at(i: number): number {
    return this.cell * (i + 0.5 - this.n / 2);
  }

  private place(animate: boolean): void {
    const th = theme(this.scene);
    this.labels.forEach((t, i) => t.setColor(cssColor(i === this.chosen ? th.colors.primaryText : th.corner === 'cut' ? th.colors.textDim : th.colors.onSurfaceDim)));
    const x = this.at(this.chosen);
    if (animate) this.scene.tweens.add({ targets: this.thumb, x, duration: 200, ease: 'Back.easeOut' });
    else this.thumb.setX(x);
  }
}

export function tabs(scene: Phaser.Scene, x: number, y: number, names: readonly string[], chosen: number, onPick: (i: number) => void, opts?: TabsOptions): Tabs {
  return new Tabs(scene, x, y, names, chosen, onPick, opts);
}
