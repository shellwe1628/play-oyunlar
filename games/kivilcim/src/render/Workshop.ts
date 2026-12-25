/**
 * The room behind every menu: a fireworks maker's bench at night. One baked picture (plum dark,
 * far shells bursting in the smoke, forge light low on one side, racks of rockets and mortar
 * tubes along the floor) with embers drifting over it and the forge breathing on the beat.
 */
import Phaser from 'phaser';
import { ensureCanvasArt } from './canvasArt';
import { grain, noise, rgba, WORLD_PAPER } from './material';
import { isCalm, Motes } from './menuFx';

export class Workshop {
  private readonly motes: Motes;
  private readonly forge: Phaser.GameObjects.Image;
  private readonly calm: boolean;
  private t = 0;

  constructor(scene: Phaser.Scene, w: number, h: number) {
    ensureCanvasArt(scene);
    if (!scene.textures.exists('workshop')) {
      const t = scene.textures.createCanvas('workshop', w, h);
      if (t) {
        paintRoom(t.context, w, h);
        t.refresh();
      }
    }
    scene.add.image(0, 0, 'workshop').setOrigin(0, 0).setDepth(-100).setScrollFactor(0);
    this.forge = scene.add.image(w * 0.86, h + 30, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff6a1c).setDepth(-99).setScale(7, 5).setAlpha(0.3);
    this.motes = new Motes(scene, w, h);
    this.calm = isCalm(scene);
  }

  update(dt: number, pulse: number): void {
    this.motes.update(dt, pulse);
    if (this.calm) return;
    this.t += dt;
    this.forge.setAlpha(0.26 + 0.05 * Math.sin(this.t * 2.3) + 0.03 * Math.sin(this.t * 7.1) + 0.05 * pulse);
  }
}

function paintRoom(c: CanvasRenderingContext2D, w: number, h: number): void {
  const r = noise(5);
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#1c0c31');
  sky.addColorStop(0.45, '#27103d');
  sky.addColorStop(0.8, '#3a1640');
  sky.addColorStop(1, '#4a1a35');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  // Smoke lit from below.
  for (let i = 0; i < 16; i++) {
    const x = r() * w;
    const y = h * (0.15 + r() * 0.8);
    const s = 120 + r() * 220;
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, `rgba(150,60,90,${0.05 + r() * 0.06})`);
    g.addColorStop(1, 'rgba(150,60,90,0)');
    c.fillStyle = g;
    c.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // Two far shells, long since burst: willow strands hanging in the smoke.
  shell(c, w * 0.17, h * 0.2, 170, 0xffb45a, 0.2, r);
  shell(c, w * 0.88, h * 0.44, 210, 0xff7a3a, 0.16, r);
  const forge = c.createRadialGradient(w * 0.86, h + 20, 20, w * 0.86, h + 20, w * 1.05);
  forge.addColorStop(0, 'rgba(255,120,40,0.42)');
  forge.addColorStop(0.4, 'rgba(210,60,30,0.16)');
  forge.addColorStop(1, 'rgba(210,60,30,0)');
  c.fillStyle = forge;
  c.fillRect(0, 0, w, h);
  // The floor: rockets on sticks and mortar tubes, dark against the forge.
  let x = -14;
  while (x < w + 20) {
    const tw = 20 + r() * 34;
    const th = 54 + r() * 96;
    const warm = Math.max(0, 1 - Math.abs(x - w * 0.86) / (w * 0.8));
    const top = h - th;
    const body = c.createLinearGradient(x, 0, x + tw, 0);
    body.addColorStop(0, '#1a0a2a');
    body.addColorStop(0.8, '#2b1036');
    body.addColorStop(1, `rgb(${70 + warm * 130},${26 + warm * 44},${48})`);
    if (r() < 0.45) {
      // rocket: cone, tube, a band of its maker's paper
      c.fillStyle = body;
      c.beginPath();
      c.moveTo(x - 3, top);
      c.lineTo(x + tw / 2, top - tw * 0.95);
      c.lineTo(x + tw + 3, top);
      c.closePath();
      c.fill();
    }
    c.fillStyle = body;
    c.fillRect(x, top, tw, th + 4);
    const p = WORLD_PAPER[Math.floor(r() * 5)]!;
    c.fillStyle = rgba(p.ground, 0.34);
    c.fillRect(x, top + 14, tw, 15);
    c.fillStyle = rgba(p.print, 0.24);
    c.fillRect(x, top + 17, tw, 2);
    c.fillRect(x, top + 24, tw, 2);
    x += tw + 4 + r() * 20;
  }
  const floor = c.createLinearGradient(0, h - 190, 0, h);
  floor.addColorStop(0, 'rgba(18,7,31,0)');
  floor.addColorStop(1, 'rgba(18,7,31,0.55)');
  c.fillStyle = floor;
  c.fillRect(0, h - 190, w, 190);
  grain(c, 0, 0, w, h, 0.2);
}

function shell(c: CanvasRenderingContext2D, x: number, y: number, size: number, color: number, alpha: number, r: () => number): void {
  c.lineCap = 'round';
  for (let k = 0; k < 34; k++) {
    const a = (k / 34) * Math.PI * 2 + r() * 0.12;
    const l = size * (0.62 + r() * 0.38);
    const ex = x + Math.cos(a) * l;
    const ey = y + Math.sin(a) * l * 0.8 + l * 0.34;
    const g = c.createLinearGradient(x, y, ex, ey);
    g.addColorStop(0, rgba(color, 0));
    g.addColorStop(0.35, rgba(color, alpha * 0.5));
    g.addColorStop(1, rgba(color, alpha));
    c.strokeStyle = g;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a) * l * 0.7, y + Math.sin(a) * l * 0.62, ex, ey);
    c.stroke();
    c.fillStyle = rgba(color, alpha * 1.8);
    c.beginPath();
    c.arc(ex, ey, 1.4 + r() * 1.6, 0, Math.PI * 2);
    c.fill();
  }
}
