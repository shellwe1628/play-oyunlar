/**
 * Ranks: a personal ladder (no other players, no leaderboard rows). The current badge glows at its
 * rank's heat over a fuse that burns toward the next one; tabs for the whole ladder with the score
 * breakdown, the records board (best per level with attempts and date, endless height, daily
 * history) and the feats. Test actions: tab, world, back.
 */
import { OyunScene, tabs, touchHitSize, STORE_BUILD, type Tabs } from '@oyun/core';
import Phaser from 'phaser';
import { ensureBadges, RANK_HEAT } from '../render/badges';
import { Fuse, fuseRule } from '../render/fuse';
import { artImage, grain, piece, printedPaper, rgba, rounded } from '../render/material';
import { countUp, enter, isCalm, pressable, wipeIn } from '../render/menuFx';
import { Workshop } from '../render/Workshop';
import { ensureWorldArt } from '../render/worldArt';
import { gameOnline, openOnline } from '../online';
import { gameSave } from '../save';
import { WORLD_COUNT, WORLD_SIZE } from '../sim/levels';
import { ACHIEVEMENTS, nextRank, progressScore, RANKS, rankOf, scoreParts, totalStars } from '../sim/meta';
import { HEAT, PALETTE } from '../textures';
import { fitText, IconTile, inkText } from '../ui';
import { SCENES } from './keys';
import { localDate, menuHead } from './menuHead';

const TABS = ['ladder', 'records', 'feats'] as const;
type Tab = (typeof TABS)[number];

/** A table row: a dark inlay; `heat` lights it (the current rank, an earned feat). */
function drawRow(c: CanvasRenderingContext2D, w: number, h: number, heat: number | null): void {
  rounded(c, 0, 0, w, h, 6);
  c.fillStyle = 'rgba(16,4,28,0.62)';
  c.fill();
  c.save();
  c.clip();
  if (heat !== null) {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, rgba(heat, 0.5));
    g.addColorStop(0.7, rgba(heat, 0.08));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = rgba(heat);
    c.fillRect(0, 0, 4, h);
  }
  grain(c, 0, 0, w, h, 0.18);
  c.fillStyle = 'rgba(255,220,190,0.10)';
  c.fillRect(0, h - 1.5, w, 1.5);
  c.restore();
}

export class RanksScene extends OyunScene {
  private room!: Workshop;
  private rays!: Phaser.GameObjects.Image;
  private back!: IconTile;
  private online!: IconTile;
  private page!: Phaser.GameObjects.Container;
  private tabRow!: Tabs;
  private badge!: Phaser.GameObjects.Image;
  private tab: Tab = 'ladder';
  private recWorld = 1;
  private t0 = 0;

  constructor() {
    super(SCENES.ranks);
  }

  create(): void {
    ensureBadges(this);
    ensureWorldArt(this);
    const L = this.layout;
    this.t0 = 0;
    this.room = new Workshop(this, L.width, L.height);
    this.back = menuHead(this, this.t('ranks.title'), null).back;
    // Online ranking (Google Play Games): the shared panel from @oyun/core/online.
    this.online = new IconTile(this, L.right - 62, L.top + 64, 'ic-globe', () => openOnline(this.oyun));
    void gameOnline(this.oyun).sync();

    // The current rank.
    const d = gameSave(this.oyun).data;
    const score = progressScore(d);
    const r = rankOf(score);
    const heat = RANK_HEAT[r]!;
    piece(this, L.cx, L.top + 246, L.width - 48, 240, 'label');
    const bx = L.left + 146;
    const by = L.top + 246;
    this.rays = this.add.image(bx, by, 'w-rays').setBlendMode(Phaser.BlendModes.ADD).setTint(heat).setScale(0.42).setAlpha(0.6);
    this.add.image(bx, by, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(heat).setScale(2.2).setAlpha(0.6);
    this.badge = this.add.image(bx, by, `badge-${r}`);
    const nx = L.left + 260;
    const room = L.right - nx - 56;
    fitText(inkText(this, nx, L.top + 178, this.t(`rank.${RANKS[r]!.id}` as 'rank.ember'), 58, heat, true).setOrigin(0, 0.5), room);
    const scoreText = inkText(this, nx, L.top + 234, this.t('rank.score', { n: score }), 38).setOrigin(0, 0.5);
    countUp(this, scoreText, 0, score, (n) => this.t('rank.score', { n }), 700, 160);
    const nxt = nextRank(score);
    const from = RANKS[r]!.min;
    const to = nxt ? RANKS[nxt.rank]!.min : from + 1;
    new Fuse(this, nx + 6, L.top + 282, room - 12, 0.9).burnTo(nxt ? (score - from) / (to - from) : 1, 800, 240);
    fitText(inkText(this, nx, L.top + 324, nxt ? this.t('rank.next', { name: this.t(`rank.${RANKS[nxt.rank]!.id}` as 'rank.ember'), n: nxt.need }) : this.t('rank.top'), 27, HEAT.ash).setOrigin(0, 0.5), room);
    if (!isCalm(this)) {
      this.badge.setScale(0.2);
      this.tweens.add({ targets: this.badge, scale: 1, delay: 60, duration: 420, ease: 'Back.easeOut' });
    }

    this.tabRow = tabs(this, L.cx, L.top + 430, [this.t('ranks.ladder'), this.t('ranks.records'), this.t('ranks.achievements')], 0, (i) => this.show(TABS[i]!), { width: L.width - 48, height: 88, fontSize: 32 });
    this.page = this.add.container(0, 0);
    this.show('ladder');
    wipeIn(this);
  }

  /** Rows of the page arrive one after another, top to bottom. */
  private stagger(): void {
    const list = this.page.list;
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!;
      if (o instanceof Phaser.GameObjects.Zone) continue;
      enter(this, o as Phaser.GameObjects.Image, { dy: 14, delay: Math.min(260, i * 4), duration: 200 });
    }
  }

  private row(x: number, y: number, w: number, h: number, heat: number | null): Phaser.GameObjects.Image {
    const W = Math.round(w);
    const H = Math.round(h);
    return artImage(this, x + w / 2, y, `row:${W}x${H}:${heat ?? 'none'}`, W, H, (c) => drawRow(c, W, H, heat), 2);
  }

  private show(tab: Tab): void {
    this.tab = tab;
    this.page.removeAll(true);
    if (tab === 'ladder') this.showLadder();
    else if (tab === 'records') this.showRecords();
    else this.showFeats();
    this.stagger();
  }

  private readonly put = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
    this.page.add(o);
    return o;
  };

  private showLadder(): void {
    const L = this.layout;
    const add = this.put;
    const d = gameSave(this.oyun).data;
    const cur = rankOf(progressScore(d));
    const top = L.top + 492;
    const colW = (L.width - 48 - 12) / 2;
    const foot = 206;
    const pitch = Math.min(104, (L.bottom - 20 - foot - top) / 6);
    const h = pitch - 8;
    RANKS.forEach((rk, i) => {
      const x = L.left + 24 + Math.floor(i / 6) * (colW + 12);
      const y = top + (i % 6) * pitch + pitch / 2;
      const reached = i <= cur;
      add(this.row(x, y, colW, h, i === cur ? HEAT.ember : null));
      add(this.add.image(x + 46, y, `badge-${i}`).setScale(0.38).setAlpha(reached ? 1 : 0.4));
      const nm = add(inkText(this, x + 90, y - 13, this.t(`rank.${rk.id}` as 'rank.ember'), 30, reached ? RANK_HEAT[i]! : HEAT.ash).setOrigin(0, 0.5));
      fitText(nm, colW - 104, 30);
      add(inkText(this, x + 90, y + 18, this.t('rank.score', { n: rk.min }), 23, reached ? HEAT.text : 0xa893b4).setOrigin(0, 0.5));
    });
    // What the score is made of.
    const p = scoreParts(d);
    const rows: [string, number][] = [
      [`${this.t('score.stars')} (${totalStars(d)})`, p.stars],
      [this.t('score.levels'), p.levels],
      [this.t('score.endless'), p.endless],
      [this.t('score.daily'), p.daily],
      [this.t('score.collection'), p.collection],
      [this.t('score.achievements'), p.achievements],
    ];
    const by = top + 6 * pitch + 24;
    add(fuseRule(this, L.left + 24, by, L.width - 48, 0.6));
    rows.forEach(([label, v], i) => {
      const x = L.left + 32 + (i % 2) * (colW + 12);
      const y = by + 40 + Math.floor(i / 2) * 50;
      fitText(add(inkText(this, x, y, label, 26, HEAT.ash).setOrigin(0, 0.5)), colW - 96, 26);
      const num = add(inkText(this, x + colW - 18, y, `${v}`, 30, HEAT.gold).setOrigin(1, 0.5));
      countUp(this, num, 0, v, (n) => `${n}`, 500, 160 + i * 40);
    });
  }

  private showRecords(): void {
    const L = this.layout;
    const add = this.put;
    const d = gameSave(this.oyun).data;
    const lang = this.oyun.lang;
    const top = L.top + 492;
    // Endless and daily first, then the levels of one world.
    const lines: [string, string, string][] = [
      [this.t('records.endless'), d.endlessBest > 0 ? this.t('hud.height', { n: d.endlessBest }) : this.t('records.none'), localDate(d.endlessDate, lang)],
      [this.t('records.dive'), d.diveBest > 0 ? this.t('hud.height', { n: d.diveBest }) : this.t('records.none'), localDate(d.diveDate, lang)],
      [this.t('records.daily'), this.t('records.streak', { n: d.daily.bestStreak }), ''],
    ];
    lines.forEach(([name, val, date], i) => {
      const y = top + 14 + i * 38;
      add(inkText(this, L.left + 36, y, name, 28, HEAT.ash).setOrigin(0, 0.5));
      add(inkText(this, L.right - 36, y, date, 24, 0xa893b4).setOrigin(1, 0.5));
      add(inkText(this, L.right - (date ? 210 : 36), y, val, 28, HEAT.gold).setOrigin(1, 0.5));
    });
    const hist = d.daily.history.slice(-4);
    if (hist.length) {
      hist.forEach((h, i) => {
        const x = L.left + 36 + ((L.width - 72) * (i + 0.5)) / 4;
        add(inkText(this, x, top + 132, `${localDate(h.date, lang, false)}: ${this.t('hud.height', { n: h.best })}`, 23, HEAT.text));
      });
    }
    // World flaps.
    const cw = (L.width - 48) / WORLD_COUNT;
    const wy = top + 194;
    for (let w = 1; w <= WORLD_COUNT; w++) {
      const on = w === this.recWorld;
      const chip = this.add.container(L.left + 24 + (w - 0.5) * cw, wy, [
        artImage(this, 0, 0, `flap:${w}:${on ? 1 : 0}`, cw - 10, 60, (c) => {
          rounded(c, 0, 0, cw - 10, 60, 7);
          c.clip();
          printedPaper(c, 0, 0, cw - 10, 60, w, !on);
          c.fillStyle = on ? 'rgba(20,4,28,0.25)' : 'rgba(20,4,28,0.5)';
          c.fillRect(0, 0, cw, 60);
          if (on) {
            c.fillStyle = rgba(HEAT.gold);
            c.fillRect(0, 55, cw, 5);
          }
        }),
        inkText(this, 0, 0, `${w}`, 34, on ? HEAT.text : HEAT.ash, true),
      ]);
      const hit = touchHitSize(cw - 6, 60);
      chip.setSize(hit.width, hit.height).setInteractive({ useHandCursor: true });
      pressable(this, chip, () => {
        this.oyun.audio.play('tap');
        this.recWorld = w;
        this.show('records');
      });
      add(chip);
    }
    const t0 = wy + 46;
    const pitch = Math.min(64, (L.bottom - 16 - t0) / WORLD_SIZE);
    for (let i = 0; i < WORLD_SIZE; i++) {
      const id = (this.recWorld - 1) * WORLD_SIZE + i + 1;
      const rec = d.levels[id - 1]!;
      const y = t0 + (i + 0.5) * pitch;
      add(this.row(L.left + 24, y, L.width - 48, pitch - 5, null));
      add(inkText(this, L.left + 66, y, `${id}`, 30, id % 10 === 0 ? HEAT.gold : HEAT.text, true));
      add(inkText(this, L.left + 118, y, rec.attempts ? this.t('levels.best', { n: rec.best }) : '', 28, rec.done ? HEAT.gold : HEAT.text).setOrigin(0, 0.5));
      for (let k = 0; k < 3; k++) add(this.add.image(L.left + 232 + k * 32, y, (rec.stars & (1 << k)) !== 0 ? 'star-on' : 'star-off').setScale(0.31));
      add(inkText(this, L.left + 340, y, rec.attempts ? this.t('records.tries', { n: rec.attempts }) : this.t('records.none'), 24, rec.attempts ? HEAT.text : 0xa893b4).setOrigin(0, 0.5));
      add(inkText(this, L.right - 40, y, localDate(rec.bestDate, lang), 24, 0xb9a5c6).setOrigin(1, 0.5));
    }
  }

  private showFeats(): void {
    const L = this.layout;
    const add = this.put;
    const d = gameSave(this.oyun).data;
    const colW = (L.width - 48 - 12) / 2;
    const top = L.top + 492;
    const n = Math.ceil(ACHIEVEMENTS.length / 2);
    const pitch = Math.min(88, (L.bottom - 16 - top) / n);
    ACHIEVEMENTS.forEach((a, i) => {
      const x = L.left + 24 + (i % 2) * (colW + 12);
      const y = top + (Math.floor(i / 2) + 0.5) * pitch;
      const got = (d.achievements & (1 << i)) !== 0;
      add(this.row(x, y, colW, pitch - 6, got ? HEAT.ember : null));
      const pay = add(inkText(this, x + colW - 14, y - 12, `${a.gems}`, 24, got ? HEAT.ash : PALETTE.gem).setOrigin(1, 0.5));
      if (got) {
        pay.setVisible(false);
        add(this.add.image(x + colW - 28, y - 10, 'ic-tick').setScale(0.38).setTint(HEAT.gold));
      } else add(this.add.image(x + colW - 14 - pay.width - 16, y - 12, 'gem').setScale(0.38));
      fitText(add(inkText(this, x + 16, y - 12, this.t(`ach.${a.id}` as 'ach.first'), 27, got ? HEAT.gold : HEAT.text).setOrigin(0, 0.5)), colW - 96, 27);
      const ds = add(inkText(this, x + 16, y + 15, this.t(`achd.${a.id}` as 'achd.first'), 21, HEAT.ash).setOrigin(0, 0.5));
      // Long descriptions (Turkish) are squeezed to the row instead of running past its edge.
      if (ds.width > colW - 28) ds.setScale((colW - 28) / ds.width);
    });
  }

  override update(_t: number, delta: number): void {
    this.t0 += delta;
    const pulse = Math.pow(1 - ((this.t0 / 600) % 1), 3);
    this.room.update(delta / 1000, pulse);
    if (isCalm(this)) return;
    if (!this.tweens.isTweening(this.badge)) this.badge.setScale(1 + pulse * 0.04);
    this.badge.setAngle(Math.sin(this.t0 / 900) * 4);
    this.rays.rotation += (delta / 1000) * 0.35;
    this.rays.setScale(0.42 + pulse * 0.03);
  }

  protected override testState() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const d = gameSave(this.oyun).data;
    const score = progressScore(d);
    return { tab: this.tab, score, rank: rankOf(score), parts: { ...scoreParts(d) }, recWorld: this.recWorld };
  }

  protected override testActions() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      tab: (p: unknown) => this.tabRow.pick(p === 'records' ? 1 : p === 'feats' ? 2 : 0),
      world: (p: unknown) => {
        this.recWorld = Math.min(WORLD_COUNT, Math.max(1, Number(p)));
        if (this.tabRow.value === 1) this.show('records');
        else this.tabRow.pick(1);
      },
      back: () => this.back.fire(),
      online: () => this.online.fire(),
    };
  }
}
