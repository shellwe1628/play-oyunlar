/**
 * The two sides of a live race, wherever they meet (lobby, countdown, cards, HUD): you in ember and
 * gold, the rival in rose, as the flags in the shaft are. Names are painted on banners of firework
 * paper, rounds are won in brass rivets, words are said on paper tags.
 */
import type { OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import type { Side } from '../versus';
import { HEAT } from '../textures';
import { bigText, fitText, inkText, Press } from '../ui';
import { drawWisp } from './GhostView';
import { artImage, grain, noise, printedPaper, rgba, rounded } from './material';
import { enter, isCalm } from './menuFx';
import { sparksOf } from './sparks';

export const SIDE_COLOR: Readonly<Record<Side, number>> = { me: HEAT.gold, foe: 0xff9dbd };
const PAPER: Readonly<Record<Side, number>> = { me: 1, foe: 5 };

/** A strip of one side's paper, singed dark in the middle so that a name stands out on it. */
export function paperBand(scene: Phaser.Scene, side: Side, w: number, h: number): Phaser.GameObjects.Image {
  return artImage(scene, 0, 0, `duel-band:${side}:${w}x${h}`, w, h, (c) => {
    c.save();
    c.shadowColor = 'rgba(8,0,16,0.8)';
    c.shadowBlur = 24;
    c.shadowOffsetY = 10;
    c.fillStyle = '#2a0c22';
    c.fillRect(0, 0, w, h);
    c.restore();
    printedPaper(c, 0, 0, w, h, PAPER[side]);
    const m = c.createLinearGradient(0, 0, 0, h);
    m.addColorStop(0, 'rgba(34,8,30,0.2)');
    m.addColorStop(0.5, 'rgba(34,8,30,0.74)');
    m.addColorStop(1, 'rgba(34,8,30,0.35)');
    c.fillStyle = m;
    c.fillRect(0, 0, w, h);
    c.fillStyle = rgba(HEAT.brass);
    c.fillRect(0, 9, w, 2.5);
    c.fillRect(0, h - 11.5, w, 2.5);
  });
}

/** The rival as a picture: the same wisp that climbs beside you. */
export const wispImage = (scene: Phaser.Scene): Phaser.GameObjects.Image => artImage(scene, 0, 0, 'ghost-wisp:rival', 46, 54, (c) => drawWisp(c, 'rival'), 6);

/** Hot iron in a brass collar: the VS between the two. */
export function medal(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container {
  const R = 78;
  const disc = artImage(scene, 0, 0, 'duel-medal', R * 2, R * 2, (c) => {
    c.translate(R, R);
    const ring = (r: number, fill: string | CanvasGradient): void => {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fillStyle = fill;
      c.fill();
    };
    c.save();
    c.shadowColor = 'rgba(8,0,16,0.85)';
    c.shadowBlur = 26;
    c.shadowOffsetY = 8;
    ring(R, rgba(HEAT.brassLo));
    c.restore();
    const brass = c.createLinearGradient(0, -R, 0, R);
    brass.addColorStop(0, rgba(HEAT.brassHi));
    brass.addColorStop(0.4, rgba(HEAT.brass));
    brass.addColorStop(1, rgba(HEAT.brassLo));
    ring(R - 1, brass);
    const tin = c.createRadialGradient(0, 10, 6, 0, 0, R - 12);
    tin.addColorStop(0, '#7a2412');
    tin.addColorStop(0.55, '#3a1020');
    tin.addColorStop(1, '#1b0b2c');
    ring(R - 12, tin);
    c.save();
    c.clip();
    grain(c, -R, -R, R * 2, R * 2, 0.3);
    c.restore();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + 0.39;
      c.fillStyle = rgba(HEAT.brassLo);
      c.beginPath();
      c.arc(Math.cos(a) * (R - 6.5), Math.sin(a) * (R - 6.5) + 0.8, 3.2, 0, Math.PI * 2);
      c.fill();
    }
  });
  const glow = scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(HEAT.ember).setScale(2.3).setAlpha(0.55);
  const word = inkText(scene, -2, -3, 'VS', 74, HEAT.gold, true);
  const g = word.context.createLinearGradient(0, word.height * 0.15, 0, word.height * 0.85);
  g.addColorStop(0, '#fff6cf');
  g.addColorStop(0.45, '#ffd257');
  g.addColorStop(1, '#f0681c');
  word.setFill(g);
  return scene.add.container(x, y, [glow, disc, word]);
}

/** Rounds won: brass rivets that are driven in hot. */
export class Pips extends Phaser.GameObjects.Container {
  private readonly holes: Phaser.GameObjects.Image[] = [];
  private readonly heads: Phaser.GameObjects.Image[] = [];

  constructor(scene: Phaser.Scene, x: number, y: number, need: number, private readonly side: Side, size = 30) {
    super(scene, x, y);
    const step = size * 1.2;
    for (let i = 0; i < need; i++) {
      const px = (i - (need - 1) / 2) * step;
      this.holes.push(artImage(scene, px, 0, `duel-pip:off:${size}`, size, size, (c) => drawPip(c, size, null), 4));
      this.heads.push(artImage(scene, px, 0, `duel-pip:${side}:${size}`, size, size, (c) => drawPip(c, size, side), 4).setVisible(false));
    }
    this.add([...this.holes, ...this.heads]);
    scene.add.existing(this);
  }

  /** `stamp`: the newest one is driven in now. */
  set(won: number, stamp = false): this {
    this.heads.forEach((h, i) => h.setVisible(i < won));
    const last = this.heads[won - 1];
    if (!stamp || !last || isCalm(this.scene)) return this;
    const s = last.scaleX;
    last.setScale(s * 4).setAlpha(0);
    this.scene.tweens.add({
      targets: last,
      scale: s,
      alpha: 1,
      duration: 200,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        if (!last.active) return;
        const m = last.getWorldTransformMatrix();
        sparksOf(this.scene).burst(m.tx, m.ty, 14, { speed: 420, life: 0.4 });
      },
    });
    return this;
  }
}

function drawPip(c: CanvasRenderingContext2D, size: number, side: Side | null): void {
  const r = size / 2;
  const disc = (d: number, dy: number, fill: string | CanvasGradient): void => {
    c.beginPath();
    c.arc(r, r + dy, r - d, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  };
  disc(0, 0, rgba(HEAT.brassLo));
  if (!side) {
    disc(2.5, 0, '#1a0a26');
    disc(r * 0.55, r * 0.2, 'rgba(255,220,190,0.08)');
    return;
  }
  const g = c.createRadialGradient(r * 0.75, r * 0.6, 1, r, r, r);
  const hot = side === 'me' ? ['#fff8d6', '#ffd257', '#e2561a'] : ['#fff0f4', '#ff9dbd', '#b8386e'];
  hot.forEach((col, i) => g.addColorStop(i * 0.5, col));
  disc(2, 0, g);
}

/** A few words on a torn paper tag; the tail points at whoever says them. */
export class Speech {
  private readonly root: Phaser.GameObjects.Container;
  private readonly text: Phaser.GameObjects.Text;

  constructor(
    private readonly scene: OyunScene,
    x: number,
    y: number,
    side: Side,
    depth: number,
  ) {
    const w = 236;
    const h = 70;
    const plate = artImage(scene, 0, 0, `duel-say:${side}`, w, h, (c) => {
      const r = noise(side === 'me' ? 11 : 23);
      c.save();
      c.shadowColor = 'rgba(8,0,16,0.7)';
      c.shadowBlur = 14;
      c.shadowOffsetY = 5;
      c.beginPath();
      const tail = side === 'me' ? 52 : w - 52;
      c.moveTo(2, 2);
      c.lineTo(tail - 15, 1);
      c.lineTo(tail, -17);
      c.lineTo(tail + 15, 1);
      c.lineTo(w - 2, 2);
      // the lower edge is torn, not cut
      for (let k = 0; k <= 26; k++) c.lineTo(w - 2 - (k * (w - 4)) / 26, h - 3 - r() * 7);
      c.closePath();
      c.fillStyle = side === 'me' ? '#ffe9b8' : '#ffd9e4';
      c.fill();
      c.restore();
      c.save();
      c.clip();
      grain(c, 0, -20, w, h + 20, 0.3);
      c.restore();
    });
    this.text = inkText(scene, 0, -2, '', 31, HEAT.char);
    this.root = scene.add.container(x, y, [plate, this.text]).setDepth(depth).setVisible(false);
  }

  /** Where the tail points from now on. */
  move(y: number): void {
    this.root.setY(y);
  }

  hush(y: number): void {
    this.scene.tweens.killTweensOf(this.root);
    this.root.setVisible(false).setY(y);
  }

  say(words: string): void {
    const { root, scene } = this;
    fitText(this.text.setText(words), 204, 31);
    scene.tweens.killTweensOf(root);
    root.setVisible(true).setAlpha(1).setScale(1);
    if (!isCalm(scene)) {
      root.setScale(0.3).setAngle(-9);
      scene.tweens.add({ targets: root, scale: 1, angle: 0, duration: 240, ease: 'Back.easeOut' });
    }
    scene.tweens.add({ targets: root, alpha: 0, delay: 2300, duration: 220, onComplete: () => root.setVisible(false) });
  }
}

/** Six words to call out, on paper keys along the bottom: only while nobody is steering. */
export class WordTray {
  readonly keys: Press[] = [];
  private readonly root: Phaser.GameObjects.Container;
  private restUntil = 0;

  constructor(
    private readonly scene: OyunScene,
    onSay: (e: number) => void,
    depth: number,
  ) {
    const L = scene.layout;
    const w = (L.width - 48 - 20) / 3;
    this.root = scene.add.container(0, 0).setDepth(depth).setVisible(false);
    for (let e = 0; e < 6; e++) {
      const k = new Press(scene, L.cx + ((e % 3) - 1) * (w + 10), L.bottom - (e < 3 ? 152 : 58), w, 84, 'paper', () => {
        const now = performance.now();
        if (now < this.restUntil) return;
        // one word at a time: the server lets no more through
        this.restUntil = now + 1300;
        this.root.setAlpha(0.45);
        onSay(e);
      });
      k.add(fitText(inkText(scene, 0, -1, scene.t(`versus.word.${e}`), 31), w - 44, 31));
      this.keys.push(k);
    }
    this.root.add(this.keys);
  }

  get shown(): boolean {
    return this.root.visible;
  }

  show(on: boolean): void {
    if (on === this.root.visible) return;
    this.root.setVisible(on);
    if (on) this.keys.forEach((k, i) => enter(this.scene, k, { dy: 60, delay: i * 30 }));
  }

  update(now: number): void {
    if (now >= this.restUntil) this.root.setAlpha(1);
  }
}

/** One side's banner of the countdown: the paper strip, its rider, the name, and the rounds won. */
export function nameBanner(scene: OyunScene, side: Side, name: string, need: number, wins: number): Phaser.GameObjects.Container {
  const L = scene.layout;
  const w = L.width + 80;
  const band = paperBand(scene, side, w, 148);
  const text = bigText(scene, 0, -10, name, 58, SIDE_COLOR[side], true);
  fitText(text, L.width - 150, 58);
  const pips = new Pips(scene, (side === 'me' ? -1 : 1) * (L.width / 2 - 76), 40, need, side, 32).set(wins);
  return scene.add.container(L.cx, 0, [band, text, pips]).setAngle(-4);
}

/** A dark well for a row of a card. */
export const well = (scene: Phaser.Scene, x: number, y: number, w: number, h: number): Phaser.GameObjects.Image =>
  artImage(scene, x, y, `duel-well:${w}x${h}`, w, h, (c) => {
    rounded(c, 0, 0, w, h, 8);
    c.fillStyle = 'rgba(12,2,22,0.55)';
    c.fill();
    c.fillStyle = 'rgba(255,220,190,0.12)';
    c.fillRect(8, h - 1.5, w - 16, 1.5);
  }, 0);


/** One flame of a level's heat. */
export const flame = (scene: Phaser.Scene, x: number, y: number, lit: boolean): Phaser.GameObjects.Image =>
  artImage(scene, x, y, `duel-flame:${lit}`, 34, 46, (c) => {
    const tongue = (k: number, fill: string | CanvasGradient): void => {
      c.save();
      c.translate(17, 44);
      c.scale(k, k);
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(-20, 0, -19, -18, -8, -27);
      c.bezierCurveTo(-7, -20, -4, -19, -2, -22);
      c.bezierCurveTo(1, -29, -2, -36, 1, -43);
      c.bezierCurveTo(6, -31, 18, -25, 16, -12);
      c.bezierCurveTo(15, -4, 9, 0, 0, 0);
      c.fillStyle = fill;
      c.fill();
      c.restore();
    };
    if (!lit) return tongue(1, 'rgba(255,220,190,0.13)');
    const g = c.createLinearGradient(0, -43, 0, 0);
    g.addColorStop(0, '#e2481a');
    g.addColorStop(0.6, '#ff8a2a');
    g.addColorStop(1, '#ffd257');
    c.shadowColor = '#ff6a1c';
    c.shadowBlur = 12;
    tongue(1, g);
    c.shadowBlur = 0;
    tongue(0.5, '#fff3c4');
  });
