/** The ring a spark is launched from (title), and the empty seat a rival is waited for in (live race). */
import type Phaser from 'phaser';
import { HEAT } from '../textures';
import { artImage, rgba } from './material';

export const launchCollar = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Image =>
  artImage(scene, x, y, 'launch-ring', 300, 300, (g) => {
      // a brass collar in three pieces, bolted at the joints
      g.translate(150, 150);
      for (let k = 0; k < 3; k++) {
        const a0 = (k * 2 * Math.PI) / 3;
        const a1 = a0 + 1.5;
        for (const [w, col] of [
          [20, 'rgba(8,0,16,0.55)'],
          [14, rgba(HEAT.brassLo)],
          [9, rgba(HEAT.brass)],
          [3, rgba(HEAT.brassHi)],
        ] as const) {
          g.strokeStyle = col;
          g.lineWidth = w;
          g.beginPath();
          g.arc(0, 0, 132 + (w === 3 ? 2 : 0), a0, a1);
          g.stroke();
        }
        for (const a of [a0 + 0.07, a1 - 0.07]) {
          g.fillStyle = rgba(HEAT.brassHi);
          g.beginPath();
          g.arc(Math.cos(a) * 132, Math.sin(a) * 132, 4.5, 0, Math.PI * 2);
          g.fill();
        }
      }
    });

export const launchTicks = (scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Image =>
  artImage(scene, x, y, 'launch-ticks', 240, 240, (g) => {
      g.translate(120, 120);
      for (let k = 0; k < 48; k++) {
        const long = k % 4 === 0;
        g.strokeStyle = long ? rgba(HEAT.gold, 0.95) : rgba(HEAT.ember, 0.6);
        g.lineWidth = long ? 4 : 2.5;
        const a = (k * Math.PI) / 24;
        g.beginPath();
        g.moveTo(Math.cos(a) * (long ? 96 : 102), Math.sin(a) * (long ? 96 : 102));
        g.lineTo(Math.cos(a) * 112, Math.sin(a) * 112);
        g.stroke();
      }
    });
