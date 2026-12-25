/**
 * Shop: the trail collection (tiers, prices, earned-only trails), the spark shapes and the power
 * upgrades of Endless and Dive. The selected trail or shape plays live on a zigzagging spark in
 * the test chamber; buy, equip, or try a trail for one run.
 * Test actions: buy (select + buy/equip), select, try, tab, power, back.
 */
import { OyunScene, tabs, toast, touchHitSize, STORE_BUILD, type Tabs } from '@oyun/core';
import Phaser from 'phaser';
import { artImage, grain, mixColor, piece, rgba, rounded } from '../render/material';
import { enter, isCalm, pressable, wipeIn } from '../render/menuFx';
import { Fuse } from '../render/fuse';
import { sparksOf } from '../render/sparks';
import { Workshop } from '../render/Workshop';
import { ensureWorldArt } from '../render/worldArt';
import { hue, Trail } from '../render/Trail';
import { gameSave } from '../save';
import { ACHIEVEMENTS, RANKS } from '../sim/meta';
import { buyPower, POWER_MAX, POWERS, powerStats, upgradeCost, type PowerKind } from '../sim/powers';
import { buySkin, equipSkin, type SkinKind } from '../sim/progress';
import { COLOR_SHIFT_STYLES, SHAPES, TIERS, TRAILS, type TrailTier } from '../sim/skins';
import { HEAT, PALETTE } from '../textures';
import { fitText, type IconTile, inkText, PriceButton, TextPress, type Purse } from '../ui';
import { SCENES } from './keys';
import { localNumber, menuHead } from './menuHead';

/** Registry key: a trail being tried for the next run only. */
export const TRIAL_KEY = 'trialTrail';

type Result = 'bought' | 'owned' | 'poor' | 'earned';
type Tab = SkinKind | 'power';
const TABS: readonly Tab[] = ['trail', 'shape', 'power'];

/** The tiers as metals: plain paper, copper, ember, gold, white-hot; earned ones are struck brass. */
const TIER_METAL: Readonly<Record<TrailTier, number>> = { common: 0xa892b0, rare: 0xc9774a, epic: 0xff8a24, legendary: 0xffd257, mythic: 0xfff0c4, earned: 0xe2b566 };

type TileLook = 'plain' | 'owned' | 'worn';

/** A shop tile: a small paper box with its tier's metal strip along the foot. */
function drawTile(c: CanvasRenderingContext2D, w: number, h: number, metal: number, look: TileLook, sel: boolean): void {
  c.save();
  c.shadowColor = sel ? 'rgba(255,130,30,0.95)' : 'rgba(8,0,16,0.7)';
  c.shadowBlur = sel ? 30 : 12;
  c.shadowOffsetY = sel ? 0 : 6;
  c.fillStyle = sel ? '#ff8a24' : '#0c0216';
  rounded(c, 0, 0, w, h, 9);
  c.fill();
  c.restore();
  c.save();
  rounded(c, 0, 0, w, h, 9);
  c.clip();
  const body = look === 'plain' ? 0x26123a : 0x43235c;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgba(mixColor(body, 0xffd9c0, 0.16)));
  g.addColorStop(0.16, rgba(body));
  g.addColorStop(1, rgba(mixColor(body, 0x08000f, 0.45)));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  grain(c, 0, 0, w, h, 0.26);
  const m = c.createLinearGradient(0, h - 9, 0, h);
  m.addColorStop(0, rgba(mixColor(metal, 0xffffff, 0.3)));
  m.addColorStop(1, rgba(mixColor(metal, 0x100010, 0.35)));
  c.fillStyle = m;
  c.fillRect(0, h - 9, w, 9);
  c.restore();
  if (sel || look === 'worn') {
    c.strokeStyle = rgba(sel ? 0xffc766 : HEAT.brass);
    c.lineWidth = sel ? 5 : 3;
    rounded(c, 1.5, 1.5, w - 3, h - 3, 8);
    c.stroke();
  }
}

interface Tile {
  i: number;
  root: Phaser.GameObjects.Container;
  plate: Phaser.GameObjects.Image;
  price: Phaser.GameObjects.Text;
  mark: Phaser.GameObjects.Image;
}

export class SkinsScene extends OyunScene {
  private room!: Workshop;
  private back!: IconTile;
  private purse!: Purse;
  /** The chamber, and what stands in front of the trail drawn in it. */
  private stage!: Phaser.GameObjects.Container;
  private front!: Phaser.GameObjects.Container;
  private stageTop = 0;
  private streaks: Phaser.GameObjects.Image[] = [];
  private ring!: Phaser.GameObjects.Image;
  private twinkles: Phaser.GameObjects.Image[] = [];
  private preview!: Phaser.GameObjects.Image;
  private previewGlow!: Phaser.GameObjects.Image;
  private trail!: Trail;
  private nameText!: Phaser.GameObjects.Text;
  private tierText!: Phaser.GameObjects.Text;
  private actBtn!: PriceButton;
  private tryBtn!: TextPress;
  private onLabel!: Phaser.GameObjects.Container;
  private grid!: Phaser.GameObjects.Container;
  private tabRow!: Tabs;
  private tiles: Tile[] = [];
  private tab: Tab = 'trail';
  private kind: SkinKind = 'trail';
  private sel = 0;
  private t0 = 0;
  private px = 360;
  private py = 0;
  private pdir = 1;

  constructor() {
    super(SCENES.skins);
  }

  create(): void {
    ensureWorldArt(this);
    const L = this.layout;
    this.t0 = 0;
    this.tiles = [];
    this.streaks = [];
    this.twinkles = [];
    this.tab = 'trail';
    this.kind = 'trail';
    this.room = new Workshop(this, L.width, L.height);
    const head = menuHead(this, this.t('skins.title'), gameSave(this.oyun).data.gems);
    this.back = head.back;
    this.purse = head.purse!;
    this.tabRow = tabs(this, L.cx, L.top + 172, [this.t('skins.trails'), this.t('skins.shapes'), this.t('shop.powers')], 0, (i) => this.showTab(TABS[i]!), { width: L.width - 48, height: 88, fontSize: 32 });

    // The test chamber: a dark box behind a brass-ruled frame where the spark climbs in place,
    // drawing the selected trail; nothing leaves the box.
    const w = L.width - 48;
    const h = 312;
    this.stageTop = L.top + 234;
    const x0 = L.cx - w / 2;
    this.stage = this.add.container(0, 0);
    this.stage.add(piece(this, L.cx, this.stageTop + h / 2, w, h, 'label', 0x1a0a28));
    for (let i = 0; i < 8; i++) {
      const s = this.add
        .image(x0 + 44 + i * 84, this.stageTop + 60 + ((i * 97) % 180), 'streak')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xffb070)
        .setScale(1, 0.5 + (i % 3) * 0.2)
        .setAlpha(0.1);
      this.streaks.push(s);
    }
    this.stage.add(this.streaks);
    const mask = this.make.graphics({}, false).fillRect(x0 + 12, this.stageTop + 12, w - 24, h - 24);
    const pg = this.add.graphics();
    pg.setMask(mask.createGeometryMask());
    this.trail = new Trail(pg);
    this.trail.length = 250;
    this.trail.boost = 1.35;
    this.front = this.add.container(0, 0);
    const sy = this.stageTop + 62;
    this.previewGlow = this.add.image(L.cx, sy, 'glow').setBlendMode(Phaser.BlendModes.ADD).setScale(1.6);
    this.preview = this.add.image(L.cx, sy, 'spark-0').setScale(1.3);
    this.ring = this.add.image(L.cx, sy, 'ring-burst').setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.trail.reset(this.px, 0);
    this.nameText = inkText(this, L.cx, this.stageTop + h - 74, '', 46, HEAT.text, true);
    this.tierText = inkText(this, L.cx, this.stageTop + h - 34, '', 28);
    // the names read over whatever the trail draws behind them
    for (const t of [this.nameText, this.tierText]) t.setStroke('#1a0a28', 10);
    this.front.add([this.previewGlow, this.preview, this.ring, this.nameText, this.tierText]);
    const by = this.stageTop + h + 52;
    this.actBtn = new PriceButton(this, L.cx - 170, by, 324, 84, () => this.act());
    this.tryBtn = new TextPress(this, L.cx + 170, by, 324, 84, this.t('shop.try'), 34, false, () => this.tryIt());
    // An equipped item shows a gold tick instead of a dead button.
    const on = inkText(this, 22, 0, this.t('skins.equipped'), 40, HEAT.gold);
    this.onLabel = this.add.container(L.cx, by, [this.add.image(-on.width / 2 - 14, 0, 'ic-tick').setScale(0.55).setTint(HEAT.gold), on]);
    this.front.add([this.actBtn, this.tryBtn, this.onLabel]);

    this.grid = this.add.container(0, 0);
    this.showTab('trail');
    wipeIn(this);
  }

  /** A ring that opens from the preview spark (select, equip, buy). */
  private pulseRing(color: number, to = 1.1): void {
    if (isCalm(this)) return;
    this.tweens.killTweensOf(this.ring);
    this.ring.setVisible(true).setPosition(this.preview.x, this.preview.y).setScale(0.2).setAlpha(0.85).setTint(color);
    this.tweens.add({ targets: this.ring, scale: to, alpha: 0, duration: 320, ease: 'Cubic.easeOut', onComplete: () => this.ring.setVisible(false) });
  }

  private tierColor(): number {
    return this.kind === 'trail' ? TIER_METAL[TRAILS[this.sel]!.tier] : HEAT.gold;
  }

  private showTab(tab: Tab): void {
    const L = this.layout;
    this.tab = tab;
    this.grid.removeAll(true);
    this.tiles = [];
    this.twinkles = [];
    this.stage.setVisible(tab !== 'power');
    this.front.setVisible(tab !== 'power');
    this.trail.g.setVisible(tab !== 'power');
    if (tab === 'power') {
      this.showPowers(true);
      return;
    }
    this.kind = tab;
    const d = gameSave(this.oyun).data;
    this.sel = tab === 'trail' ? d.skin.trail : d.skin.shape;
    const list = tab === 'shape' ? SHAPES : TRAILS;
    const cols = tab === 'shape' ? 4 : 5;
    const rows = Math.ceil(list.length / cols);
    const top = this.stageTop + 312 + 108;
    const px = (L.width - 40) / cols;
    const py = Math.min(tab === 'shape' ? 190 : 150, (L.bottom - 16 - top) / rows);
    const cw = Math.round(px - 10);
    const ch = Math.round(py - 10);
    for (let i = 0; i < list.length; i++) {
      const x = L.left + 20 + ((i % cols) + 0.5) * px;
      const y = top + (Math.floor(i / cols) + 0.5) * py;
      const plate = this.tilePlate(cw, ch, tab === 'trail' ? TIER_METAL[TRAILS[i]!.tier] : HEAT.brass, 'plain', false);
      const parts: Phaser.GameObjects.GameObject[] = [plate];
      const iy = -ch * 0.16;
      if (tab === 'shape') parts.push(this.add.image(0, iy, `spark-${i}`).setScale(1.1));
      else {
        const t = TRAILS[i]!;
        const sw = this.add.graphics();
        const shift = COLOR_SHIFT_STYLES.includes(t.style) || t.style === 'rainbow';
        for (let k = 0; k < 6; k++) {
          const col = shift ? hue(k / 6) : mixColor(t.head, t.tail, k / 5);
          sw.lineStyle(13 - k * 1.4, col, 1);
          sw.lineBetween(-34 + k * 12, (k % 2 ? 1 : -1) * 13 + iy, -22 + k * 12, (k % 2 ? -1 : 1) * 13 + iy);
        }
        parts.push(sw);
      }
      const price = inkText(this, 0, ch / 2 - 26, '', 27);
      const mark = this.add.image(0, ch / 2 - 26, 'gem').setScale(0.4);
      parts.push(price, mark);
      const root = this.add.container(x, y, parts);
      const hit = touchHitSize(cw, ch);
      root.setSize(hit.width, hit.height).setInteractive({ useHandCursor: true });
      pressable(this, root, () => this.select(i));
      // The rarest trails twinkle in the grid.
      const tier = tab === 'trail' ? TIERS.indexOf(TRAILS[i]!.tier) : 0;
      if (tier >= 3) {
        const tw = this.add.image(cw / 2 - 16, -ch / 2 + 16, 'w-star4').setBlendMode(Phaser.BlendModes.ADD).setTint(TIER_METAL[TRAILS[i]!.tier]).setScale(0.5);
        root.add(tw);
        this.twinkles.push(tw);
      }
      this.grid.add(root);
      this.tiles.push({ i, root, plate, price, mark });
    }
    this.refresh();
    // Tiles come in row by row (after refresh has set each one's rest scale).
    for (const t of this.tiles) enter(this, t.root, { dy: 24, delay: 40 + Math.floor(t.i / cols) * 40, duration: 220 });
  }

  private tilePlate(w: number, h: number, metal: number, look: TileLook, sel: boolean): Phaser.GameObjects.Image {
    return artImage(this, 0, 0, `tile:${w}x${h}:${metal.toString(16)}:${look}:${sel ? 1 : 0}`, w, h, (c) => drawTile(c, w, h, metal, look, sel));
  }

  private ownedMask(): number {
    const d = gameSave(this.oyun).data;
    return this.kind === 'shape' ? d.skin.ownedShapes : d.skin.ownedTrails;
  }

  /** How an earned-only trail is got. */
  private earnText(i: number): string {
    const u = TRAILS[i]!.unlock;
    if (!u) return '';
    if ('calendar' in u) return this.t('shop.earnWeek');
    if ('rank' in u) return this.t('shop.earnRank', { name: this.t(`rank.${RANKS[u.rank]!.id}` as 'rank.ember') });
    return this.t('shop.earnAch', { name: this.t(`ach.${u.achievement}` as 'ach.first') });
  }

  private refresh(): void {
    const d = gameSave(this.oyun).data;
    this.purse.countTo(d.gems);
    if (this.tab === 'power') return;
    const L = this.layout;
    const isTrail = this.kind === 'trail';
    const tr = TRAILS[isTrail ? this.sel : d.skin.trail]!;
    this.preview.setTexture(`spark-${isTrail ? d.skin.shape : this.sel}`);
    this.trail.head0 = tr.head;
    this.trail.tail0 = tr.tail;
    this.trail.rainbow = false;
    this.trail.style = tr.style;
    this.trail.tier = TIERS.indexOf(tr.tier);
    this.previewGlow.setTint(tr.tail);
    const owned = (this.ownedMask() & (1 << this.sel)) !== 0;
    const on = (isTrail ? d.skin.trail : d.skin.shape) === this.sel;
    const earned = isTrail && !!tr.unlock;
    fitText(this.nameText.setText(isTrail ? this.t(`trail.${tr.id}` as 'trail.white') : this.t(`shape.${SHAPES[this.sel]!.id}` as 'shape.orb')), L.width - 120, 46);
    fitText(this.tierText.setText(!isTrail ? '' : earned && !owned ? this.earnText(this.sel) : this.t(`tier.${tr.tier}` as 'tier.common')).setColor(rgba(this.tierColor())), L.width - 120, 28);
    const price = (isTrail ? TRAILS : SHAPES)[this.sel]!.price;
    const tryable = isTrail && !owned;
    const buyable = !on && !(earned && !owned);
    this.actBtn.setVisible(buyable).set(owned ? this.t('shop.equip') : this.t('shop.buy'), owned ? null : price, owned || d.gems >= price);
    this.onLabel.setVisible(on);
    this.tryBtn.setVisible(tryable);
    // A button that stands alone sits under the middle of the chamber.
    this.actBtn.setX(tryable ? L.cx - 170 : L.cx);
    this.tryBtn.setX(buyable ? L.cx + 170 : L.cx);
    const trial = this.registry.get(TRIAL_KEY) as number | undefined;
    const trying = trial === this.sel && isTrail;
    this.tryBtn.setText(trying ? this.t('shop.trying') : this.t('shop.try'));
    for (const t of this.tiles) {
      const own = (this.ownedMask() & (1 << t.i)) !== 0;
      const eq = (isTrail ? d.skin.trail : d.skin.shape) === t.i;
      const item = (isTrail ? TRAILS : SHAPES)[t.i]!;
      const isEarned = isTrail && !!TRAILS[t.i]!.unlock;
      const s = t.i === this.sel;
      const w = Math.round(t.plate.displayWidth - 52);
      const h = Math.round(t.plate.displayHeight - 52);
      const fresh = this.tilePlate(w, h, isTrail ? TIER_METAL[TRAILS[t.i]!.tier] : HEAT.brass, eq ? 'worn' : own ? 'owned' : 'plain', s);
      t.plate.setTexture(fresh.texture.key);
      fresh.destroy();
      const cost = !own && !isEarned;
      t.price.setText(cost ? `${item.price}` : '').setColor(rgba(item.price > d.gems ? 0xd3a5a8 : HEAT.text));
      t.mark.setTexture(cost ? 'gem' : own ? 'ic-tick' : 'ic-lock').setScale(cost ? 0.4 : 0.34).setVisible(cost || eq || (isEarned && !own));
      if (cost) t.mark.clearTint();
      else t.mark.setTint(own ? HEAT.gold : HEAT.ash);
      t.mark.setX(cost ? -t.price.width / 2 - 4 : 0);
      t.price.setX(cost ? 16 : 0);
      t.root.setData('rest', s ? 1.04 : 1);
      if (!this.tweens.isTweening(t.root)) t.root.setScale(s ? 1.04 : 1);
    }
  }

  private select(i: number): void {
    this.sel = i;
    this.oyun.audio.play('tap');
    this.juice.pop(this.preview, 1.2);
    this.refresh();
    this.pulseRing(this.tierColor(), 0.9);
  }

  /** The powers of Endless and Dive: what each does now, what the next upgrade makes of it. */
  private showPowers(first = false): void {
    const L = this.layout;
    this.grid.removeAll(true);
    const d = gameSave(this.oyun).data;
    const lang = this.oyun.lang;
    const w = L.width - 48;
    const top = L.top + 232;
    const note = inkText(this, L.cx, 0, this.t('power.where'), 30, HEAT.ash);
    this.grid.add(note);
    const pitch = Math.min(360, (L.bottom - 78 - top) / POWERS.length);
    note.setY(top + pitch * POWERS.length + 32);
    const h = Math.round(pitch - 22);
    POWERS.forEach((kind, i) => {
      const lv = d.power[kind];
      const cost = upgradeCost(d, kind);
      const card = this.add.container(L.cx, top + (i + 0.5) * pitch, [piece(this, 0, 0, w, h, 'label')]);
      const ix = -w / 2 + 112;
      const ty = -h / 2 + 100;
      card.add([
        this.add.image(ix, ty, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(HEAT.ember).setScale(1.9).setAlpha(0.35 + lv * 0.12),
        piece(this, ix, ty, 128, 128, 'lid', 0x3a1b4e),
        this.add.image(ix, ty, `pw-${kind}`).setScale(0.86).setTint(HEAT.gold),
      ]);
      // Three short fuses, one lit for every upgrade bought.
      for (let k = 0; k < POWER_MAX; k++) card.add(new Fuse(this, w / 2 - 36 - (POWER_MAX - k) * 54, -h / 2 + 54, 46, 0.85).set(k < lv ? 1 : 0));
      const x0 = -w / 2 + 208;
      const room = w / 2 - x0 - 36;
      card.add(fitText(inkText(this, x0, -h / 2 + 52, this.t(`power.${kind}`), 46, HEAT.text, true).setOrigin(0, 0.5), room - 196));
      const desc = inkText(this, x0, -h / 2 + 86, this.t(`power.${kind}.desc`), 28, HEAT.ash).setOrigin(0, 0).setAlign('left');
      desc.setWordWrapWidth(room).setLineSpacing(2);
      card.add(desc);
      const secs = (n: number): string => this.t('power.seconds', { n: localNumber(powerStats(kind, n).seconds, lang) });
      const by = h / 2 - 66;
      const now = inkText(this, -w / 2 + 48, by, secs(lv), 38, HEAT.text).setOrigin(0, 0.5);
      card.add(now);
      if (cost !== null) {
        const ax = -w / 2 + 48 + now.width + 28;
        card.add([this.add.image(ax, by, 'ic-back').setScale(0.36).setFlipX(true).setTint(HEAT.ember), inkText(this, ax + 24, by, secs(lv + 1), 38, HEAT.gold).setOrigin(0, 0.5)]);
        card.add(new PriceButton(this, w / 2 - 36 - 128, by, 256, 84, () => this.upgrade(kind)).set(this.t('power.upgrade'), cost, d.gems >= cost));
      } else card.add([this.add.image(w / 2 - 150, by, 'ic-tick').setScale(0.5).setTint(HEAT.gold), inkText(this, w / 2 - 120, by, this.t('power.max'), 38, HEAT.gold).setOrigin(0, 0.5)]);
      card.setData('kind', kind);
      this.grid.add(card);
      if (first) enter(this, card, { dy: 40, delay: 30 + i * 50, duration: 240 });
    });
  }

  private upgrade(kind: PowerKind): void {
    const store = gameSave(this.oyun);
    const cost = upgradeCost(store.data, kind) ?? 0;
    let r: ReturnType<typeof buyPower> = 'max';
    store.update((d) => void (r = buyPower(d, kind)));
    const result = r as ReturnType<typeof buyPower>;
    if (result !== 'bought') {
      this.oyun.audio.play('hit', { volume: 0.4 });
      this.oyun.platform.haptic('error');
      if (result === 'poor') toast(this, this.t('skins.need', { n: cost - store.data.gems }));
      return;
    }
    this.oyun.audio.play('win');
    this.oyun.platform.haptic('success');
    this.purse.countTo(store.data.gems);
    if (this.tab !== 'power') return;
    this.showPowers();
    const card = this.grid.list.find((o) => o.getData('kind') === kind) as Phaser.GameObjects.Container | undefined;
    if (!card) return;
    sparksOf(this).burst(this.layout.left + 136, card.y - 10, isCalm(this) ? 2 : 34, { speed: 680, life: 0.6 });
    this.juice.pop(card, 1.04);
  }

  private act(): void {
    const r = this.apply(this.kind, this.sel);
    this.feedback(this.kind, this.sel, r);
  }

  private tryIt(): void {
    if (this.kind !== 'trail') return;
    this.registry.set(TRIAL_KEY, this.sel);
    this.oyun.audio.play('pop');
    toast(this, this.t('shop.trying'));
    this.refresh();
  }

  /** Select, then buy (or equip when owned). */
  private choose(kind: SkinKind, i: number): void {
    if (kind !== this.tab) this.tabRow.pick(TABS.indexOf(kind));
    this.sel = i;
    const r = this.apply(kind, i);
    this.feedback(kind, i, r);
  }

  private feedback(kind: SkinKind, i: number, result: Result): void {
    const store = gameSave(this.oyun);
    const list = kind === 'shape' ? SHAPES : TRAILS;
    if (result === 'poor' || result === 'earned') {
      this.oyun.audio.play('hit', { volume: 0.4 });
      this.oyun.platform.haptic('error');
      if (result === 'poor') toast(this, this.t('skins.need', { n: list[i]!.price - store.data.gems }));
      const tile = this.tiles.find((t) => t.i === i);
      if (tile) this.juice.squash(tile.root, 0.2);
      this.refresh();
      return;
    }
    if (result === 'bought') {
      this.oyun.audio.play('win');
      sparksOf(this).burst(this.preview.x, this.preview.y, isCalm(this) ? 2 : 40, { speed: 760, life: 0.65 });
      this.oyun.platform.haptic('success');
      if (kind === 'trail' && this.registry.get(TRIAL_KEY) === i) this.registry.remove(TRIAL_KEY);
    } else this.oyun.audio.play('pop');
    this.juice.pop(this.preview, 1.3);
    this.refresh();
    this.pulseRing(result === 'bought' ? PALETTE.gold : this.tierColor(), result === 'bought' ? 1.35 : 1.1);
    const tile = this.tiles.find((t) => t.i === i);
    if (tile && !this.tweens.isTweening(tile.root)) this.juice.pop(tile.root, 1.18);
    this.juice.pop(this.onLabel, 1.25);
  }

  private apply(kind: SkinKind, i: number): Result {
    let result: Result = 'owned';
    gameSave(this.oyun).update((d) => {
      result = buySkin(d, kind, i);
      if (result === 'owned') equipSkin(d, kind, i);
    });
    return result;
  }

  override update(_t: number, delta: number): void {
    this.t0 += delta;
    const dt = delta / 1000;
    const pulse = Math.pow(1 - ((this.t0 / 520) % 1), 3);
    this.room.update(dt, pulse);
    if (this.tab === 'power') return;
    const v = 520;
    // Preview zigzag around the centre, scrolling in place.
    if (Math.abs(this.px - 360) > 110) this.pdir = this.px > 360 ? -1 : 1;
    const ox = this.px;
    const oy = this.py;
    this.px += this.pdir * v * dt;
    this.py += v * dt;
    this.trail.sample(ox, oy, Math.abs(this.px - 360) > 109);
    const L = this.layout;
    this.trail.pulse = pulse;
    this.trail.g.setPosition(L.cx - 360, this.preview.y + this.py);
    this.trail.draw(this.px, this.py, 0.95);
    this.preview.setX(L.cx - 360 + this.px).setAngle(this.pdir * 30);
    const tr = TRAILS[this.kind === 'trail' ? this.sel : gameSave(this.oyun).data.skin.trail]!;
    if (COLOR_SHIFT_STYLES.includes(tr.style)) this.preview.setTint(hue((this.t0 / 1400) % 1));
    else this.preview.clearTint();
    this.previewGlow.setX(this.preview.x).setScale(1.5 + pulse * 0.3);
    if (isCalm(this)) return;
    // Streaks fall through the chamber and fade at both ends, so they never leave it.
    for (let i = 0; i < this.streaks.length; i++) {
      const s = this.streaks[i]!;
      let k = (s.y - this.stageTop - 50) / 212 + dt * (1.1 + (i % 3) * 0.35);
      if (k > 1) k -= 1;
      s.setY(this.stageTop + 50 + k * 212).setAlpha(0.2 * Math.sin(Math.PI * k));
    }
    for (let i = 0; i < this.twinkles.length; i++) {
      const tw = Math.max(0, Math.sin(this.t0 / 240 + i * 1.7));
      this.twinkles[i]!.setScale(0.25 + 0.4 * tw).setAlpha(0.35 + 0.65 * tw).setAngle(this.t0 * 0.05 + i * 30);
    }
  }

  protected override testState() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const d = gameSave(this.oyun).data;
    return {
      wallet: d.gems,
      shape: d.skin.shape,
      trail: d.skin.trail,
      ownedShapes: d.skin.ownedShapes,
      ownedTrails: d.skin.ownedTrails,
      tab: this.tab,
      power: { ...d.power },
      selected: this.sel,
      trial: (this.registry.get(TRIAL_KEY) as number | undefined) ?? -1,
      achievements: ACHIEVEMENTS.length,
    };
  }

  protected override testActions() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      buy: (p: unknown) => {
        const o = p as { kind: SkinKind; i: number };
        this.choose(o.kind, o.i);
      },
      select: (p: unknown) => {
        const o = p as { kind: SkinKind; i: number };
        if (o.kind !== this.tab) this.tabRow.pick(TABS.indexOf(o.kind));
        this.select(o.i);
      },
      try: () => this.tryIt(),
      tab: (p: unknown) => this.tabRow.pick(Math.max(0, TABS.indexOf(p as Tab))),
      power: (p: unknown) => {
        const kind = POWERS.find((k) => k === p);
        if (kind) this.upgrade(kind);
      },
      back: () => this.back.fire(),
    };
  }
}
