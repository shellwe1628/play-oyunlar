/**
 * A window into the shaft, for the live race's lobby: your spark and a rival climb side by side,
 * now one in front, now the other. The walls slide down as two printed strips.
 */
import type { OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import { HEAT } from '../textures';
import { SIDE_COLOR, wispImage } from './duelArt';
import { art, artImage, printedPaper, rgba } from './material';
import { isCalm } from './menuFx';

/** px/s the shaft slides by. */
const SPEED = 250;
/** How far back a trail is drawn: seconds, and points on the way. */
const TAIL = 1.1;
const POINTS = 44;
const PITCH = 150;
const M = 14;

/** A zigzag between -1 and 1 with uneven legs, the same for ever. */
function zigzag(t: number, seed: number): number {
  const p = t * 0.72 + 0.1 * Math.sin(t * 1.7 + seed) + seed;
  const f = p - Math.floor(p);
  return f < 0.5 ? f * 4 - 1 : 3 - f * 4;
}

export class RaceWindow extends Phaser.GameObjects.Container {
  private readonly walls: Phaser.GameObjects.TileSprite[];
  private readonly trails: Phaser.GameObjects.Graphics;
  private readonly mine: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly foe: Phaser.GameObjects.Image;
  private readonly calm: boolean;
  private readonly iw: number;
  private readonly ih: number;
  private t = 5.2;

  constructor(scene: OyunScene, x: number, y: number, w: number, h: number) {
    super(scene, x, y);
    this.calm = isCalm(scene);
    const iw = (this.iw = w - M * 2);
    const ih = (this.ih = h - M * 2);
    const back = artImage(scene, 0, 0, `race-window:${w}x${h}`, w, h, (c) => {
      c.save();
      c.shadowColor = 'rgba(8,0,16,0.8)';
      c.shadowBlur = 24;
      c.shadowOffsetY = 8;
      c.fillStyle = rgba(HEAT.brassLo);
      c.fillRect(0, 0, w, h);
      c.restore();
      const g = c.createLinearGradient(0, M, 0, M + ih);
      g.addColorStop(0, '#160828');
      g.addColorStop(1, '#4a1636');
      c.fillStyle = g;
      c.fillRect(M, M, iw, ih);
      const r = c.createRadialGradient(w / 2, h, 10, w / 2, h, iw * 0.55);
      r.addColorStop(0, 'rgba(255,120,44,0.45)');
      r.addColorStop(1, 'rgba(255,120,44,0)');
      c.fillStyle = r;
      c.fillRect(M, M, iw, ih);
    });
    const wall = Math.round(iw * 0.2);
    this.walls = [true, false].map((left) => {
      const key = art(scene, `race-wall:${left}:${wall}`, wall, PITCH, (c) => {
        const at = (px: number): number => (left ? px : wall - px);
        const edge = (): void => {
          c.moveTo(at(wall * 0.45), 0);
          c.lineTo(at(wall - 5), PITCH * (left ? 0.5 : 0.3));
          c.lineTo(at(wall * 0.45), PITCH);
        };
        c.save();
        c.beginPath();
        c.moveTo(at(0), 0);
        c.lineTo(at(wall * 0.45), 0);
        edge();
        c.lineTo(at(0), PITCH);
        c.closePath();
        c.clip();
        printedPaper(c, 0, 0, wall, PITCH, left ? 1 : 5);
        c.restore();
        c.beginPath();
        edge();
        c.strokeStyle = '#ffc06a';
        c.lineWidth = 4;
        c.stroke();
      }, 0);
      const k = wall / scene.textures.getFrame(key).width;
      return scene.add.tileSprite((left ? -1 : 1) * (iw / 2 - wall / 2), 0, wall, ih, key).setTileScale(k);
    });
    this.trails = scene.add.graphics();
    this.glow = scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(HEAT.ember).setScale(1.1);
    this.mine = artImage(scene, 0, 0, 'race-spark', 32, 32, (c) => {
      const g = c.createRadialGradient(16, 16, 2, 16, 16, 16);
      g.addColorStop(0, '#fffdf0');
      g.addColorStop(0.5, '#ffe08a');
      g.addColorStop(1, '#ff8a2a');
      c.fillStyle = g;
      c.beginPath();
      c.arc(16, 16, 15, 0, Math.PI * 2);
      c.fill();
    });
    this.foe = wispImage(scene);
    const frame = artImage(scene, 0, 0, `race-frame:${w}x${h}`, w, h, (c) => {
      const bar = c.createLinearGradient(0, 0, 0, h);
      bar.addColorStop(0, rgba(HEAT.brassHi));
      bar.addColorStop(0.2, rgba(HEAT.brass));
      bar.addColorStop(1, rgba(HEAT.brassLo));
      c.beginPath();
      c.rect(0, 0, w, h);
      c.rect(M, M, iw, ih);
      c.fillStyle = bar;
      c.fill('evenodd');
      c.strokeStyle = 'rgba(20,4,30,0.8)';
      c.lineWidth = 3;
      c.strokeRect(M, M, iw, ih);
      c.lineWidth = 2;
      c.strokeRect(1, 1, w - 2, h - 2);
      for (const px of [M / 2, w / 2, w - M / 2]) {
        for (const py of [M / 2, h - M / 2]) {
          c.fillStyle = rgba(HEAT.brassLo);
          c.beginPath();
          c.arc(px, py, 4.5, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = rgba(HEAT.brassHi);
          c.beginPath();
          c.arc(px, py - 1, 3, 0, Math.PI * 2);
          c.fill();
        }
      }
    }, 4);
    this.add([back, ...this.walls, this.trails, this.glow, this.mine, this.foe, frame]);
    scene.add.existing(this);
    this.place();
  }

  override update(dt: number): void {
    if (this.calm) return;
    this.t += dt;
    this.place();
  }

  private place(): void {
    const { t, ih, trails } = this;
    // (whole pitches of the texture: the number stays small however long the lobby is open)
    for (const w of this.walls) w.tilePositionY = -(((t * SPEED) % PITCH) / w.tileScaleY);
    const lead = Math.sin(t * 0.55) * ih * 0.17;
    trails.clear();
    this.fly(-0.07, 0.13, -ih * 0.12 - lead, SIDE_COLOR.me, this.mine);
    this.fly(0.07, 0.61, -ih * 0.12 + lead, SIDE_COLOR.foe, this.foe);
    this.glow.setPosition(this.mine.x, this.mine.y);
  }

  private fly(side: number, seed: number, y: number, color: number, head: Phaser.GameObjects.Image): void {
    const { t, iw, ih, trails: g } = this;
    const amp = iw * 0.19;
    const xAt = (s: number): number => iw * side + zigzag(s, seed) * amp;
    let px = xAt(t);
    let py = y;
    head.setPosition(px, py);
    for (let k = 1; k <= POINTS; k++) {
      const back = (k / POINTS) * TAIL;
      const x = xAt(t - back);
      const yy = y + back * SPEED;
      if (yy > ih / 2 - 2) break;
      const a = 1 - k / POINTS;
      g.lineStyle(3 + 9 * a, color, 0.75 * a);
      g.lineBetween(px, py, x, yy);
      px = x;
      py = yy;
    }
  }
}
