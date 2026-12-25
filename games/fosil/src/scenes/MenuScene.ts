import { badge, type Button, button, iconButton, label, linkLabel, MenuScene as MenuShell, muteButton, progressBar, skinImage, STORE_BUILD, vibrateButton } from '@oyun/core';
import { challengeSeed, storeReviewUrl, type Challenge, type PauseReason } from '@oyun/core/pure';
import Phaser from 'phaser';
import { badgeKey } from '../art/badges';
import { addCardLife, amberLife } from '../fx/CardLife';
import { Helper } from '../fx/Helper';
import { countTo, fillBar, Motes } from '../fx/Motion';
import { Particles } from '../fx/Particles';
import { initSeen } from '../fx/seen';
import { openOnline, PRIVACY_URL } from '../online';
import { backgroundAware, session } from '../session';
import { claimableCount } from '../sim/challenges';
import { at, FOSSIL_BY_ID, FOSSILS, LAYERS, RANKS, TIERS, type Fossil } from '../sim/data';
import { LITH } from '../art/lithology';
import { BAKED, CARVED_PAD, carvedText, cloudTexture, skyTexture, strataTexture } from '../art/skin';
import { fossilKey, FRAME, PALETTE } from '../textures';
import { SFX } from '../sfx';
import { closeVersus } from '../versus';
import { SCENES } from './keys';
import { today } from './progress';
import { big, fitText, fossilName, hitZone, newTag, oddsText, onPaper, outlined, engraved, whole } from './ui';

/** Linear mix of two 0xRRGGBB colours. */
function mix(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ch = (s: number): number => {
    const x = (a >> s) & 0xff;
    const y = (b >> s) & 0xff;
    return Math.round(x + (y - x) * k) << s;
  };
  return ch(16) | ch(8) | ch(0);
}

/** Small deterministic random (the backdrop looks the same every visit). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Cloud {
  c: Phaser.GameObjects.Container;
  speed: number;
}

/** Half the pit's width: a low pit (short phones) is a small one, not a slit. */
const pitRadius = (h: number, width: number): number => Math.min(230, width / 2 - 70, h * 0.98);

/**
 * Title screen: a cut-away of the dig site. A morning sky over the surface (the title, the
 * assistant digging, a survey flag), and below it every stratum of the game in section, deeper
 * ones still dark until you open them. In the middle an excavation pit, strung with a survey
 * grid, holds your rarest find under a work light with a brass museum plaque; then one big
 * golden Play slab, the live race and two specimen drawers: Museum and Ranks; under them a small Privacy link
 * (the policy page in the system browser, App Store 5.1.1 / Play user data policy).
 * Test actions: play, museum, ranks, map, quests, skills, duel, race, dare {false = not now}.
 */
export class MenuScene extends MenuShell {
  protected readonly playScene = SCENES.dig;
  private helper: Helper | null = null;
  private chips: Particles | null = null;
  private beat = 0;
  private clouds: Cloud[] = [];
  private museumButton!: Button;
  private ranksButton!: Button;
  private raceButton!: Button;
  private raceAt = { x: 0, y: 0 };
  private museumX = 0;
  private ranksX = 0;
  private motes: Motes[] = [];
  private mapAt = { x: 0, y: 0 };
  private privacyAt = { x: 0, y: 0 };
  private questsAt = { x: 0, y: 0 };
  private skillsAt = { x: 0, y: 0 };
  private duelAt = { x: 0, y: 0 };
  private dare: { score: number; seed: number; play: Button; later: Button } | null = null;

  constructor() {
    super(SCENES.menu);
  }

  override create(): void {
    closeVersus(this.oyun);
    session(this.oyun).boot(); // away time since the last save, shown on the dig screen
    const L = this.layout;
    const sim = session(this.oyun).sim;
    const motion = !this.oyun.reducedMotion;
    this.cameras.main.setBackgroundColor(PALETTE.night);
    this.beat = 0;
    this.clouds = [];
    this.motes = [];
    this.dare = null;
    // the museum's "New!" ribbons start counting from here (see fx/seen.ts)
    initSeen(this.oyun, FOSSILS.filter((f) => sim.discovered(f.id)).map((f) => f.id));

    // vertical plan, from the safe bottom up (the sky simply grows on tall screens)
    const surfaceY = L.top + 372;
    const cardH = 184;
    // the Privacy link's strip (a full touch height) under the drawers
    const linkY = L.bottom - 46;
    const cardsY = L.bottom - 104 - cardH / 2;
    const raceH = 104;
    const raceY = cardsY - cardH / 2 - 16 - raceH / 2;
    const playH = 130;
    const playY = raceY - raceH / 2 - 14 - playH / 2;
    const plaqueH = 90;
    const plaqueY = playY - playH / 2 - 22 - plaqueH / 2;
    const pitTop = surfaceY + 30;
    const pitBottom = plaqueY - plaqueH / 2 + 18;
    const pitH = Math.max(180, Math.min(330, pitBottom - pitTop));
    const pitY = pitBottom - pitH / 2;

    this.drawSky(surfaceY);
    this.drawStrata(surfaceY, sim.unlocked, sim.layer, motion);
    this.chips = new Particles(this, 40, 60);
    this.drawSurface(surfaceY, motion);
    this.drawTitle(L.top, motion);

    const best = sim.stats.bestId ? FOSSIL_BY_ID.get(sim.stats.bestId) : undefined;
    this.drawPit(L.cx, pitY, pitH, best, motion);
    // idle life: pollen over the grass, dust hanging in the work light of the pit
    const pitRx = pitRadius(pitH, L.width);
    this.motes = [
      new Motes(this, { x: 30, y: surfaceY - 170, w: L.width - 60, h: 160, count: 8, colors: [0xffffff, 0xfff3b0], alpha: 0.8, scale: [0.2, 0.4], rise: -5, depth: -13 }),
      new Motes(this, { x: L.cx - pitRx * 0.55, y: pitY - pitH / 2 + 10, w: pitRx * 1.1, h: pitH - 30, count: 10, colors: [0xfff3c0, 0xffffff], alpha: 0.55, scale: [0.18, 0.4], rise: -9, depth: 3, additive: true }),
    ];
    this.drawPlaque(L.cx, plaqueY, plaqueH, best, motion);
    this.drawPlay(L.cx, playY, playH, motion);
    this.drawRace(L.cx, raceY, raceH, motion);

    const found = FOSSILS.filter((f) => sim.discovered(f.id)).length;
    const cardW = (L.width - 60 - 24) / 2;
    const leftX = 30 + cardW / 2 + 6;
    const rightX = L.width - 30 - cardW / 2 - 6;
    this.museumX = Math.round(leftX);
    this.ranksX = Math.round(rightX);
    this.museumButton = this.drawer(leftX, cardsY, cardW, cardH, this.t('museum.title'), () => this.goTo(SCENES.museum), motion, -1);
    this.fillMuseum(this.museumButton, cardW, found, sim.layer);
    // a bone waits for its place in the Hall of Giants
    if (sim.looseBones > 0) this.museumButton.put([newTag(this, cardW / 2 - 82, -cardH / 2 + 2, this.t('hall.newBone'))]);
    this.ranksButton = this.drawer(rightX, cardsY, cardW, cardH, this.t('menu.ranks'), () => this.goTo(SCENES.ranks), motion, 1);
    this.fillRanks(this.ranksButton, cardW, sim.rank, sim.score.total);

    muteButton(this, L.right - 76, L.top + 76).setDepth(50);
    // online ranking one tap from the menu, not only behind the Ranks screen's corner
    iconButton(this, L.right - 76, L.top + 186, 'globe', () => openOnline(this.oyun), 88).setDepth(50);
    // iOS store build: "Rate ★" (the App Store review page) beside Privacy
    const rateUrl = storeReviewUrl();
    const privX = rateUrl ? L.cx - 120 : L.cx;
    linkLabel(this, privX, linkY, this.t('core.privacy'), PRIVACY_URL, { size: 26, color: PALETTE.mist }).setDepth(50);
    if (rateUrl) linkLabel(this, L.cx + 120, linkY, this.t('core.rate'), rateUrl, { size: 26, color: PALETTE.mist }).setDepth(50);
    this.privacyAt = { x: Math.round(privX), y: Math.round(linkY) };
    this.drawMapButton(L.left + 68, L.top + 62);
    // daily and weekly quests, in the sky under the map (clear of the title and its tag line)
    this.drawQuestsButton(L.left + 68, L.top + 290);
    this.drawSkillsButton(L.left + 184, L.top + 290);
    this.drawDuelButton(L.right - 192, L.top + 290);
    vibrateButton(this, L.right - 76, L.top + 290, 88).setDepth(50);
    // back on the menu after digging: a natural break (an interstitial only every ~15-20 min of play)
    // (not on the first menu after the app starts)
    if (session(this.oyun).menuVisits++ > 0) void this.oyun.ads.adBreak('fosil_menu');
  }

  /** A round paper button in the sky: art, a caption under it, a count when something waits. */
  private skyButton(x: number, y: number, art: Phaser.GameObjects.GameObject, captionKey: string, waiting: string, onTap: () => void): void {
    const c = this.add.container(x, y).setDepth(50);
    const caption = fitText(label(this, 0, 62, this.t(captionKey), { size: 25, color: PALETTE.ink }), 112).setShadow(0, 2, 'rgba(255,248,224,0.9)', 0, false, true);
    c.add([skinImage(this, 0, -4, 88, 82, PALETTE.paper), art, caption]);
    if (waiting) {
      c.add(badge(this, 32, -30, waiting));
      if (!this.oyun.reducedMotion) this.tweens.add({ targets: c, scale: 1.08, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.easeInOut' });
    }
    hitZone(this, x, y + 10, 100, 120, () => {
      this.oyun.audio.play('tap');
      this.oyun.platform.haptic('light');
      onTap();
    }).setDepth(51);
  }

  /** Quests: a clipboard with ticks; the badge counts rewards waiting to be claimed. */
  private drawQuestsButton(x: number, y: number): void {
    const sim = session(this.oyun).sim;
    sim.refreshChallenges(today());
    const ready = claimableCount(sim.challenges);
    const g = this.add.graphics();
    g.fillStyle(PALETTE.gold, 1).fillRect(-19, -24, 38, 48);
    g.fillStyle(0xffffff, 1).fillRect(-14, -18, 28, 37);
    g.fillStyle(PALETTE.teal, 1).fillRect(-9, -29, 18, 10);
    for (let i = 0; i < 3; i++) {
      const ly = -10 + i * 11;
      g.lineStyle(4, PALETTE.mint, 1).lineBetween(-10, ly, -7, ly + 4).lineBetween(-7, ly + 4, -1, ly - 4);
      g.lineStyle(3, PALETTE.ink, 0.6).lineBetween(3, ly, 11, ly);
    }
    this.questsAt = { x, y };
    this.skyButton(x, y, g, 'ch.menu', ready > 0 ? String(ready) : '', () => this.openQuests());
  }

  /** The skill tree; the badge shows when a node can be learned. */
  private drawSkillsButton(x: number, y: number): void {
    const sim = session(this.oyun).sim;
    this.skillsAt = { x, y };
    this.skyButton(x, y, this.add.image(0, 0, 'ico-core').setScale(1.3), 'sk.menu', sim.canLearnAny ? '!' : '', () => this.openSkills());
  }

  /** The 60 second dig to dare a friend with: two crossed picks. */
  private drawDuelButton(x: number, y: number): void {
    this.duelAt = { x, y };
    const art = this.add.container(0, -4, [-1, 1].map((k) => this.add.image(k * 9, 2, 'pick-3').setScale(k * 0.38, 0.38).setAngle(k * -8)));
    this.skyButton(x, y, art, 'duel.menuButton', '', () => this.openDuel());
  }

  private openDuel(): void {
    this.goTo(SCENES.duel, { seed: challengeSeed(this.oyun.rng.int(0, 2 ** 31 - 1)) });
  }

  /** The app was opened with a friend's link: the score to beat, play or not now. */
  private showDare(c: Challenge): void {
    const L = this.layout;
    const h = 560;
    const box = this.add.container(0, 0).setDepth(900);
    const dim = this.add.rectangle(L.cx, L.height / 2, L.width + 60, L.height + 60, 0x0a0502, 0.74).setInteractive();
    const p = this.add.container(L.cx, L.cy);
    const score = label(this, 0, 6, whole(this, c.score), { size: 104, color: PALETTE.glint, display: true });
    p.add([
      skinImage(this, 0, 0, 620, h, PALETTE.paper),
      fitText(label(this, 0, -h / 2 + 68, this.t('duel.link.title'), { size: 44, color: PALETTE.ink, display: true }), 560),
      fitText(label(this, 0, -h / 2 + 128, this.t('duel.link.text'), { size: 29, color: PALETTE.inkSoft }), 560),
      skinImage(this, 0, 4, 540, 156, 0x3a291d, 'face'),
      fitText(score, 500),
      label(this, 0, 116, this.t('duel.link.ask'), { size: 32, color: PALETTE.ink }),
    ]);
    const by = L.cy + h / 2 - 76;
    const close = (): void => {
      this.dare = null;
      box.destroy();
    };
    const later = button(this, L.cx - 146, by, this.t('duel.link.later'), close, { width: 278, height: 104, fontSize: 34, variant: 'secondary' });
    const play = button(this, L.cx + 146, by, this.t('duel.link.play'), () => this.goTo(SCENES.duel, { seed: c.seed, target: c.score }), { width: 278, height: 104, fontSize: 44 });
    box.add([dim, p, later, play]);
    this.dare = { score: c.score, seed: c.seed, play, later };
    this.oyun.audio.playPreset(SFX.gong, { pitch: 5, volume: 0.6 });
    this.oyun.platform.haptic('medium');
    if (!this.oyun.reducedMotion) this.juice.pop(p, 0.84, 280);
  }

  private openSkills(): void {
    this.goTo(SCENES.skills, { from: SCENES.menu });
  }

  private openQuests(): void {
    this.goTo(SCENES.quests);
  }

  /** The depth map, top left: the whole dig in cross-section. */
  private drawMapButton(x: number, y: number): void {
    this.mapAt = { x, y };
    this.skyButton(x, y, this.add.image(0, -1, 'ico-map').setScale(0.95), 'map.menu', '', () => this.openMap());
  }

  private openMap(): void {
    this.goTo(SCENES.map, { from: 'menu' });
  }

  // ---------------------------------------------------------------- backdrop

  private drawSky(surfaceY: number): void {
    const { width } = this.layout;
    this.add.image(0, 0, skyTexture(this, Math.round(width), Math.round(surfaceY + 6))).setOrigin(0).setScale(BAKED).setDepth(-30);
    for (let i = 0; i < 3; i++) {
      const c = this.add.container(width * (0.12 + i * 0.4), surfaceY * (0.14 + i * 0.2)).setDepth(-27);
      c.add(this.add.image(0, 0, cloudTexture(this, i)).setScale(BAKED * (0.75 + i * 0.12)).setAlpha(0.92 - i * 0.12));
      this.clouds.push({ c, speed: 6 + i * 4 });
    }
    if (this.oyun.reducedMotion) return;
    // two pterosaurs ride the morning air
    for (let i = 0; i < 2; i++) {
      const g = this.add.graphics().setDepth(-28);
      g.fillStyle(PALETTE.inkSoft, 0.8 - i * 0.2).fillPoints([[-30, -7], [-13, -9], [-2, -3], [3, -10], [17, -8], [5, -4], [3, 1], [14, -3], [33, -5], [12, 6], [0, 8], [-10, 5]].map(([x, y]) => new Phaser.Math.Vector2(x, y)), true);
      g.setScale(0.8 - i * 0.28).setPosition(-60, surfaceY * (0.36 + i * 0.16));
      this.tweens.add({ targets: g, scaleY: 0.3 - i * 0.08, duration: 340 + i * 60, yoyo: true, repeat: -1, repeatDelay: 500, ease: 'Sine.easeInOut' });
      this.tweens.add({ targets: g, x: width + 60, duration: 19000 + i * 7000, delay: 900 + i * 4200, repeat: -1, repeatDelay: 3000 });
      this.tweens.add({ targets: g, y: g.y - 26, duration: 3100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  private drawStrata(surfaceY: number, unlocked: number, current: number, motion: boolean): void {
    const { width, height } = this.layout;
    const top = surfaceY + 12;
    const bandH = (height - top) / LAYERS.length;
    const r = seeded(11);
    const colors = LAYERS.map((_, i) => (i <= unlocked ? at(FRAME, i) : mix(at(FRAME, i), PALETTE.night, 0.66)));
    this.add.image(0, top, strataTexture(this, Math.round(width), Math.round(height - top), colors)).setOrigin(0).setScale(BAKED).setDepth(-21);
    LAYERS.forEach((_, i) => {
      const y = top + i * bandH;
      const open = i <= unlocked;
      const color = at(colors, i);
      for (const t of engraved(this, 0, y + 16, width, bandH - 14, i, open ? 0.2 : 0.14, Math.min(1, (bandH - 14) / LITH))) t.setDepth(-20);
      // one buried fossil per stratum, at the edges where nothing covers it
      const f = FOSSILS.find((x) => x.layer === i);
      if (f) {
        const fx = i % 2 === 0 ? 76 + r() * 14 : width - 70 - r() * 14;
        const img = this.add.image(fx, y + bandH / 2, fossilKey(f.id)).setScale(0.3).setRotation((r() - 0.5) * 1.2).setDepth(-19);
        if (open) {
          // bedded in the rock: its upper side in shadow; now and then the lamp catches it
          this.add.image(fx, y + bandH / 2 - 3, fossilKey(f.id)).setScale(0.3).setRotation(img.rotation).setTint(PALETTE.shadow).setTintMode(Phaser.TintModes.FILL).setAlpha(0.75).setDepth(-19.5);
          img.setAlpha(0.62).setTint(mix(color, 0xffffff, 0.62));
          if (motion) this.tweens.add({ targets: img, alpha: 1, duration: 700, yoyo: true, hold: 300, repeat: -1, delay: 1200 + i * 900, repeatDelay: 6000 + i * 700, ease: 'Sine.easeInOut' });
        }
        else img.setTint(PALETTE.shadow).setAlpha(0.5);
      }
    });
    // survey rule on the left edge, with a marker at the stratum you dig in now
    const rule = this.add.graphics().setDepth(-18);
    rule.fillStyle(PALETTE.shadow, 0.45).fillRect(0, top, 28, height - top);
    for (let y = top + 6, k = 0; y < height; y += 22, k++) {
      const long = k % 5 === 0;
      rule.fillStyle(PALETTE.paper, long ? 0.75 : 0.4).fillRect(0, y, long ? 22 : 12, 3);
    }
    const my = top + (current + 0.5) * bandH;
    const marker = this.add.graphics().setDepth(-17);
    marker.fillStyle(PALETTE.yellow, 1).fillTriangle(0, -14, 0, 14, 22, 0);
    marker.lineStyle(3, PALETTE.shadow, 0.8).strokeTriangle(0, -14, 0, 14, 22, 0);
    marker.setPosition(26, my);
    if (motion) this.tweens.add({ targets: marker, x: 34, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // twinkles in the rock
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 === 0 ? 44 + r() * 50 : width - 44 - r() * 50;
      const sy = top + 40 + r() * (height - top - 80);
      const s = this.add.image(sx, sy, 'spark').setScale(0).setTint(i % 3 === 0 ? 0xbfe8ff : 0xfff0b0).setDepth(-16);
      if (motion) this.tweens.add({ targets: s, scale: 0.7, duration: 380, delay: 400 + r() * 5000, hold: 120, yoyo: true, repeat: -1, repeatDelay: 2500 + r() * 4000, ease: 'Sine.easeOut' });
      else s.setScale(0.5);
    }
  }

  private drawSurface(surfaceY: number, motion: boolean): void {
    const { width } = this.layout;
    const g = this.add.graphics().setDepth(-15);
    // turf
    const pts: Phaser.Math.Vector2[] = [];
    for (let k = 0; k <= 36; k++) pts.push(new Phaser.Math.Vector2((width * k) / 36, surfaceY - 6 - (k % 2) * 6 - Math.sin(k * 0.7) * 2));
    pts.push(new Phaser.Math.Vector2(width, surfaceY + 16), new Phaser.Math.Vector2(0, surfaceY + 16));
    g.fillStyle(0x6b7a34, 1).fillPoints(pts, true);
    g.fillStyle(0x8c9a4a, 1).fillRect(0, surfaceY - 2, width, 8);
    g.fillStyle(0x4f5a28, 1).fillRect(0, surfaceY + 10, width, 6);
    // a spoil heap where the assistant digs
    g.fillStyle(0x7a4b2a, 1).fillEllipse(376, surfaceY + 2, 110, 40);
    g.fillStyle(0x9b6a3f, 1).fillEllipse(370, surfaceY - 4, 76, 24);
    // survey stake with a flag
    // (it flies to the left: the Challenge button hangs in the sky on the right)
    const sx = 440;
    g.fillStyle(0x8a5a35, 1).fillRect(sx - 4, surfaceY - 110, 8, 116);
    g.fillStyle(PALETTE.shadow, 0.4).fillEllipse(sx, surfaceY + 6, 34, 10);
    const flag = this.add.graphics().setDepth(-14);
    flag.fillStyle(PALETTE.coral, 1).fillTriangle(0, 0, 0, 40, -58, 20);
    flag.fillStyle(0xffffff, 0.25).fillTriangle(0, 0, 0, 14, -26, 9);
    flag.setPosition(sx - 4, surfaceY - 108);
    if (motion) this.tweens.add({ targets: flag, scaleX: 0.78, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // the assistant, digging on the menu at its own rhythm
    this.helper = new Helper(this, 300, surfaceY + 4, 1, this.chips, { x: 356, y: surfaceY - 4 }, 20);
  }

  private drawTitle(top: number, motion: boolean): void {
    const { cx, width } = this.layout;
    const titleY = top + 140;
    const c = this.add.container(cx, titleY).setDepth(30);
    // the name in letters hewn from bone; they drop into place one by one, each in its puff of dust
    const text = this.t('menu.title');
    const size = 88;
    const family = '"Alfa Slab One"';
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.font = `${size}px ${family}`;
    const whole = probe.measureText(text).width;
    const word = this.add.container(0, 0).setScale(Math.min(1, (width - 280) / whole));
    const letters: Phaser.GameObjects.Image[] = [];
    [...text].forEach((ch, i) => {
      if (ch === ' ') return;
      const x = probe.measureText(text.slice(0, i)).width - whole / 2;
      const cut = carvedText(this, ch, size, family);
      letters.push(this.add.image(x - CARVED_PAD, -cut.h * 0.52 - CARVED_PAD, cut.key).setOrigin(0).setScale(BAKED));
    });
    word.add(letters);
    const tag = fitText(label(this, 0, 80, this.t('menu.tagline'), { size: 31, color: PALETTE.ink }), width - 190);
    tag.setShadow(0, 2, 'rgba(255,248,224,0.9)', 0, false, true);
    c.add([word, tag]);
    if (!motion) return;
    tag.setAlpha(0);
    this.tweens.add({ targets: tag, alpha: 1, delay: 480, duration: 220 });
    letters.forEach((l, i) => {
      const y = l.y;
      l.setY(y - 210);
      this.tweens.add({ targets: l, y, delay: 120 + i * 34, duration: 380, ease: 'Bounce.easeOut' });
      // later, a small hop runs through the word
      this.tweens.add({ targets: l, y: y - 9, delay: 6000 + i * 55, duration: 130, yoyo: true, repeat: -1, repeatDelay: 7000, ease: 'Sine.easeOut' });
      const px = cx + (l.x + CARVED_PAD + 26) * word.scaleX;
      if (i % 2 === 0) this.time.delayedCall(250 + i * 34, () => this.chips?.emit(px, titleY + 34, 3, { tint: PALETTE.sand, speed: [30, 110], angle: -Math.PI / 2, spread: 2.6, life: [0.35, 0.6], scale: [0.4, 0.8], endScale: 0.2, alpha: 0.8, gravity: 200 }));
    });
  }

  // ---------------------------------------------------------------- hero: the excavation pit

  private drawPit(cx: number, cy: number, h: number, best: Fossil | undefined, motion: boolean): void {
    const rx = pitRadius(h, this.layout.width);
    const ry = h / 2;
    const r = seeded(23);
    const jitter = Array.from({ length: 28 }, () => 0.93 + r() * 0.12);
    const blob = (s: number, dy = 0): Phaser.Math.Vector2[] =>
      jitter.map((j, k) => {
        const a = (k / jitter.length) * Math.PI * 2;
        return new Phaser.Math.Vector2(cx + Math.cos(a) * rx * s * j, cy + dy + Math.sin(a) * ry * s * j);
      });
    // work light from the surface
    this.add
      .image(cx, cy - ry - 70, 'ray')
      .setOrigin(0.5, 0)
      .setTint(0xfff3c0)
      .setAlpha(0.16)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(4.2, (ry * 2 + 40) / 360)
      .setDepth(2);
    const g = this.add.graphics().setDepth(1);
    g.fillStyle(PALETTE.shadow, 0.55).fillPoints(blob(1.06, 8), true);
    g.fillStyle(0xc9a06a, 1).fillPoints(blob(1.0), true);
    g.fillStyle(0x8a5a35, 1).fillPoints(blob(0.95, 4), true);
    g.fillStyle(0x24160e, 1).fillPoints(blob(0.9, 8), true);
    g.fillStyle(0x3d2716, 1).fillEllipse(cx, cy + ry * 0.5, rx * 1.3, ry * 0.55);
    g.fillStyle(0x4e3220, 1).fillEllipse(cx, cy + ry * 0.55, rx * 0.9, ry * 0.3);
    // survey grid strung over the pit, with pegs on the rim
    const halfW = (y: number): number => rx * 0.97 * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2));
    g.lineStyle(2, PALETTE.paper, 0.6);
    for (const fy of [-0.38, 0.32]) {
      const y = fy * ry;
      const w = halfW(y);
      g.lineBetween(cx - w, cy + y, cx + w, cy + y);
      g.fillStyle(PALETTE.yellow, 1).fillCircle(cx - w, cy + y, 6).fillCircle(cx + w, cy + y, 6);
    }
    for (const fx of [-0.52, 0.52]) {
      const x = fx * rx;
      const hh = ry * 0.97 * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
      g.lineBetween(cx + x, cy - hh, cx + x, cy + hh);
      g.fillStyle(PALETTE.yellow, 1).fillCircle(cx + x, cy - hh, 6).fillCircle(cx + x, cy + hh, 6);
    }
    // the find itself
    const show = this.add.container(cx, cy - 6).setDepth(4);
    const scale = Math.min(1.15, (h * 0.62) / 160);
    if (best) {
      const tier = at(TIERS, best.tier);
      const glow = this.add.image(0, 0, 'glow').setTint(tier.color).setScale(2).setAlpha(0.4);
      show.add(glow);
      show.add(this.add.image(0, 0, fossilKey(best.id)).setScale(scale));
      addCardLife(this, show, best.tier, 160 * scale, 160 * scale, 1);
      if (motion) this.tweens.add({ targets: glow, alpha: 0.6, scale: 2.2, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else {
      show.add(this.add.image(0, 0, fossilKey('topsoil-12')).setScale(scale).setTint(0x120a06).setAlpha(0.9));
      show.add(outlined(this, 0, 0, '?', 84, PALETTE.paper, 10).setAlpha(0.9));
    }
    // a soft brush that keeps cleaning the find
    const brush = this.add.container(cx + rx * 0.42, cy - ry * 0.06).setDepth(5).setAngle(-35);
    const bg = this.add.graphics();
    bg.fillStyle(0x8a5a35, 1).fillRoundedRect(-6, -78, 12, 70, 6);
    bg.fillStyle(0xb8b8c0, 1).fillRect(-9, -14, 18, 12);
    bg.fillStyle(0xe8c890, 1).fillRoundedRect(-11, -4, 22, 30, 4);
    bg.fillStyle(0xc9a06a, 1).fillRect(-11, 18, 22, 8);
    brush.add(bg);
    if (!motion) return;
    show.setScale(0);
    this.tweens.add({
      targets: show,
      scale: 1,
      duration: 650,
      delay: 350,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.chips?.emit(cx, cy, 16, { texture: 'spark', tint: 0xfff0b0, speed: [140, 320], life: [0.4, 0.8], scale: [0.4, 0.9], endScale: 0, gravity: 200 });
        this.tweens.add({ targets: show, y: cy - 16, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      },
    });
    let strokes = 0;
    this.tweens.add({
      targets: brush,
      x: brush.x - 26,
      angle: -22,
      duration: 260,
      yoyo: true,
      repeat: -1,
      repeatDelay: 60,
      delay: 1200,
      ease: 'Sine.easeInOut',
      onYoyo: () => {
        strokes++;
        this.chips?.emit(brush.x - 18, brush.y + 18, 3, { tint: 0xd8b888, speed: [30, 90], angle: -Math.PI / 2, spread: 1.6, life: [0.4, 0.7], scale: [0.25, 0.45], endScale: 0.2, gravity: 120, alpha: 0.8 });
        if (strokes % 6 === 0) this.chips?.emit(cx + (Math.random() - 0.5) * 90, cy - 30 + (Math.random() - 0.5) * 60, 1, { texture: 'spark', tint: 0xffffff, speed: [0, 10], life: [0.5, 0.6], scale: [0.7, 0.9], endScale: 0 });
      },
    });
  }

  private drawPlaque(cx: number, cy: number, h: number, best: Fossil | undefined, motion: boolean): void {
    const w = Math.min(540, this.layout.width - 140);
    const c = this.add.container(cx, cy).setDepth(8);
    c.add(skinImage(this, 0, 0, w, h, PALETTE.paper));
    const textW = w - 56;
    if (best) {
      // a specimen label: what it is on the left, how rare on the right
      const odds = fitText(label(this, textW / 2, 0, oddsText(this, best.odds), { size: 34, color: best.tier === 0 ? PALETTE.ink : onPaper(at(TIERS, best.tier).color), display: true }).setOrigin(1, 0.5), 200);
      const room = textW - odds.displayWidth - 24;
      const head = fitText(label(this, -textW / 2, -22, this.t('menu.rarestTitle'), { size: 24, color: PALETTE.inkSoft }).setOrigin(0, 0.5), room);
      const line = fitText(label(this, -textW / 2, 14, fossilName(this, best), { size: 34, color: PALETTE.ink }).setOrigin(0, 0.5), room);
      c.add([head, line, odds]);
    } else {
      const line = label(this, 0, -2, this.t('menu.noFind'), { size: 28, color: PALETTE.ink, wrap: textW });
      if (line.height > h - 30) fitText(line, textW);
      c.add(line);
    }
    if (!motion) return;
    c.setAlpha(0);
    c.y = cy + 20;
    this.tweens.add({ targets: c, alpha: 1, y: cy, duration: 260, delay: 120, ease: 'Cubic.easeOut' });
  }

  // ---------------------------------------------------------------- buttons

  private drawPlay(cx: number, cy: number, h: number, motion: boolean): void {
    const w = Math.min(520, this.layout.width - 120);
    this.playButton = button(this, cx, cy, '', () => this.play(), { hotkey: 'ENTER', width: w, height: h });
    this.playButton.setDepth(10);
    const pick = this.add.image(-w / 2 + 92, -4, 'pick-0').setScale(0.78).setAngle(-15);
    const text = fitText(label(this, 46, -4, this.t('core.play'), { size: 68, color: PALETTE.ink, display: true }), w - 230);
    this.playButton.put([pick, text]);
    amberLife(this, this.playButton, w, h);
    if (!motion) return;
    // the pick taps the slab now and then
    this.tweens.add({ targets: pick, angle: -50, duration: 180, yoyo: true, repeat: 1, repeatDelay: 80, delay: 1800, loop: -1, loopDelay: 2200, ease: 'Quad.easeIn' });
    this.playButton.setScale(0.92).setAlpha(0);
    this.tweens.add({ targets: this.playButton, scale: 1, alpha: 1, duration: 240, delay: 180, ease: 'Cubic.easeOut' });
  }

  /** The live race: a brick slab with the two diggers at its ends, nodding at each other. */
  private drawRace(cx: number, cy: number, h: number, motion: boolean): void {
    const w = this.layout.width - 72;
    this.raceAt = { x: Math.round(cx), y: Math.round(cy) };
    this.raceButton = button(this, cx, cy, '', () => this.goTo(SCENES.versus), { width: w, height: h, color: PALETTE.coral }).setDepth(10);
    const heads = ([-1, 1] as const).map((f) => this.add.image(f * (w / 2 - 66), -4, f < 0 ? 'racer-head-1' : 'racer-head-3').setScale(0.62).setFlipX(f > 0));
    const room = w - 230;
    this.raceButton.put([
      ...heads,
      fitText(label(this, 0, -23, this.t('versus.title'), { size: 40, color: 0xffffff, display: true }), room).setShadow(0, -2, 'rgba(60,16,6,0.8)', 0, false, true),
      fitText(label(this, 0, 20, this.t('race.menu'), { size: 24, color: 0xffe2cf }), room),
    ]);
    if (!motion) return;
    heads.forEach((o, i) => this.tweens.add({ targets: o, y: -14, angle: i ? -9 : 9, duration: 170, delay: 1500 + i * 420, yoyo: true, repeat: -1, repeatDelay: 1500, ease: 'Sine.easeOut' }));
    this.raceButton.setAlpha(0).setY(cy + 26);
    this.tweens.add({ targets: this.raceButton, alpha: 1, y: cy, duration: 240, delay: 230, ease: 'Cubic.easeOut' });
  }

  /** A chalk slab that is a button: art on the left, its title beside it. */
  private drawer(x: number, y: number, w: number, h: number, title: string, onTap: () => void, motion: boolean, side: -1 | 1): Button {
    const btn = button(this, x, y, '', onTap, { width: w, height: h, color: PALETTE.paper });
    btn.setDepth(10);
    const text = label(this, -w / 2 + 132, -54, title, { size: 31, color: PALETTE.ink, display: true }).setOrigin(0, 0.5);
    btn.put([fitText(text, w - 152)]);
    if (motion) {
      btn.x = x + side * (this.layout.width * 0.6);
      this.tweens.add({ targets: btn, x, duration: 300, delay: 240 + (side > 0 ? 50 : 0), ease: 'Cubic.easeOut' });
    }
    return btn;
  }

  private fillMuseum(btn: Button, w: number, found: number, layer: number): void {
    const ix = -w / 2 + 66;
    const iy = -8;
    const g = this.add.graphics();
    const c = PALETTE.ink;
    g.fillStyle(c, 1).fillTriangle(ix - 40, iy - 14, ix + 40, iy - 14, ix, iy - 38);
    g.fillStyle(PALETTE.paper, 1).fillTriangle(ix - 24, iy - 18, ix + 24, iy - 18, ix, iy - 30);
    g.fillStyle(c, 1).fillRect(ix - 38, iy - 14, 76, 7);
    for (let k = 0; k < 4; k++) g.fillRect(ix - 31 + k * 20, iy - 5, 8, 30);
    g.fillRect(ix - 40, iy + 25, 80, 6).fillRect(ix - 44, iy + 31, 88, 6);
    g.fillStyle(PALETTE.ink, 1).fillCircle(ix, iy - 23, 4);
    btn.put([g]);
    const left = -w / 2 + 132;
    const colW = w - 150;
    const sub = label(this, left, -18, this.t('menu.species', { a: found, b: FOSSILS.length }), { size: 24, color: PALETTE.inkSoft }).setOrigin(0, 0.5);
    fitText(sub, colW);
    // the shelf fills up once the drawer has slid in
    const bar = progressBar(this, left + colW / 2, 18, colW, 18, { color: PALETTE.mint, background: PALETTE.paperLine, value: 0 });
    fillBar(this, bar, found / FOSSILS.length, 600, 560);
    countTo(this, 0, found, 600, (v) => fitText(sub.setText(this.t('menu.species', { a: Math.round(v), b: FOSSILS.length })), colW), 16, 560);
    const where = label(this, left, 48, this.t(`layer.${at(LAYERS, layer).id}`), { size: 22, color: PALETTE.inkSoft }).setOrigin(0, 0.5);
    fitText(where, colW);
    btn.put([sub, bar, where]);
  }

  private fillRanks(btn: Button, w: number, rank: number, score: number): void {
    const ix = -w / 2 + 66;
    const badge = this.add.image(ix, -8, badgeKey(this, rank)).setScale(0.56);
    btn.put([badge]);
    this.tweens.add({ targets: badge, scale: 0.6, yoyo: true, repeat: -1, duration: 1100, ease: 'Sine.easeInOut' });
    const r = at(RANKS, rank);
    const next = RANKS[rank + 1];
    const left = -w / 2 + 132;
    const colW = w - 150;
    const name = label(this, left, -18, this.t(`rank.${r.id}`), { size: 25, color: onPaper(r.color) }).setOrigin(0, 0.5);
    fitText(name, colW);
    const value = next ? (score - r.score) / (next.score - r.score) : 1;
    const bar = progressBar(this, left + colW / 2, 18, colW, 18, { color: r.color, background: PALETTE.paperLine, value: 0 });
    fillBar(this, bar, Math.max(0, Math.min(1, value)), 600, 620);
    const pts = label(this, left, 48, this.t('menu.points', { n: big(this, score) }), { size: 22, color: PALETTE.inkSoft }).setOrigin(0, 0.5);
    fitText(pts, colW);
    btn.put([name, bar, pts]);
  }

  // ---------------------------------------------------------------- loop & hooks

  override update(_t: number, delta: number): void {
    const dt = Math.min(delta, 250) / 1000;
    const { width } = this.layout;
    for (const cl of this.clouds) {
      cl.c.x += cl.speed * dt;
      if (cl.c.x > width + 120) cl.c.x = -120;
    }
    for (const m of this.motes) m.update(dt);
    const ses = session(this.oyun);
    if (ses.pendingChallenge && !this.dare) {
      const c = ses.pendingChallenge;
      ses.pendingChallenge = null;
      this.showDare(c);
    }
    if (!this.helper || !this.chips) return;
    this.beat += dt;
    if (this.beat > 0.9) {
      this.beat = 0;
      this.helper.hits(1);
    }
    const level = Math.max(1, session(this.oyun).sim.level('assistant'));
    this.helper.update(dt, level, false);
    this.chips.update(dt);
  }

  protected override onPlatformPause(reason: PauseReason): void {
    if (backgroundAware(reason)) session(this.oyun).background();
    super.onPlatformPause(reason);
  }

  protected override onPlatformResume(reason: PauseReason): void {
    if (backgroundAware(reason)) session(this.oyun).foreground();
    super.onPlatformResume(reason);
  }

  protected override testActions(): Record<string, (payload: unknown) => void> {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return {
      ...super.testActions(),
      museum: () => this.museumButton.fire(),
      ranks: () => this.ranksButton.fire(),
      map: () => this.openMap(),
      quests: () => this.openQuests(),
      skills: () => this.openSkills(),
      duel: () => this.openDuel(),
      race: () => this.raceButton.fire(),
      dare: (p) => (p === false ? this.dare?.later : this.dare?.play)?.fire(),
    };
  }

  protected override testState() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    const sim = session(this.oyun).sim;
    const pos = (b: Button | undefined): { x: number; y: number } => ({ x: Math.round(b?.x ?? 0), y: Math.round(b?.y ?? 0) });
    return {
      found: FOSSILS.filter((f) => sim.discovered(f.id)).length,
      score: sim.score.total,
      rank: sim.rank,
      // where the buttons sit once the entrance settles (logical px), for real-touch tests
      ui: { play: pos(this.playButton), museum: { x: this.museumX, y: Math.round(this.museumButton?.y ?? 0) }, ranks: { x: this.ranksX, y: Math.round(this.ranksButton?.y ?? 0) }, map: { ...this.mapAt }, privacy: { ...this.privacyAt }, quests: { ...this.questsAt }, skills: { ...this.skillsAt }, duel: { ...this.duelAt }, race: { ...this.raceAt }, dare: this.dare ? { play: pos(this.dare.play), later: pos(this.dare.later) } : null },
      dare: this.dare ? { score: this.dare.score, seed: this.dare.seed } : null,
    };
  }
}
