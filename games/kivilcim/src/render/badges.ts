/**
 * Rank badges, drawn once with the Canvas 2D API: `badge-<i>` (192×192) for each rank. Each rank
 * is visibly more than the last: the frame gains sides, the star gains points, rings and rays
 * appear, and the metal gets hotter, from ash through red and gold to white.
 */
import type Phaser from 'phaser';
import { RANKS } from '../sim/meta';
import { HEAT } from '../textures';

const css = (c: number, a = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
const mix = (a: number, b: number, t: number): number => {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

function polygon(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number, rot: number): void {
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i * 2 * Math.PI) / n;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

function starPath(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, inner: number, n: number): void {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const rr = i % 2 ? r * inner : r;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

/** The ranks as a temperature scale: what each one's badge and name glow with. */
export const RANK_HEAT: readonly number[] = [0xa08aa6, 0xb3705c, 0xcf4f30, 0xe65420, 0xf56c1c, 0xff8624, 0xff9c30, 0xffb340, 0xffc954, 0xffdb7a, 0xffeab0, 0xfffaf0];

export function ensureBadges(scene: Phaser.Scene): void {
  const tx = scene.textures;
  if (tx.exists('badge-0')) return;
  for (let i = 0; i < RANKS.length; i++) {
    const S = 192;
    const t = tx.createCanvas(`badge-${i}`, S, S);
    if (!t) continue;
    const c = t.context;
    const cx = S / 2;
    const cy = S / 2;
    const col = RANK_HEAT[i]!;
    // Rays from rank 6 up.
    if (i >= 6) {
      const n = 8 + (i - 6) * 2;
      c.save();
      c.translate(cx, cy);
      for (let k = 0; k < n; k++) {
        c.rotate((2 * Math.PI) / n);
        const g = c.createLinearGradient(0, 0, 0, -94);
        g.addColorStop(0, css(col, 0.9));
        g.addColorStop(1, css(col, 0));
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(-7, 0);
        c.lineTo(0, -94);
        c.lineTo(7, 0);
        c.fill();
      }
      c.restore();
    }
    const halo = c.createRadialGradient(cx, cy, 30, cx, cy, 94);
    halo.addColorStop(0, css(col, 0.14 + i * 0.045));
    halo.addColorStop(1, css(col, 0));
    c.fillStyle = halo;
    c.fillRect(0, 0, S, S);
    // A cast brass frame, from a triangle up to a many-sided medal, with a dark dished face.
    const sides = Math.min(12, 3 + i);
    c.lineJoin = 'round';
    polygon(c, cx, cy + 5, 70, sides, -Math.PI / 2);
    c.fillStyle = 'rgba(8,0,16,0.6)';
    c.fill();
    polygon(c, cx, cy, 68, sides, -Math.PI / 2);
    const rim = c.createLinearGradient(0, cy - 68, 0, cy + 68);
    rim.addColorStop(0, css(mix(HEAT.brassHi, col, i / 22)));
    rim.addColorStop(0.45, css(HEAT.brass));
    rim.addColorStop(1, css(HEAT.brassLo));
    c.fillStyle = rim;
    c.strokeStyle = rim;
    c.lineWidth = 6;
    c.fill();
    c.stroke();
    polygon(c, cx, cy, 58, sides, -Math.PI / 2);
    const face = c.createRadialGradient(cx, cy, 6, cx, cy, 62);
    face.addColorStop(0, css(mix(0x2a1030, col, 0.55)));
    face.addColorStop(1, css(0x1a0826));
    c.fillStyle = face;
    c.fill();
    // Struck rings: one per four ranks.
    for (let r = 0; r <= Math.floor(i / 4); r++) {
      c.beginPath();
      c.arc(cx, cy, 48 - r * 6, 0, Math.PI * 2);
      c.lineWidth = 2;
      c.strokeStyle = css(HEAT.brassHi, 0.45);
      c.stroke();
    }
    // The spark in the middle: more points and more heat with each rank.
    const n = 4 + Math.floor(i / 2);
    c.save();
    c.shadowColor = css(col);
    c.shadowBlur = 6 + i * 2;
    starPath(c, cx, cy, 42, 0.36, n);
    const sg = c.createRadialGradient(cx, cy, 2, cx, cy, 40);
    sg.addColorStop(0, css(mix(col, 0xffffff, 0.85)));
    sg.addColorStop(0.5, css(mix(col, 0xffffff, 0.2)));
    sg.addColorStop(1, css(mix(col, 0x6a1408, 0.35)));
    c.fillStyle = sg;
    c.fill();
    c.restore();
    t.refresh();
  }
}
