import type Phaser from 'phaser';
import { baked, rgba, rough, seeded, vertical } from './skin';

/**
 * The Hall of Giants, painted: a stone hall with a round window high up, an arched niche behind
 * every skeleton, a cut-stone plinth and the columns between the bays. One light: the window.
 */
type Ctx = CanvasRenderingContext2D;

export const BAY = 720;
export const PLINTH = { w: 640, h: 62 } as const;

function radial(ctx: Ctx, x: number, y: number, r: number, color: number, a: number): CanvasGradient {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(0.5, rgba(color, a * 0.38));
  g.addColorStop(1, rgba(color, 0));
  return g;
}

/** Where the window sits and how the niche is cut, for a hall whose floor is at `floor`. */
export function hallPlan(floor: number, top: number): { window: number; spring: number; half: number; r: number } {
  const half = 296;
  // the arch springs from the niche's sides; the window sits in its crown
  const spring = Math.max(top + 330, floor - 560);
  // (on a short screen the arch reaches up behind the title: a smaller window, clear of the words)
  const short = floor - top < 640;
  return { window: Math.max(top + (short ? 158 : 122), spring - half + 118), spring, half, r: short ? 58 : 78 };
}

function archPath(ctx: Ctx, cx: number, spring: number, half: number, floor: number): void {
  ctx.beginPath();
  ctx.moveTo(cx - half, floor);
  ctx.lineTo(cx - half, spring);
  ctx.arc(cx, spring, half, Math.PI, 0);
  ctx.lineTo(cx + half, floor);
  ctx.closePath();
}

/** One bay of the hall: wall, niche, window, floor. */
export function hallWall(scene: Phaser.Scene, h: number, floor: number, top: number): string {
  const w = BAY;
  return baked(scene, `hall:${h}:${floor}:${top}`, w, h, 0, (ctx) => {
    const p = hallPlan(floor, top);
    const cx = w / 2;
    const rnd = seeded(41);
    ctx.fillStyle = vertical(ctx, 0, floor, [[0, '#120b07'], [0.35, '#35251a'], [0.8, '#4a3423'], [1, '#2c1d12']]);
    ctx.fillRect(0, 0, w, h);
    // courses of cut stone, each block a little its own
    const row = 58;
    for (let y = floor, i = 0; y > -row; y -= row, i++) {
      for (let x = -((i % 2) * 60); x < w; x += 120) {
        ctx.fillStyle = rnd() > 0.5 ? `rgba(255,226,180,${rnd() * 0.06})` : `rgba(0,0,0,${rnd() * 0.16})`;
        ctx.fillRect(x, y - row, 120, row);
        ctx.fillStyle = 'rgba(8,3,0,0.6)';
        ctx.fillRect(x, y - row, 3, row);
        ctx.fillStyle = 'rgba(255,226,180,0.1)';
        ctx.fillRect(x + 3, y - row + 3, 2, row - 5);
      }
      ctx.fillStyle = 'rgba(8,3,0,0.62)';
      ctx.fillRect(0, y - row, w, 3);
      ctx.fillStyle = 'rgba(255,226,180,0.13)';
      ctx.fillRect(0, y - row + 3, w, 2);
    }
    rough(ctx, w, floor, 0.6);
    // the niche: a ring of wedge stones around a deep recess
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 40;
    archPath(ctx, cx, p.spring, p.half + 34, floor);
    ctx.fillStyle = vertical(ctx, p.spring - p.half - 34, floor, [[0, '#8a6a48'], [0.4, '#6a4c32'], [1, '#3e2a1b']]);
    ctx.fill();
    ctx.restore();
    ctx.save();
    archPath(ctx, cx, p.spring, p.half + 34, floor);
    ctx.clip();
    rough(ctx, w, h, 0.7, 40);
    ctx.strokeStyle = 'rgba(10,4,0,0.7)';
    ctx.lineWidth = 3;
    for (let a = 0; a <= 15; a++) {
      const t = Math.PI + (a / 15) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(t) * p.half, p.spring + Math.sin(t) * p.half);
      ctx.lineTo(cx + Math.cos(t) * (p.half + 40), p.spring + Math.sin(t) * (p.half + 40));
      ctx.stroke();
    }
    for (let y = p.spring; y < floor; y += 74) for (const s of [-1, 1]) ctx.strokeRect(cx + s * (p.half + 17) - 22, y, 44, 74);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,232,190,0.4)';
    archPath(ctx, cx, p.spring, p.half + 32, floor);
    ctx.stroke();
    ctx.restore();
    // inside the recess
    ctx.save();
    archPath(ctx, cx, p.spring, p.half, floor);
    ctx.clip();
    ctx.fillStyle = vertical(ctx, p.spring - p.half, floor, [[0, '#2b1c12'], [0.45, '#543a26'], [0.85, '#3a2718'], [1, '#1d120a']]);
    ctx.fillRect(0, 0, w, h);
    // the wall of the niche is the cut through the ground itself: beds of rock
    const beds = [0x7a5a38, 0x5d6a6c, 0x8a5434, 0x4c5f5e, 0x565a36, 0x8f6426, 0x7d5a54, 0x5d4c62, 0x74402c];
    let y = p.spring - p.half;
    for (let i = 0; y < floor; i++) {
      const t = 38 + rnd() * 62;
      const path = (dy: number): void => {
        ctx.beginPath();
        ctx.moveTo(0, y + dy);
        for (let x = 0; x <= w; x += 40) ctx.lineTo(x, y + dy + Math.sin(x / 90 + i * 2.1) * 7 + Math.sin(x / 31 + i) * 3);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
      };
      path(0);
      ctx.fillStyle = rgba(beds[i % beds.length]!, 0.3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(12,5,0,0.4)';
      ctx.lineWidth = 3;
      ctx.stroke();
      path(3);
      ctx.strokeStyle = 'rgba(255,232,190,0.09)';
      ctx.lineWidth = 2;
      ctx.stroke();
      y += t;
    }
    rough(ctx, w, h, 0.5, 80);
    ctx.fillStyle = vertical(ctx, p.spring, floor, [[0, 'rgba(14,6,0,0)'], [1, 'rgba(14,6,0,0.62)']]);
    ctx.fillRect(0, p.spring, w, floor - p.spring);
    // depth: the sides of the recess throw their shadow in
    ctx.shadowColor = 'rgba(0,0,0,0.95)';
    ctx.shadowBlur = 80;
    ctx.lineWidth = 34;
    ctx.strokeStyle = '#120904';
    archPath(ctx, cx, p.spring, p.half + 16, floor + 60);
    ctx.stroke();
    ctx.restore();
    // light from the window washes the wall
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, cx, p.window, 420, 0xffc878, 0.42);
    ctx.fillRect(0, 0, w, floor);
    ctx.fillStyle = radial(ctx, cx, p.window, 190, 0xffe2a8, 0.5);
    ctx.fillRect(0, 0, w, floor);
    ctx.restore();
    // the window: a stone ring, amber panes, lead between them
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = vertical(ctx, p.window - p.r - 16, p.window + p.r + 16, [[0, '#a5835c'], [1, '#5a402a']]);
    ctx.beginPath();
    ctx.arc(cx, p.window, p.r + 16, 0, 7);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, p.window, p.r, 0, 7);
    ctx.clip();
    ctx.fillStyle = vertical(ctx, p.window - p.r, p.window + p.r, [[0, '#fff3c4'], [0.6, '#ffd98a'], [1, '#e79a3a']]);
    ctx.fillRect(cx - p.r, p.window - p.r, p.r * 2, p.r * 2);
    ctx.strokeStyle = '#3c2411';
    ctx.lineWidth = 6;
    // an ammonite's whorl for tracery
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * Math.PI * 4.4;
      const r = p.r * 1.02 * (i / 90) ** 1.1;
      ctx.lineTo(cx + Math.cos(a) * r, p.window + Math.sin(a) * r);
    }
    ctx.stroke();
    ctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * p.r * 0.56, p.window + Math.sin(a) * p.r * 0.56);
      ctx.lineTo(cx + Math.cos(a + 0.18) * p.r, p.window + Math.sin(a + 0.18) * p.r);
      ctx.stroke();
    }
    ctx.restore();
    // the floor: flagstones running away from you, polished where the light falls
    ctx.fillStyle = vertical(ctx, floor, h, [[0, '#4a3322'], [0.18, '#2f2015'], [1, '#160d07']]);
    ctx.fillRect(0, floor, w, h - floor);
    ctx.strokeStyle = 'rgba(8,3,0,0.65)';
    ctx.lineWidth = 3;
    for (let i = -9; i <= 9; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 60, floor);
      ctx.lineTo(cx + i * 190, h);
      ctx.stroke();
    }
    for (let d = 16, yy = floor + 14; yy < h; d *= 1.5, yy += d) {
      ctx.fillStyle = 'rgba(8,3,0,0.6)';
      ctx.fillRect(0, yy, w, 3);
      ctx.fillStyle = 'rgba(255,226,180,0.12)';
      ctx.fillRect(0, yy + 3, w, 2);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, floor, w, h - floor);
    ctx.clip();
    rough(ctx, w, h, 0.45, 20);
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(cx, floor + 40);
    ctx.scale(1, 0.3);
    ctx.fillStyle = radial(ctx, 0, 0, 380, 0xffc878, 0.34);
    ctx.fillRect(-400, -400, 800, 800);
    ctx.restore();
    ctx.fillStyle = 'rgba(10,4,0,0.65)';
    ctx.fillRect(0, floor - 3, w, 5);
  });
}

/** Shafts of light from the window down to the plinth (add blend). */
export function hallBeam(scene: Phaser.Scene, h: number): string {
  return baked(scene, `hall-beam:${h}`, 620, h, 0, (ctx) => {
    const rnd = seeded(9);
    for (let i = 0; i < 9; i++) {
      const a = -0.5 + (i + 0.2 + rnd() * 0.6) / 9;
      const spread = 0.05 + rnd() * 0.07;
      const top = 310 + a * 90;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      const v = 0.05 + rnd() * 0.07;
      g.addColorStop(0, rgba(0xffe6b0, 0));
      g.addColorStop(0.16, rgba(0xffe6b0, v * 1.6));
      g.addColorStop(0.7, rgba(0xffcf88, v * 0.7));
      g.addColorStop(1, rgba(0xffcf88, 0));
      ctx.fillStyle = g;
      // soft edges: a few nested slivers
      for (const k of [1, 0.7, 0.4]) {
        ctx.beginPath();
        ctx.moveTo(top - 12 * k, 0);
        ctx.lineTo(top + 12 * k, 0);
        ctx.lineTo(310 + (a + spread * k) * 600, h);
        ctx.lineTo(310 + (a - spread * k) * 600, h);
        ctx.closePath();
        ctx.fill();
      }
    }
  });
}

/** The plinth: a block of cut stone with a moulded lip; its top is a thin lit edge. */
export function plinthTexture(scene: Phaser.Scene): string {
  const { w, h } = PLINTH;
  return baked(scene, 'plinth', w, h, 30, (ctx) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#3a2718';
    ctx.fillRect(14, 10, w - 28, h - 10);
    ctx.restore();
    ctx.fillStyle = vertical(ctx, 14, h, [[0, '#a07a50'], [0.2, '#84613f'], [1, '#4a3221']]);
    ctx.fillRect(14, 12, w - 28, h - 12);
    ctx.save();
    ctx.beginPath();
    ctx.rect(14, 12, w - 28, h - 12);
    ctx.clip();
    rough(ctx, w, h, 0.75, 25);
    ctx.restore();
    // the lip
    ctx.fillStyle = vertical(ctx, -8, 16, [[0, '#f0d3a2'], [0.35, '#c79c66'], [1, '#6d4c2f']]);
    ctx.beginPath();
    ctx.roundRect(0, -8, w, 24, 7);
    ctx.fill();
    ctx.save();
    ctx.clip();
    rough(ctx, w, 30, 0.45, 60);
    ctx.restore();
    ctx.fillStyle = 'rgba(10,4,0,0.5)';
    ctx.fillRect(14, 16, w - 28, 5);
    ctx.fillStyle = vertical(ctx, h - 12, h, [[0, '#8f6a45'], [1, '#3b2617']]);
    ctx.fillRect(4, h - 12, w - 8, 12);
  });
}

/** A column between two bays, seen near: fluted, rounded, dark on the side away from the light. */
export function columnStone(scene: Phaser.Scene, h: number): string {
  const w = 74;
  return baked(scene, `hall-column:${h}`, w, h, 24, (ctx) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#2a1a10';
    ctx.fillRect(4, 0, w - 8, h);
    ctx.restore();
    const g = ctx.createLinearGradient(0, 0, w, 0);
    for (const [t, c] of [[0, '#8a6644'], [0.16, '#5c4129'], [0.5, '#2f1f13'], [0.84, '#5c4129'], [1, '#8a6644']] as const) g.addColorStop(t, c);
    ctx.fillStyle = g;
    ctx.fillRect(4, 0, w - 8, h);
    for (let i = 1; i < 6; i++) {
      ctx.fillStyle = 'rgba(10,4,0,0.45)';
      ctx.fillRect(4 + i * 11, 0, 4, h - 70);
      ctx.fillStyle = 'rgba(255,226,180,0.14)';
      ctx.fillRect(8 + i * 11, 0, 2, h - 70);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(4, 0, w - 8, h);
    ctx.clip();
    rough(ctx, w, h, 0.5, 12);
    ctx.restore();
    ctx.fillStyle = vertical(ctx, h - 70, h, [[0, '#a98258'], [0.3, '#6d4d31'], [1, '#2c1c11']]);
    ctx.beginPath();
    ctx.roundRect(-8, h - 70, w + 16, 22, 8);
    ctx.fill();
    ctx.fillRect(-4, h - 50, w + 8, 50);
    ctx.fillStyle = vertical(ctx, 0, h, [[0, 'rgba(10,4,0,0.75)'], [0.4, 'rgba(10,4,0,0.1)'], [1, 'rgba(10,4,0,0.4)']]);
    ctx.fillRect(4, 0, w - 8, h);
  });
}

/** A visitor from behind, looking up: hat, coat, a lamp in the hand. 200 units tall. */
export function visitorTexture(scene: Phaser.Scene): string {
  return baked(scene, 'visitor', 120, 200, 6, (ctx) => {
    const lit = (path: () => void, a: string, b: string): void => {
      ctx.beginPath();
      path();
      const g = ctx.createLinearGradient(20, 0, 100, 0);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      ctx.fillStyle = g;
      ctx.fill();
    };
    // boots and legs
    lit(() => ctx.roundRect(38, 134, 19, 64, 5), '#4a3524', '#1c120b');
    lit(() => ctx.roundRect(61, 134, 19, 64, 5), '#3a281a', '#1c120b');
    lit(() => ctx.roundRect(34, 182, 24, 17, 6), '#6a4a30', '#20140c');
    lit(() => ctx.roundRect(60, 182, 24, 17, 6), '#523820', '#20140c');
    // the arm with the lamp
    ctx.lineCap = 'round';
    ctx.lineWidth = 13;
    ctx.strokeStyle = '#7a5636';
    ctx.beginPath();
    ctx.moveTo(40, 78);
    ctx.quadraticCurveTo(20, 92, 18, 112);
    ctx.stroke();
    // coat
    lit(() => {
      ctx.moveTo(42, 62);
      ctx.quadraticCurveTo(59, 54, 78, 62);
      ctx.quadraticCurveTo(92, 82, 88, 146);
      ctx.quadraticCurveTo(60, 156, 32, 146);
      ctx.quadraticCurveTo(28, 82, 42, 62);
    }, '#a5774a', '#3c2716');
    ctx.strokeStyle = 'rgba(20,10,4,0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(33, 112);
    ctx.quadraticCurveTo(60, 118, 88, 112);
    ctx.moveTo(60, 116);
    ctx.lineTo(60, 150);
    ctx.stroke();
    // satchel strap
    ctx.strokeStyle = '#2c1a0e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(44, 64);
    ctx.lineTo(82, 118);
    ctx.stroke();
    lit(() => ctx.roundRect(70, 112, 28, 24, 5), '#6d4526', '#2a180c');
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#4a321f';
    ctx.beginPath();
    ctx.moveTo(80, 78);
    ctx.quadraticCurveTo(94, 98, 88, 120);
    ctx.stroke();
    // head tipped back, hat
    lit(() => ctx.ellipse(60, 46, 14, 16, 0, 0, 7), '#c99468', '#5c3a22');
    lit(() => ctx.ellipse(61, 42, 33, 9, 0.1, 0, 7), '#b98a54', '#3e2916');
    lit(() => {
      ctx.moveTo(42, 40);
      ctx.quadraticCurveTo(42, 14, 60, 16);
      ctx.quadraticCurveTo(80, 14, 80, 42);
      ctx.closePath();
    }, '#c79a62', '#4a3019');
    ctx.fillStyle = '#4d2413';
    ctx.fillRect(42, 32, 38, 7);
    // the lamp
    ctx.fillStyle = '#2a1a0e';
    ctx.beginPath();
    ctx.roundRect(9, 118, 19, 6, 2);
    ctx.roundRect(9, 142, 19, 6, 2);
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(11, 124, 15, 18);
    ctx.fillStyle = '#fffbe0';
    ctx.fillRect(15, 128, 7, 11);
  });
}
