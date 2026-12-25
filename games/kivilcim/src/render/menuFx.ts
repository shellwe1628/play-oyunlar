/**
 * Shared presentation for every screen: the burn between scenes, embers drifting behind the
 * menus, press feel for anything tappable, staggered entrances, count-ups, gems flying to the
 * purse and the award chips. Drawing only: nothing here reaches the sim or the save. With reduced
 * motion (prefers-reduced-motion) the burn becomes a plain fade, entrances and count-ups land at
 * once and ambient motion stands still.
 */
import { getContext } from '@oyun/core';
import Phaser from 'phaser';
import { HEAT, PALETTE } from '../textures';
import { fitText, inkText, type Purse } from '../ui';
import { isCalm } from './calm';
import { grain, noise, piece, strike } from './material';
import { sparksOf } from './sparks';

export { isCalm } from './calm';

const WIPE_KEY = 'kvWipe';
const WIPE_OUT_MS = 140;
const WIPE_IN_MS = 280;
/** Width of the burning rim of the sheet. */
const RIM = 190;

const leavingScenes = new WeakSet<Phaser.Scene>();

/** The burnt rim of a paper sheet: solid sheet on the left, char, then fire, then nothing. */
function ensureRim(scene: Phaser.Scene, h: number): void {
  if (scene.textures.exists('burn-rim')) return;
  const t = scene.textures.createCanvas('burn-rim', RIM, h);
  if (!t) return;
  const c = t.context;
  const r = noise(29);
  const n = 46;
  const edge: number[] = [];
  let v = 0;
  for (let i = 0; i <= n; i++) {
    v = v * 0.55 + (r() - 0.5) * 44;
    edge.push(RIM * 0.55 + v + Math.sin(i * 0.7) * 10);
  }
  const path = (dx: number): void => {
    c.beginPath();
    c.moveTo(-10, 0);
    for (let i = 0; i <= n; i++) c.lineTo(edge[i]! + dx + (i % 2 ? 5 : -5), (i / n) * h);
    c.lineTo(-10, h);
    c.closePath();
  };
  const rings: [number, string][] = [
    [46, 'rgba(255,96,16,0.10)'],
    [32, 'rgba(255,110,20,0.18)'],
    [19, 'rgba(255,128,30,0.42)'],
    [10, 'rgba(255,190,80,0.95)'],
    [5, 'rgba(255,246,205,1)'],
    [0, 'rgba(226,74,18,1)'],
    [-6, 'rgba(96,22,18,1)'],
    [-15, 'rgba(28,8,26,1)'],
  ];
  for (const [dx, col] of rings) {
    path(dx);
    c.fillStyle = col;
    c.fill();
  }
  path(-26);
  c.fillStyle = '#1b0b2e';
  c.fill();
  c.save();
  c.clip();
  grain(c, 0, 0, RIM, h, 0.4);
  c.restore();
  t.refresh();
}

/** A sheet of powder paper wider than the screen, its rim on the right (or the left, flipped). */
function sheetPanel(scene: Phaser.Scene, rimLeft: boolean): Phaser.GameObjects.Container {
  const { width: w, height: h } = getContext(scene.game).info;
  ensureRim(scene, h);
  const body = scene.add.rectangle(0, 0, w + 60, h, 0x1b0b2e).setOrigin(0, 0);
  const rim = scene.add.image(rimLeft ? 0 : w + 60, 0, 'burn-rim').setOrigin(rimLeft ? 1 : 0, 0).setFlipX(rimLeft);
  return scene.add.container(0, 0, [body, rim]).setDepth(5000).setScrollFactor(0);
}

/** The spark that burns the sheet: rides the rim, shedding sparks. */
function burner(scene: Phaser.Scene, panel: Phaser.GameObjects.Container, rimX: number, ms: number): void {
  const { height: h } = getContext(scene.game).info;
  const glow = scene.add.image(rimX, h * 0.72, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb04a).setScale(2.6);
  const core = scene.add.image(rimX, h * 0.72, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff4cc).setScale(0.9);
  panel.add([glow, core]);
  const pool = sparksOf(scene, 5001);
  scene.tweens.add({
    targets: [glow, core],
    y: h * 0.28,
    duration: ms,
    ease: 'Sine.easeInOut',
    onUpdate: (_tw: unknown, target: Phaser.GameObjects.Image) => {
      if (target === core) pool.burst(panel.x + core.x, core.y, 2, { speed: 520, angle: Math.PI, spread: 1.2, life: 0.35 });
    },
  });
}

/**
 * Leave for another scene behind a burning sheet (140 ms, the time the old black fade took).
 * Repeated calls while leaving are ignored. The next scene calls wipeIn() to carry it through.
 */
export function wipeTo(scene: Phaser.Scene, key: string, data?: object): void {
  if (leavingScenes.has(scene)) return;
  leavingScenes.add(scene);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => leavingScenes.delete(scene));
  const go = (): void => {
    scene.registry.set(WIPE_KEY, true);
    scene.scene.start(key, data);
  };
  if (isCalm(scene)) {
    const cam = scene.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, go);
    cam.fadeOut(WIPE_OUT_MS, 0, 0, 0);
    return;
  }
  const w = getContext(scene.game).info.width;
  const panel = sheetPanel(scene, false).setX(-(w + 60 + RIM));
  burner(scene, panel, w + 60 + RIM * 0.55, WIPE_OUT_MS);
  scene.tweens.add({ targets: panel, x: 0, duration: WIPE_OUT_MS, ease: 'Sine.easeIn', onComplete: go });
}

/** Call in create(): if this scene was reached through wipeTo, the sheet burns away. */
export function wipeIn(scene: Phaser.Scene): void {
  if (!scene.registry.get(WIPE_KEY)) return;
  scene.registry.remove(WIPE_KEY);
  if (isCalm(scene)) return;
  const w = getContext(scene.game).info.width;
  const panel = sheetPanel(scene, true);
  // Core fades every scene in from black after create(); under the sheet that would only read
  // as a pause, so it is dropped once (the sheet is the transition).
  scene.events.once(Phaser.Scenes.Events.UPDATE, () => scene.cameras.main.resetFX());
  burner(scene, panel, -RIM * 0.55, WIPE_IN_MS);
  scene.tweens.add({ targets: panel, x: w + RIM + 20, duration: WIPE_IN_MS, ease: 'Cubic.easeOut', onComplete: () => panel.destroy() });
}

/** The same burning sheet inside a scene: `mid` changes what is behind it while it covers everything. */
export function burnOver(scene: Phaser.Scene, mid: () => void): void {
  if (isCalm(scene)) {
    const cam = scene.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      mid();
      cam.fadeIn(WIPE_OUT_MS, 0, 0, 0);
    });
    cam.fadeOut(WIPE_OUT_MS, 0, 0, 0);
    return;
  }
  const w = getContext(scene.game).info.width;
  const over = sheetPanel(scene, false).setX(-(w + 60 + RIM));
  burner(scene, over, w + 60 + RIM * 0.55, WIPE_OUT_MS);
  scene.tweens.add({
    targets: over,
    x: 0,
    duration: WIPE_OUT_MS,
    ease: 'Sine.easeIn',
    onComplete: () => {
      over.destroy();
      const off = sheetPanel(scene, true);
      mid();
      burner(scene, off, -RIM * 0.55, WIPE_IN_MS);
      scene.tweens.add({ targets: off, x: w + RIM + 20, duration: WIPE_IN_MS, ease: 'Cubic.easeOut', onComplete: () => off.destroy() });
    },
  });
}

/** Embers drifting up behind a menu, breathing on the beat. Fixed pool, typed-array state. */
export class Motes {
  private readonly imgs: Phaser.GameObjects.Image[] = [];
  private readonly st: Float32Array;
  private readonly calm: boolean;
  private t = 0;

  constructor(
    scene: Phaser.Scene,
    private readonly w: number,
    private readonly h: number,
    count = 26,
    depth = -96,
  ) {
    this.calm = isCalm(scene);
    this.st = new Float32Array(count * 5);
    for (let i = 0; i < count; i++) {
      // Cheap fixed hash: the same field every visit (and in screenshots).
      const r = (n: number): number => (((i + 1) * 7919 * (n + 3) * 104729) % 1000) / 1000;
      const haze = i % 6 === 0;
      const scale = haze ? 0.7 + r(1) * 0.7 : 0.05 + r(1) * 0.1;
      const alpha = haze ? 0.05 + r(2) * 0.05 : 0.45 + r(2) * 0.45;
      const img = scene.add
        .image(r(3) * w, r(4) * h, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScrollFactor(0)
        .setDepth(depth)
        .setScale(scale)
        .setAlpha(alpha)
        .setTint(i % 3 === 0 ? 0xffd27a : i % 3 === 1 ? 0xff8a2a : 0xe0521c);
      this.imgs.push(img);
      const o = i * 5;
      this.st[o] = 16 + r(5) * (haze ? 14 : 60); // rise px/s
      this.st[o + 1] = r(6) * Math.PI * 2; // sway phase
      this.st[o + 2] = 12 + r(7) * 34; // sway px
      this.st[o + 3] = alpha;
      this.st[o + 4] = scale;
    }
  }

  update(dt: number, pulse: number): void {
    if (this.calm) return;
    this.t += dt;
    const st = this.st;
    for (let i = 0; i < this.imgs.length; i++) {
      const img = this.imgs[i]!;
      const o = i * 5;
      let y = img.y - st[o]! * dt;
      if (y < -60) {
        y += this.h + 120;
        img.x = (img.x + 197) % this.w;
      }
      const sway = Math.cos(this.t * 0.9 + st[o + 1]!) * st[o + 2]! * 0.8 * dt;
      img.setPosition(img.x + sway, y);
      // An ember cools as it climbs.
      const cool = 0.25 + 0.75 * Math.min(1, Math.max(0, y / this.h));
      const tw = 0.7 + 0.3 * Math.sin(this.t * 3.1 + st[o + 1]! * 3);
      img.setAlpha(st[o + 3]! * tw * cool * (1 + pulse * 0.3));
      img.setScale(st[o + 4]! * (1 + pulse * 0.08));
    }
  }
}

type Tappable = Phaser.GameObjects.Container | Phaser.GameObjects.Zone;

/**
 * Press feel for a card, tab or tile that is already interactive: it sinks under the finger,
 * strikes a few sparks, pops on release and fires `onTap` (a drag off cancels). The rest scale is
 * read from the object's data ('rest', default 1), so a selected tile can sit larger.
 */
export function pressable(scene: Phaser.Scene, obj: Tappable, onTap: () => void, visual: Phaser.GameObjects.Container | null = obj instanceof Phaser.GameObjects.Container ? obj : null): void {
  let down = false;
  const rest = (): number => (visual?.getData('rest') as number | undefined) ?? 1;
  const settle = (): void => {
    if (!visual) return;
    scene.tweens.killTweensOf(visual);
    const a = visual.getData('restAlpha') as number | undefined;
    if (a !== undefined) visual.setAlpha(a);
    const x = visual.getData('restX') as number | undefined;
    const y = visual.getData('restY') as number | undefined;
    if (x !== undefined && y !== undefined) visual.setPosition(x, y);
  };
  obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
    down = true;
    getContext(scene.game).audio.unlock();
    if (!visual) return;
    settle();
    const m = visual.getWorldTransformMatrix();
    strike(scene, m.tx, m.ty, visual.width, visual.height, false);
    scene.tweens.add({ targets: visual, scale: rest() * 0.94, duration: 70, ease: 'Quad.easeOut' });
  });
  obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
    if (!down) return;
    down = false;
    if (visual) scene.tweens.add({ targets: visual, scale: rest(), duration: 110 });
  });
  obj.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    if (!down) return;
    down = false;
    if (visual) {
      settle();
      visual.setScale(rest());
    }
    onTap();
    // onTap may have rebuilt the page (and destroyed this object), or started a motion of its
    // own (a locked card shaking): then there is no pop.
    if (!visual || !visual.active || scene.tweens.isTweening(visual)) return;
    visual.setScale(rest() * 1.05);
    scene.tweens.add({ targets: visual, scale: rest(), duration: 200, ease: 'Back.easeOut' });
  });
}

type Movable = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.AlphaSingle;

export interface EnterOptions {
  dx?: number;
  dy?: number;
  /** Start scale as a factor of the rest scale (1 = no scale motion). */
  scale?: number;
  delay?: number;
  duration?: number;
  ease?: string;
}

/**
 * Entrance: the object starts offset / small / clear and eases to where it was placed. Its rest
 * values are stored in its data so a press mid-entrance can settle it. No-op with reduced motion.
 */
export function enter(scene: Phaser.Scene, obj: Movable, o: EnterOptions = {}): void {
  const x = obj.x;
  const y = obj.y;
  const sx = obj.scaleX;
  const sy = obj.scaleY;
  const a = obj.alpha;
  obj.setData('restX', x).setData('restY', y).setData('restAlpha', a);
  if (isCalm(scene)) return;
  const k = o.scale ?? 1;
  obj.setPosition(x + (o.dx ?? 0), y + (o.dy ?? 0)).setScale(sx * k, sy * k).setAlpha(0);
  scene.tweens.add({ targets: obj, x, y, scaleX: sx, scaleY: sy, alpha: a, delay: o.delay ?? 0, duration: o.duration ?? 280, ease: o.ease ?? 'Cubic.easeOut' });
}

/** A number that counts up (or down) into a text. Lands at once with reduced motion. */
export function countUp(scene: Phaser.Scene, text: Phaser.GameObjects.Text, from: number, to: number, fmt: (n: number) => string, duration = 520, delay = 0): void {
  if (isCalm(scene) || from === to) {
    text.setText(fmt(to));
    return;
  }
  text.setText(fmt(from));
  const c = { v: from };
  scene.tweens.add({
    targets: c,
    v: to,
    delay,
    duration,
    ease: 'Cubic.easeOut',
    onUpdate: () => {
      if (text.active) text.setText(fmt(Math.round(c.v)));
    },
    onComplete: () => {
      if (text.active) text.setText(fmt(to));
    },
  });
}

/**
 * Gems leap from (x, y) and fly into the purse, which counts up as each lands. The save already
 * holds the new total: this only shows it.
 */
export function gemsToPurse(scene: Phaser.Scene, purse: Purse, x: number, y: number, total: number): void {
  const from = purse.value;
  const gained = total - from;
  if (isCalm(scene) || gained <= 0) {
    purse.show(total);
    return;
  }
  const n = Math.min(9, Math.max(3, gained));
  const audio = getContext(scene.game).audio;
  let landed = 0;
  for (let k = 0; k < n; k++) {
    const g = scene.add.image(x, y, 'gem').setDepth(1500).setScale(0.3);
    const a = (k / n) * Math.PI * 2 + 0.6;
    const spot = purse.spot;
    scene.tweens.chain({
      targets: g,
      tweens: [
        { x: x + Math.cos(a) * 74, y: y + Math.sin(a) * 54, scale: 0.8, duration: 160, ease: 'Cubic.easeOut' },
        { props: { x: { value: spot.x, ease: 'Sine.easeIn' }, y: { value: spot.y, ease: 'Cubic.easeIn' }, scale: { value: 0.55, ease: 'Linear' } }, duration: 330, delay: k * 42 },
      ],
      onComplete: () => {
        g.destroy();
        landed++;
        if (!purse.active) return;
        purse.show(landed === n ? total : from + Math.round((gained * landed) / n));
        audio.play('coin', { pitch: landed * 1.5, volume: 0.4 });
        sparksOf(scene).burst(purse.spot.x, purse.spot.y, 2, { speed: 200, life: 0.25 });
        scene.tweens.killTweensOf(purse.gem);
        purse.gem.setScale(0.84);
        scene.tweens.add({ targets: purse.gem, scale: 0.62, duration: 180, ease: 'Back.easeOut' });
      },
    });
  }
}

const chips = new WeakMap<Phaser.Scene, Phaser.GameObjects.Container[]>();

export interface Award {
  text: string;
  /** Gems that came with it. */
  gems?: number;
}

/**
 * Award tags (feats, new trails, streak rewards): one paper tag per line, shown one after the
 * other in a single slot at `y` (the bottom edge, clear of the spark and the cards), each sliding
 * in with its star spinning, then fading. Never interactive: a tap goes straight through to the
 * retry / next level.
 */
export function awardChips(scene: Phaser.Scene, lines: readonly Award[], y: number, color: number = PALETTE.gold): void {
  for (const old of chips.get(scene) ?? []) old.destroy();
  const { width } = getContext(scene.game).info;
  const calm = isCalm(scene);
  const list: Phaser.GameObjects.Container[] = [];
  const shown = lines.slice(0, 4);
  const each = shown.length > 1 ? 1250 : 2400;
  shown.forEach((line, i) => {
    const text = fitText(inkText(scene, 0, 0, line.text, 30, HEAT.text), width - (line.gems ? 330 : 220), 30).setOrigin(0, 0.5);
    const pay = line.gems ? inkText(scene, 0, 0, `+${line.gems}`, 32, PALETTE.gem).setOrigin(1, 0.5) : null;
    const w = Math.min(width - 50, text.width + 130 + (pay ? pay.width + 64 : 0));
    const plate = piece(scene, 0, 0, Math.ceil(w / 20) * 20, 64, 'paper');
    const glow = scene.add.image(-w / 2 + 46, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(color).setScale(0.8).setAlpha(0.7);
    const star = scene.add.image(-w / 2 + 46, 0, 'star-on').setScale(0.39);
    text.setX(-w / 2 + 78);
    const chip = scene.add.container(width / 2, y, [plate, glow, star, text]).setDepth(2000).setAlpha(0);
    if (pay) chip.add([pay.setX(w / 2 - 36), scene.add.image(w / 2 - 56 - pay.width, 0, 'gem').setScale(0.5)]);
    list.push(chip);
    const at = i * each;
    if (calm) scene.tweens.add({ targets: chip, alpha: 1, delay: at, duration: 1 });
    else {
      chip.setY(y + 46);
      scene.tweens.add({ targets: chip, y, alpha: 1, delay: at, duration: 260, ease: 'Back.easeOut' });
      star.setScale(0.1).setAngle(-180);
      scene.tweens.add({ targets: star, scale: 0.39, angle: 0, delay: at + 120, duration: 340, ease: 'Back.easeOut' });
      scene.time.delayedCall(at + 300, () => chip.active && sparksOf(scene).burst(chip.x + star.x, y, 8, { speed: 260 }));
      scene.tweens.add({ targets: glow, scale: 1.4, alpha: 0.2, delay: at + 120, duration: 480, ease: 'Cubic.easeOut' });
    }
    // The last chip lingers; the others make room for the next.
    const hold = i === shown.length - 1 ? Math.max(each, 2000) : each - 220;
    scene.tweens.add({ targets: chip, alpha: 0, y: y - 22, delay: at + hold, duration: 200, ease: 'Cubic.easeIn', onComplete: () => chip.destroy() });
  });
  chips.set(scene, list);
}
