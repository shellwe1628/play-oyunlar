/**
 * The two sheets of a live race: the short one between rounds (whose round it was and how high each
 * got), and the last one (who won, round by round, and what next). They only show and ask; the
 * race itself is src/scenes/duel.ts.
 */
import type { OyunScene } from '@oyun/core';
import Phaser from 'phaser';
import type { Side } from '../versus';
import { SPARK_Y } from '../sim/twist';
import { HEAT } from '../textures';
import { fitText, inkText, TextPress } from '../ui';
import { Pips, SIDE_COLOR, well } from './duelArt';
import { Fuse, fuseRule } from './fuse';
import { piece } from './material';
import { countUp, enter, isCalm } from './menuFx';
import { sparksOf } from './sparks';

export interface Round {
  score: [number, number];
  winner: Side | null;
}

const PAD = 44;
const SIDES: readonly Side[] = ['me', 'foe'];

/** Slams a headline in, with sparks when it lands. */
function slam(scene: OyunScene, t: Phaser.GameObjects.Text, delay: number, x: number, y: number, sparks: number): void {
  if (isCalm(scene)) return;
  t.setScale(2.4).setAlpha(0);
  scene.tweens.add({ targets: t, scale: 1, alpha: 1, delay, duration: 230, ease: 'Cubic.easeIn', onComplete: () => t.active && sparksOf(scene).burst(x, y, sparks, { speed: 620, life: 0.55 }) });
}

export class RoundCard {
  private readonly root: Phaser.GameObjects.Container;

  constructor(
    private readonly scene: OyunScene,
    round: Round,
    names: readonly [string, string],
    wins: readonly [number, number],
    need: number,
  ) {
    const L = scene.layout;
    const w = L.width - 48;
    const h = 460;
    // over the spark, which hangs where the round left it
    const cy = Math.max(L.top + 130 + h / 2, SPARK_Y - 74 - h / 2);
    const title = scene.t(round.winner === 'me' ? 'duel.roundWon' : round.winner ? 'duel.roundLost' : 'duel.roundDraw');
    const head = fitText(inkText(scene, 0, -h / 2 + 68, title, 70, round.winner ? SIDE_COLOR[round.winner] : HEAT.text, true), w - 90, 70);
    this.root = scene.add.container(L.cx, cy, [piece(scene, 0, 0, w, h, 'label'), head]).setDepth(220);
    const most = Math.max(...round.score, 1);
    const len = w - PAD * 2 - 20;
    SIDES.forEach((side, i) => {
      const y = -h / 2 + 156 + i * 104;
      const m = round.score[i as 0 | 1];
      const height = inkText(scene, w / 2 - PAD, y, scene.t('hud.height', { n: m }), 46, round.winner === side ? SIDE_COLOR[side] : HEAT.text, true).setOrigin(1, 0.5);
      const name = fitText(inkText(scene, -w / 2 + PAD, y, names[i as 0 | 1], 34, SIDE_COLOR[side]).setOrigin(0, 0.5), w - PAD * 2 - height.width - 40, 34);
      countUp(scene, height, 0, m, (n) => scene.t('hud.height', { n }), 620, 180);
      const fuse = new Fuse(scene, -w / 2 + PAD + 10, y + 42, len, 1).burnTo(m / most, 620, 180);
      this.root.add([name, height, fuse]);
      this.root.add(new Pips(scene, i === 0 ? -86 : 86, h / 2 - 56, need, side, 38).set(wins[i as 0 | 1], round.winner === side));
    });
    this.root.add(inkText(scene, 0, h / 2 - 58, ':', 46, HEAT.ash, true));
    enter(scene, this.root, { dy: 90, duration: 240, ease: 'Back.easeOut' });
    slam(scene, head, 120, L.cx, cy - h / 2 + 68, round.winner === 'me' ? 26 : 8);
  }

  close(): void {
    this.scene.tweens.killTweensOf(this.root);
    this.root.destroy();
  }
}

export interface EndCard {
  winner: Side | null;
  names: readonly [string, string];
  wins: readonly [number, number];
  rounds: readonly Round[];
  /** a new rival can be looked for */
  quick: boolean;
  /** room kept free along the bottom (the word keys) */
  foot: number;
}

export class ResultCard {
  /** Where words of the two hang: right under their names. */
  readonly underNames: number;
  readonly again: TextPress;
  readonly other: TextPress | null;
  readonly menu: TextPress;
  private readonly root: Phaser.GameObjects.Container;
  private readonly note: Phaser.GameObjects.Text;
  private readonly noteW: number;
  private readonly rays: Phaser.GameObjects.Image | null = null;
  private readonly rest: Phaser.GameObjects.Container;
  private wanted = false;

  constructor(
    private readonly scene: OyunScene,
    end: EndCard,
    on: { again: () => void; other: () => void; menu: () => void },
  ) {
    const L = scene.layout;
    const w = L.width - 48;
    const rows = end.rounds.length;
    const h = 396 + rows * 56;
    const block = h + 246;
    const y0 = L.top + 26 + Math.max(0, (L.bottom - end.foot - L.top - 26 - block) / 2);
    const cy = y0 + h / 2;
    const won = end.winner === 'me';
    this.noteW = w - 70;
    const shade = scene.add.rectangle(0, 0, L.width, L.height, 0x0c0216, 0.62).setOrigin(0, 0);
    const body = scene.add.container(L.cx, cy);
    this.root = scene.add.container(0, 0, [shade, body]).setDepth(220);
    if (won) {
      this.rays = scene.add.image(0, -h / 2 + 70, 'w-rays').setBlendMode(Phaser.BlendModes.ADD).setScale(1.3).setTint(HEAT.ember).setAlpha(0.5);
      body.add(this.rays);
    }
    body.add(piece(scene, 0, 0, w, h, 'label'));
    const head = fitText(inkText(scene, 0, -h / 2 + 76, scene.t(won ? 'duel.won' : end.winner ? 'duel.lost' : 'duel.draw'), 92, won ? HEAT.gold : HEAT.text, true), w - 80, 92);
    body.add(head);

    // the two of them, and the rounds each took
    const y1 = -h / 2 + 190;
    body.add(inkText(scene, 0, y1 - 4, ':', 88, HEAT.ash, true));
    SIDES.forEach((side, i) => {
      const s = i === 0 ? -1 : 1;
      const n = inkText(scene, s * 78, y1, `${end.wins[i as 0 | 1]}`, 104, SIDE_COLOR[side], true);
      const name = fitText(inkText(scene, s * (w / 2 - PAD), y1 + 78, end.names[i as 0 | 1], 32, SIDE_COLOR[side]).setOrigin(i, 0.5), w / 2 - PAD - 16, 32);
      body.add([n, name]);
      enter(scene, n, { dx: s * 160, delay: 200, duration: 300, ease: 'Back.easeOut' });
    });
    this.underNames = cy + y1 + 156;
    const y2 = y1 + 116;
    body.add(fuseRule(scene, -w / 2 + PAD, y2, w - PAD * 2, 0.6));
    end.rounds.forEach((r, k) => {
      const y = y2 + 42 + k * 56;
      const row = scene.add.container(0, y, [well(scene, 0, 0, w - 64, 48)]);
      row.add(inkText(scene, 0, -1, scene.t('duel.round', { n: k + 1 }), 25, HEAT.ash));
      SIDES.forEach((side, i) => {
        const s = i === 0 ? -1 : 1;
        const mine = r.winner === side;
        row.add(inkText(scene, s * (w / 2 - PAD - 38), -1, scene.t('hud.height', { n: r.score[i as 0 | 1] }), 32, mine ? SIDE_COLOR[side] : HEAT.ash).setOrigin(i, 0.5));
        if (mine) row.add(new Pips(scene, s * (w / 2 - PAD - 14), 0, 1, side, 24).set(1));
      });
      body.add(row);
      enter(scene, row, { dx: k % 2 ? 60 : -60, delay: 320 + k * 70, duration: 240 });
    });
    this.note = inkText(scene, 0, h / 2 - 42, '', 29, HEAT.text);
    body.add(this.note);

    const by = y0 + h + 74;
    this.again = new TextPress(scene, L.cx, by, 460, 108, scene.t('versus.rematch'), 54, true, on.again);
    const half = 316;
    this.other = end.quick ? new TextPress(scene, L.cx - half / 2 - 6, by + 108, half, 84, scene.t('versus.newFoe'), 34, false, on.other) : null;
    this.menu = new TextPress(scene, end.quick ? L.cx + half / 2 + 6 : L.cx, by + 108, half, 84, scene.t('core.menu'), 34, false, on.menu);
    const keys = [this.again, this.other, this.menu].filter((b) => b !== null);
    this.root.add(this.again);
    this.rest = scene.add.container(0, 0, keys.slice(1));
    this.root.add(this.rest);
    keys.forEach((b, i) => enter(scene, b, { dy: 70, delay: 380 + i * 60, duration: 260, ease: 'Back.easeOut' }));
    enter(scene, body, { dy: 110, duration: 280, ease: 'Back.easeOut' });
    slam(scene, head, 140, L.cx, y0 + 76, won ? 40 : 8);
  }

  /** What there is to say about the rival now. `again`: a rematch is open, asked for, or out of the question; `ask`: they want one. */
  tell(text: string, again: 'yes' | 'asked' | 'no', ask: boolean): void {
    fitText(this.note.setText(text), this.noteW, 29);
    this.note.setColor(ask ? '#ffd257' : '#fff3e0');
    this.again.setVisible(again !== 'no');
    this.again.plate.setAlpha(again === 'yes' ? 1 : 0.3);
    this.again.label.setAlpha(again === 'yes' ? 1 : 0.5);
    this.rest.setY(again === 'no' ? -112 : 0);
    if (ask && !this.wanted && !isCalm(this.scene)) {
      this.wanted = true;
      this.scene.tweens.add({ targets: this.note, scale: 1.08, yoyo: true, repeat: -1, duration: 380, ease: 'Sine.easeInOut' });
    }
  }

  update(dt: number): void {
    if (this.rays && !isCalm(this.scene)) this.rays.rotation += dt * 0.5;
  }

  close(): void {
    this.scene.tweens.killTweensOf(this.root.list);
    this.scene.tweens.killTweensOf(this.note);
    this.root.destroy();
  }
}
