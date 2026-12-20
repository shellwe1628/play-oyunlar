/** Code-drawn icons for cards and upgrades (drawn into a Graphics at a centre and size). */
import type Phaser from 'phaser';
import type { CardId } from '../sim/cards';
import type { UpgradeId } from '../sim/meta';
import { PALETTE } from '../textures';

type G = Phaser.GameObjects.Graphics;
const INK = PALETTE.ink;

function arrow(g: G, x: number, y: number, ang: number, len: number, color: number = PALETTE.shaftLight): void {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const px = -dy;
  const py = dx;
  const tx = x - (dx * len) / 2;
  const ty = y - (dy * len) / 2;
  const hx = x + (dx * len) / 2;
  const hy = y + (dy * len) / 2;
  g.lineStyle(10, INK, 1).lineBetween(tx, ty, hx, hy);
  g.lineStyle(5, color, 1).lineBetween(tx, ty, hx, hy);
  g.fillStyle(INK, 1).fillTriangle(hx + dx * 16, hy + dy * 16, hx - dx * 4 + px * 11, hy - dy * 4 + py * 11, hx - dx * 4 - px * 11, hy - dy * 4 - py * 11);
  g.fillStyle(PALETTE.arrowHead, 1).fillTriangle(hx + dx * 11, hy + dy * 11, hx - dx * 1 + px * 6, hy - dy * 1 + py * 6, hx - dx * 1 - px * 6, hy - dy * 1 - py * 6);
  g.fillStyle(INK, 1).fillTriangle(tx + dx * 14, ty + dy * 14, tx + px * 11, ty + py * 11, tx - dx * 3, ty - dy * 3);
  g.fillStyle(INK, 1).fillTriangle(tx + dx * 14, ty + dy * 14, tx - px * 11, ty - py * 11, tx - dx * 3, ty - dy * 3);
  g.fillStyle(PALETTE.fletch, 1).fillTriangle(tx + dx * 11, ty + dy * 11, tx + px * 7, ty + py * 7, tx, ty);
  g.fillStyle(PALETTE.fletch, 1).fillTriangle(tx + dx * 11, ty + dy * 11, tx - px * 7, ty - py * 7, tx, ty);
}

function heart(g: G, x: number, y: number, s: number, color: number = PALETTE.hp): void {
  g.fillStyle(INK, 1).fillCircle(x - 12 * s, y - 6 * s, 15 * s).fillCircle(x + 12 * s, y - 6 * s, 15 * s).fillTriangle(x - 26 * s, y, x + 26 * s, y, x, y + 28 * s);
  g.fillStyle(color, 1).fillCircle(x - 12 * s, y - 6 * s, 11 * s).fillCircle(x + 12 * s, y - 6 * s, 11 * s).fillTriangle(x - 21 * s, y - 2 * s, x + 21 * s, y - 2 * s, x, y + 22 * s);
  g.fillStyle(PALETTE.white, 0.6).fillCircle(x - 15 * s, y - 10 * s, 4 * s);
}

function coin(g: G, x: number, y: number, r: number): void {
  g.fillStyle(INK, 1).fillCircle(x, y + 2, r + 5);
  g.fillStyle(PALETTE.coinShade, 1).fillCircle(x, y, r);
  g.fillStyle(PALETTE.coin, 1).fillCircle(x, y - 2, r - 3);
  g.fillStyle(PALETTE.coinShade, 1).fillRect(x - 3, y - r * 0.55, 6, r * 1.1);
}

export function drawCardIcon(g: G, id: CardId, x: number, y: number): void {
  switch (id) {
    case 'heavy':
      arrow(g, x, y + 6, -0.6, 90);
      g.fillStyle(INK, 1).fillRoundedRect(x - 34, y - 40, 40, 34, 8);
      g.fillStyle(PALETTE.weight, 1).fillRoundedRect(x - 30, y - 36, 32, 26, 6);
      g.fillStyle(INK, 1).fillCircle(x - 14, y - 44, 7);
      break;
    case 'double':
      arrow(g, x - 6, y - 14, -0.35, 86);
      arrow(g, x + 6, y + 16, -0.35, 86);
      break;
    case 'split':
      arrow(g, x, y, -0.5, 84);
      arrow(g, x, y, -0.05, 84);
      arrow(g, x, y, -0.95, 84);
      break;
    case 'fire':
      g.fillStyle(INK, 1).fillCircle(x, y + 14, 34).fillTriangle(x - 34, y + 10, x + 34, y + 10, x + 4, y - 50);
      g.fillStyle(PALETTE.fire, 1).fillCircle(x, y + 14, 28).fillTriangle(x - 28, y + 10, x + 28, y + 10, x + 4, y - 40);
      g.fillStyle(PALETTE.fireCore, 1).fillCircle(x, y + 20, 15).fillTriangle(x - 14, y + 18, x + 14, y + 18, x + 2, y - 10);
      break;
    case 'bounce':
      g.fillStyle(INK, 1).fillRoundedRect(x - 50, y + 26, 100, 22, 10);
      g.fillStyle(PALETTE.grass, 1).fillRoundedRect(x - 46, y + 29, 92, 14, 7);
      arrow(g, x - 22, y - 4, 0.95, 60);
      arrow(g, x + 22, y - 4, -0.95, 60);
      break;
    case 'pierce':
      g.fillStyle(INK, 1).fillCircle(x, y, 30);
      g.fillStyle(PALETTE.archer, 1).fillCircle(x, y, 24);
      arrow(g, x, y, -0.3, 110);
      break;
    case 'quick':
      g.fillStyle(INK, 1).fillTriangle(x + 10, y - 52, x - 34, y + 8, x + 2, y + 8).fillTriangle(x - 8, y + 50, x + 34, y - 10, x - 2, y - 10);
      g.fillStyle(PALETTE.fireCore, 1).fillTriangle(x + 6, y - 42, x - 26, y + 4, x + 2, y + 4).fillTriangle(x - 4, y + 40, x + 26, y - 6, x - 2, y - 6);
      break;
    case 'vitality':
      heart(g, x, y, 1.3);
      g.fillStyle(PALETTE.white, 1).fillRect(x - 4, y - 18, 8, 28).fillRect(x - 14, y - 8, 28, 8);
      break;
    case 'magnet':
      g.lineStyle(26, INK, 1).beginPath().arc(x, y + 4, 30, Math.PI, 0, false).strokePath();
      g.lineStyle(16, PALETTE.danger, 1).beginPath().arc(x, y + 4, 30, Math.PI, 0, false).strokePath();
      g.fillStyle(INK, 1).fillRect(x - 43, y + 2, 26, 30).fillRect(x + 17, y + 2, 26, 30);
      g.fillStyle(PALETTE.metalLight, 1).fillRect(x - 38, y + 8, 16, 20).fillRect(x + 22, y + 8, 16, 20);
      g.fillStyle(INK, 1).fillCircle(x, y + 34, 14);
      g.fillStyle(PALETTE.apple, 1).fillCircle(x, y + 34, 10);
      break;
    case 'shield':
      g.fillStyle(INK, 1).fillCircle(x, y, 44);
      g.fillStyle(PALETTE.bubble, 1).fillCircle(x, y, 38);
      g.fillStyle(PALETTE.white, 0.8).fillCircle(x - 14, y - 16, 10);
      g.lineStyle(5, PALETTE.sky2, 1).strokeCircle(x, y, 30);
      break;
    case 'longsight':
      g.fillStyle(INK, 1).fillEllipse(x, y, 104, 60);
      g.fillStyle(PALETTE.white, 1).fillEllipse(x, y, 92, 48);
      g.fillStyle(INK, 1).fillCircle(x, y, 20);
      g.fillStyle(PALETTE.sky2, 1).fillCircle(x, y, 15);
      g.fillStyle(INK, 1).fillCircle(x, y, 7);
      g.fillStyle(PALETTE.white, 1).fillCircle(x - 5, y - 6, 4);
      break;
    case 'seeker': {
      // a curving arrow homing on a target
      g.fillStyle(INK, 1).fillCircle(x + 26, y - 22, 17);
      g.fillStyle(PALETTE.danger, 1).fillCircle(x + 26, y - 22, 13);
      g.fillStyle(PALETTE.white, 1).fillCircle(x + 26, y - 22, 7);
      g.fillStyle(PALETTE.danger, 1).fillCircle(x + 26, y - 22, 3);
      g.lineStyle(5, PALETTE.white, 0.85).beginPath().arc(x - 6, y - 10, 34, Math.PI * 0.55, Math.PI * 1.05, false).strokePath();
      arrow(g, x - 2, y + 8, -0.75, 64);
      break;
    }
    case 'overdraw':
      g.lineStyle(14, INK, 1).beginPath().arc(x + 22, y, 42, Math.PI * 0.62, Math.PI * 1.38, false).strokePath();
      g.lineStyle(8, PALETTE.bow, 1).beginPath().arc(x + 22, y, 42, Math.PI * 0.62, Math.PI * 1.38, false).strokePath();
      g.lineStyle(3, PALETTE.string, 1).lineBetween(x + 2, y - 36, x - 26, y).lineBetween(x - 26, y, x + 2, y + 36);
      arrow(g, x + 6, y, 0, 70, PALETTE.powerHigh);
      break;
    case 'chain':
      g.lineStyle(10, INK, 1).lineBetween(x - 30, y - 24, x - 4, y - 2).lineBetween(x - 4, y - 2, x - 14, y + 4).lineBetween(x - 14, y + 4, x + 28, y + 28);
      g.lineStyle(5, PALETTE.bubble, 1).lineBetween(x - 30, y - 24, x - 4, y - 2).lineBetween(x - 4, y - 2, x - 14, y + 4).lineBetween(x - 14, y + 4, x + 28, y + 28);
      g.fillStyle(INK, 1).fillCircle(x - 30, y - 24, 11).fillCircle(x + 28, y + 28, 11);
      g.fillStyle(PALETTE.archer, 1).fillCircle(x - 30, y - 24, 7).fillCircle(x + 28, y + 28, 7);
      break;
    case 'keen': {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const r = i % 2 ? 22 : 40;
        g.lineStyle(9, INK, 1).lineBetween(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.lineStyle(4, PALETTE.crit, 1).lineBetween(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      g.fillStyle(INK, 1).fillCircle(x, y, 14);
      g.fillStyle(PALETTE.white, 1).fillCircle(x, y, 9);
      break;
    }
    case 'zen':
      g.fillStyle(INK, 1).fillCircle(x, y, 38);
      g.fillStyle(PALETTE.focus, 1).fillCircle(x, y, 32);
      g.fillStyle(PALETTE.white, 0.9).slice(x, y, 32, -Math.PI / 2, Math.PI / 2, false).fillPath();
      g.fillStyle(PALETTE.focus, 1).fillCircle(x, y - 16, 16);
      g.fillStyle(PALETTE.white, 0.9).fillCircle(x, y + 16, 16);
      g.fillStyle(INK, 1).fillCircle(x, y - 16, 5).fillCircle(x, y + 16, 5);
      break;
    case 'boom': {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = i % 2 ? 26 : 42;
        g.fillStyle(INK, 1).fillTriangle(x, y, x + Math.cos(a - 0.3) * 20, y + Math.sin(a - 0.3) * 20, x + Math.cos(a) * (r + 5), y + Math.sin(a) * (r + 5));
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = i % 2 ? 22 : 36;
        g.fillStyle(PALETTE.fire, 1).fillTriangle(x, y, x + Math.cos(a - 0.3) * 16, y + Math.sin(a - 0.3) * 16, x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      g.fillStyle(PALETTE.fireCore, 1).fillCircle(x, y, 14);
      break;
    }
    case 'vampire':
      heart(g, x, y - 4, 1.2, PALETTE.pink);
      g.fillStyle(PALETTE.white, 1).fillTriangle(x - 14, y - 6, x - 6, y - 6, x - 10, y + 8).fillTriangle(x + 6, y - 6, x + 14, y - 6, x + 10, y + 8);
      break;
    case 'frost': {
      // an icy arrow under a snowflake: six spokes, each with a pair of barbs
      arrow(g, x - 4, y + 22, -0.5, 78, PALETTE.frost);
      const cx = x + 10;
      const cy = y - 18;
      for (const [w, c] of [[9, INK], [4, PALETTE.frost]] as const) {
        g.lineStyle(w, c, 1);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
          const ex = cx + Math.cos(a) * 28;
          const ey = cy + Math.sin(a) * 28;
          g.lineBetween(cx, cy, ex, ey);
          for (const s of [-1, 1]) g.lineBetween(cx + Math.cos(a) * 17, cy + Math.sin(a) * 17, cx + Math.cos(a + s * 0.5) * 26, cy + Math.sin(a + s * 0.5) * 26);
        }
      }
      g.fillStyle(INK, 1).fillCircle(cx, cy, 8);
      g.fillStyle(PALETTE.white, 1).fillCircle(cx, cy, 5);
      break;
    }
    case 'blast': {
      // an arrow flying into its own burst: a ring thrown out and sparks around it
      const cx = x + 14;
      const cy = y - 12;
      g.lineStyle(13, INK, 1).strokeCircle(cx, cy, 26);
      g.lineStyle(7, PALETTE.powerHigh, 1).strokeCircle(cx, cy, 26);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        g.lineStyle(9, INK, 1).lineBetween(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32, cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
        g.lineStyle(4, PALETTE.fireCore, 1).lineBetween(cx + Math.cos(a) * 33, cy + Math.sin(a) * 33, cx + Math.cos(a) * 43, cy + Math.sin(a) * 43);
      }
      arrow(g, x - 12, y + 10, -0.7, 72);
      g.fillStyle(INK, 1).fillCircle(cx, cy, 11);
      g.fillStyle(PALETTE.fireCore, 1).fillCircle(cx, cy, 7);
      break;
    }
    case 'mastery': {
      // a crest: a shield with a five-point star, the weapon's own signature made stronger
      const shield = (r: number, c: number): void => {
        g.fillStyle(c, 1).fillRoundedRect(x - r, y - r * 0.9, r * 2, r, Math.min(10, r * 0.3));
        g.fillStyle(c, 1).fillTriangle(x - r, y, x + r, y, x, y + r * 1.05);
      };
      shield(42, INK);
      shield(34, PALETTE.hp);
      g.fillStyle(INK, 1).fillCircle(x, y - 4, 25);
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        const l = a - Math.PI / 5;
        const r = a + Math.PI / 5;
        g.fillStyle(PALETTE.gold, 1).fillTriangle(x + Math.cos(a) * 22, y - 4 + Math.sin(a) * 22, x + Math.cos(l) * 9, y - 4 + Math.sin(l) * 9, x + Math.cos(r) * 9, y - 4 + Math.sin(r) * 9);
      }
      g.fillStyle(PALETTE.gold, 1).fillCircle(x, y - 4, 9);
      break;
    }
    case 'ricochet': {
      // an arrow glancing off a spark toward a second target
      g.lineStyle(9, INK, 1).lineBetween(x - 40, y + 30, x - 4, y - 8).lineBetween(x - 4, y - 8, x + 18, y + 26);
      g.lineStyle(4, PALETTE.white, 0.9).lineBetween(x - 40, y + 30, x - 4, y - 8).lineBetween(x - 4, y - 8, x + 18, y + 26);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.lineStyle(7, INK, 1).lineBetween(x - 4, y - 8, x - 4 + Math.cos(a) * 18, y - 8 + Math.sin(a) * 18);
        g.lineStyle(3, PALETTE.crit, 1).lineBetween(x - 4, y - 8, x - 4 + Math.cos(a) * 16, y - 8 + Math.sin(a) * 16);
      }
      arrow(g, x + 22, y - 18, -0.9, 60);
      break;
    }
    case 'finisher': {
      // a cracked heart with an arrow through it
      heart(g, x, y - 2, 1.25, PALETTE.danger);
      g.lineStyle(6, INK, 1).lineBetween(x - 2, y - 22, x + 6, y - 6).lineBetween(x + 6, y - 6, x - 4, y + 6).lineBetween(x - 4, y + 6, x + 4, y + 20);
      arrow(g, x + 4, y - 4, -0.4, 96);
      break;
    }
    case 'harvest': {
      // a scythe-curved soul flowing into a heart
      heart(g, x + 12, y + 12, 0.9, PALETTE.heal);
      g.lineStyle(10, INK, 1).beginPath().arc(x - 8, y - 6, 30, Math.PI * 0.95, Math.PI * 1.9, false).strokePath();
      g.lineStyle(5, PALETTE.white, 1).beginPath().arc(x - 8, y - 6, 30, Math.PI * 0.95, Math.PI * 1.9, false).strokePath();
      g.fillStyle(INK, 1).fillCircle(x - 38, y - 2, 11);
      g.fillStyle(PALETTE.white, 1).fillCircle(x - 38, y - 2, 7);
      break;
    }
    case 'calm': {
      // a closed eye over still water: the focus colour, calm lines
      g.fillStyle(INK, 1).fillEllipse(x, y - 8, 84, 48);
      g.fillStyle(PALETTE.focus, 1).fillEllipse(x, y - 8, 74, 38);
      g.lineStyle(7, INK, 1).beginPath().arc(x, y - 22, 30, Math.PI * 0.2, Math.PI * 0.8, false).strokePath();
      for (const dy of [26, 40]) {
        g.lineStyle(8, INK, 1).lineBetween(x - 34, y + dy, x + 34, y + dy);
        g.lineStyle(4, PALETTE.frost, 1).lineBetween(x - 32, y + dy, x + 32, y + dy);
      }
      break;
    }
    case 'aegis': {
      // a bubble with a circling arrow: it grows back
      g.fillStyle(INK, 1).fillCircle(x, y, 40);
      g.fillStyle(PALETTE.bubble, 1).fillCircle(x, y, 34);
      g.fillStyle(PALETTE.white, 0.8).fillCircle(x - 12, y - 14, 8);
      g.lineStyle(9, INK, 1).beginPath().arc(x, y, 46, -Math.PI * 0.2, Math.PI * 1.2, false).strokePath();
      g.lineStyle(4, PALETTE.heal, 1).beginPath().arc(x, y, 46, -Math.PI * 0.2, Math.PI * 1.2, false).strokePath();
      const ax = x + Math.cos(-Math.PI * 0.2) * 46;
      const ay = y + Math.sin(-Math.PI * 0.2) * 46;
      g.fillStyle(INK, 1).fillTriangle(ax - 12, ay + 4, ax + 10, ay + 6, ax + 2, ay - 14);
      g.fillStyle(PALETTE.heal, 1).fillTriangle(ax - 7, ay + 3, ax + 6, ay + 4, ax + 1, ay - 8);
      break;
    }
    case 'bounty':
      coin(g, x - 16, y + 12, 22);
      coin(g, x + 18, y + 2, 22);
      coin(g, x, y - 22, 22);
      break;
    case 'deadeye': {
      // crosshairs on a head
      g.fillStyle(INK, 1).fillCircle(x, y, 30);
      g.fillStyle(PALETTE.skin, 1).fillCircle(x, y, 25);
      g.lineStyle(9, INK, 1).strokeCircle(x, y, 40);
      g.lineStyle(4, PALETTE.danger, 1).strokeCircle(x, y, 40);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        g.lineStyle(9, INK, 1).lineBetween(x + dx * 26, y + dy * 26, x + dx * 50, y + dy * 50);
        g.lineStyle(4, PALETTE.danger, 1).lineBetween(x + dx * 27, y + dy * 27, x + dx * 49, y + dy * 49);
      }
      g.fillStyle(PALETTE.danger, 1).fillCircle(x, y, 6);
      break;
    }
  }
}

export function drawUpgradeIcon(g: G, id: UpgradeId, x: number, y: number): void {
  switch (id) {
    case 'hp':
      heart(g, x, y, 1);
      break;
    case 'coins':
      coin(g, x - 10, y + 8, 18);
      coin(g, x + 10, y - 6, 18);
      break;
    case 'reroll':
      g.lineStyle(14, INK, 1).beginPath().arc(x, y, 24, 0.4, Math.PI * 1.7, false).strokePath();
      g.lineStyle(7, PALETTE.gold, 1).beginPath().arc(x, y, 24, 0.4, Math.PI * 1.7, false).strokePath();
      g.fillStyle(INK, 1).fillTriangle(x + 14, y - 30, x + 34, y - 12, x + 10, y - 6);
      break;
    case 'starter':
      g.fillStyle(INK, 1).fillRoundedRect(x - 24, y - 32, 48, 64, 10);
      g.fillStyle(PALETTE.card, 1).fillRoundedRect(x - 19, y - 27, 38, 54, 7);
      g.fillStyle(PALETTE.cardEdge, 1).fillTriangle(x, y - 14, x - 12, y + 10, x + 12, y + 10);
      break;
  }
}

export { coin as drawCoin, heart as drawHeart };
