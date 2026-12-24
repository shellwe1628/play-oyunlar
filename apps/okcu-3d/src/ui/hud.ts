/**
 * The interface layer and the sound of the 3D renderer: input, aim feedback, HUD, title, card pick
 * (with the rewarded +1 card), the adventure map, result (with the rewarded revive and double
 * coins). It listens to the world's events and gives each one its sound and its share of the
 * screen: headlines go to the announcer (voice.ts), news of the save to the toast. The behaviour
 * follows the 2D game's GameScene; the look is this app's own (theme.ts).
 *
 * URL switches (web builds only, see ../dev.ts): ?lang=, ?markers=0 (hide the world markers this
 * module draws: enemy health pills, "!" telegraph, reload ring), ?safe=top,bottom.
 */
import { challengeSeed, CORE_STRINGS, createAudio, createI18n, localDay, pickLanguage, reviewMoment, watchChallenges, webStorage } from '@oyun/core/pure';
import { DRAG_DEAD } from '@okcu/scenes/keys';
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import { canUpgrade, type ChestKind } from '@sim/arsenal';
import { bowTier } from '@sim/bow';
import { CHAPTERS, stageOf, STAGES } from '@sim/chapters';
import { openQueuedChest } from '@sim/chests';
import { duelCanAim, finishDuel, nextRival, type DuelOutcome } from '@sim/duel';
import { RUSH_BOSSES } from '@sim/modes';
import { progressScore, rankOf } from '@sim/progress';
import { boughtToday, peekOffers } from '@sim/shop';
import { WEAPON_IDS, WEAPON_MAX } from '@sim/weapons';
import { weekView } from '@sim/weekly';
import type { GameEvent, World } from '@sim/world';
import type { Frame, Game, Module, Stage } from '../contract';
import { DEV_LANG, DEV_MARKERS, DEV_SAFE, DEV_TEST_RUN } from '../dev';
import { nextAngle } from '../view/angles';
import { createChallengeUi } from './challenge';
import { createChestScreen } from './chest';
import { createDuelUi } from './duel';
import { calmMotion, EASE, el, FACE, injectStyle, Label, rerenderLabels, roundButton, setLabelRes, Timers } from './dom';
import { num } from './fmt';
import { svgIcon } from './icons';
import { tag } from './juice';
import { createMenus } from './menus';
import { todayKey } from './save';
import { createShell, type TabId } from './shell';
import { createPainter, HUD, type PullState } from './paint';
import { createTracker } from './progress';
import { createCards, createResult, type OfferKind, type T, type Ui } from './screens';
import { APP_STRINGS } from './strings';
import { createTitle } from './title';
import { boardShadow, GOLD_BG, OAK_BG, ON_GOLD, WALNUT_BG } from './theme';
import { createRoute } from './route';
import { createStageTrack } from './track';
import { voice } from './voice';

const CX = 360;

export function createHud(stage: Stage, game: Game): Module {
  injectStyle();
  const i18n = createI18n(APP_STRINGS, pickLanguage(navigator.languages, DEV_LANG), { base: CORE_STRINGS, onMissing: (key) => console.warn(`[okcu-3d] missing string ${key}`) });
  const t: T = (key, p) => i18n.t(key as Parameters<typeof i18n.t>[0], p);
  const storage = webStorage();
  const audio = createAudio({ storage, key: 'oyun:okcu-3d:audio' });
  const unlock = (): void => audio.unlock();
  // core's createGame: the platform's pause (an ad on screen, the app hidden) silences the game
  game.platform.onLifecycle((e) => (e.type === 'pause' ? audio.suspend() : audio.resume()));
  const showMarkers = DEV_MARKERS;

  // ---- layers, bottom to top: shapes canvas, the logical DOM layer
  const painter = createPainter(stage);
  const layer = el('div', 'ok-layer', stage.overlay);
  const hudGroup = el('div', 'ok-group', layer);
  const floatGroup = el('div', 'ok-group', layer);
  const titleGroup = el('div', 'ok-group', layer);
  // the Home tab (title.ts) inside the tab shell's frame (shell.ts: top bar, side buttons, tab bar)
  const homePane = el('div', 'ok-group', titleGroup);
  const shellGroup = el('div', 'ok-group', layer);
  const cardGroup = el('div', 'ok-group', layer);
  const resultGroup = el('div', 'ok-group', layer);
  const menuGroup = el('div', 'ok-group', layer);
  const chestGroup = el('div', 'ok-group', layer);
  const toastGroup = el('div', 'ok-group', layer);
  const cornerGroup = el('div', 'ok-group', layer);

  /** a rewarded ad through the platform adapter; the neutral core.noAd notice when there is none */
  async function rewarded(placement: string): Promise<boolean> {
    const r = await game.rewarded(placement);
    if (r === 'unavailable') notice(t('core.noAd'));
    if (r !== 'granted') return false;
    game.platform.track('reward_claimed', { placement });
    return true;
  }
  // the safe areas (notch, home bar), read through CSS; (web builds) ?safe=top,bottom fakes them in a browser
  const safeProbe = el('div', '', document.body);
  safeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
  const fakeSafe = DEV_SAFE;
  /** the logical frame's rows really on screen, inside the safe areas (title layout) */
  function view(): { top: number; bottom: number } {
    const cs = getComputedStyle(safeProbe);
    const st = Math.max(parseFloat(cs.paddingTop) || 0, fakeSafe[0] || 0);
    const sb = Math.max(parseFloat(cs.paddingBottom) || 0, fakeSafe[1] || 0);
    const r = stage.root.getBoundingClientRect();
    const top = Math.max(0, st - r.top);
    const bottom = r.height - Math.max(0, sb - (window.innerHeight - r.bottom));
    return { top: (top - painter.oy) / painter.k, bottom: (bottom - painter.oy) / painter.k };
  }
  const ui: Ui = { stage, game, layer, t, audio, unlock, rewarded, view };
  const timers = new Timers();

  // ---- HUD texts (GameScene.buildHud, L.top = 0)
  const top = HUD.top;
  // the wave board: the chapter and stage over the stage track and the danger rating (track.ts)
  const track = createStageTrack(hudGroup, 250, top + 48, t('hud.danger'));
  const objText = new Label(hudGroup, 250, top + 146, '', { size: 27, color: PALETTE.cream, stroke: 10 });
  const bowText = new Label(hudGroup, HUD.coinTextRight, top + 44, '', { size: 24, color: PALETTE.cream, stroke: 7, originX: 1 });
  const bonusText = new Label(hudGroup, CX, top + 200, '', { size: 40, color: PALETTE.gold, stroke: 10 });
  // Blitz (sim/modes.ts): the clock in the wave line's place (red and beating in its last ten
  // seconds; never a shake) and the score under it
  const clockText = new Label(hudGroup, CX, top + 74, '', { size: 62, color: PALETTE.cream, stroke: 14 });
  const clockHot = new Label(hudGroup, CX, top + 74, '', { size: 62, color: PALETTE.danger, stroke: 14 });
  const scoreText = new Label(hudGroup, CX, top + 130, '', { size: 32, color: PALETTE.gold, stroke: 8 });
  /** 1 → 0 after a hit took seconds off the Blitz clock (the clock jumps) */
  let clockPop = 0;
  /** the Blitz clock and score are showing */
  let clockUp = false;
  const coinText = new Label(hudGroup, HUD.coinTextRight, top, '0', { size: 44, color: PALETTE.coin, stroke: 10, originX: 1 });
  const focusText = new Label(hudGroup, HUD.focusX, HUD.focusY - 92, '', { size: 30, color: PALETTE.focus, stroke: 8 });
  // the focus gauge is tapped to unleash when full; a tap there never starts a drag
  const focusZone = el('div', '', hudGroup);
  focusZone.dataset.ui = '1';
  focusZone.style.cssText = `position:absolute;left:${HUD.focusX - 75}px;top:${HUD.focusY - 75}px;width:150px;height:150px;border-radius:50%;pointer-events:auto;cursor:pointer;touch-action:none`;
  focusZone.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    unlock();
  });
  focusZone.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    game.unleash();
  });
  // top-right corner: pause in play (the 2D game's pauseBtn); the title has its own sound button
  const pauseBtn = roundButton(cornerGroup, HUD.cornerX, top, 96, 'pause', unlock, () => {
    audio.play('tap');
    openPause();
  });
  // top left, under the weapon's name (the right column is the pause button's and the wind sock's):
  // the camera angle, Side → Angled → Low → Side. The stage glides there and remembers it; it is the
  // view only, aiming is the same on every angle. The new angle's name shows under the button for a moment.
  let camNote: Label | null = null;
  const dropCamNote = (): void => {
    camNote?.destroy();
    camNote = null;
  };
  const camBtn = roundButton(cornerGroup, 64, top + 132, 80, 'camera', unlock, () => {
    audio.play('tap');
    stage.setAngle(nextAngle(stage.angle));
    dropCamNote();
    const note = new Label(cornerGroup, 64, top + 200, t(`cam.${stage.angle}`), { size: 28, color: PALETTE.cream, stroke: 7 });
    camNote = note;
    if (note.width > 112) note.setScale(112 / note.width);
    if (!calmMotion()) note.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
    const out = note.el.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 1100, duration: 260, fill: 'forwards' });
    out.onfinish = () => {
      if (camNote === note) dropCamNote();
    };
  });
  camBtn.el.title = t('cam.title');
  camBtn.el.dataset.testid = 'camera';

  // ---- transient texts: headlines go through the announcer's one lane (voice.ts), floats rise at a point
  voice.mount(floatGroup);
  const floats = new Set<Label>();

  function clearTransients(): void {
    voice.clear();
    for (const f of floats) f.destroy();
    floats.clear();
  }

  const overlayUp = (): boolean => cards.open || route.open || result.shown || duelUi.resultShown || dareUi.resultShown || menus.pauseOpen;

  function showBanner(text: string, sub: string | null, red = false): void {
    // never over an overlay: no banner while the cards are up or the run is over
    const phase = game.w.phase;
    if (overlayUp() || phase === 'cards' || phase === 'route' || phase === 'over') return;
    voice.banner({ text, sub, red });
  }

  /** Rising text at a point (the tap hint). */
  function float(x: number, y: number, text: string, o: { size: number; color: number; rise?: number; duration?: number }): void {
    const l = new Label(floatGroup, x, y, text, { size: o.size, color: o.color, wrap: 660, stroke: Math.round(o.size / 5) });
    floats.add(l);
    const dur = o.duration ?? 800;
    l.el.animate([{ transform: 'scale(0.6)' }, { transform: 'scale(1)' }], { duration: 160, easing: EASE.backOut });
    const out = l.el.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translateY(${-(o.rise ?? 80) * 0.7}px)`, opacity: 1, offset: 0.7 },
        { transform: `translateY(${-(o.rise ?? 80)}px)`, opacity: 0 },
      ],
      { delay: 160, duration: dur, fill: 'forwards' },
    );
    out.onfinish = () => {
      l.destroy();
      floats.delete(l);
    };
  }

  // ---- achievements and other good news: a toast at the top, one at a time (GameScene.queueToast)
  const toasts: { title: string; sub: string; color: number }[] = [];
  let toastBusy = false;
  let toastEl: { root: HTMLElement; labels: Label[] } | null = null;

  function queueToast(head: string, sub: string, color: number): void {
    toasts.push({ title: head, sub, color });
    if (!toastBusy) nextToast();
  }

  function dropToast(): void {
    if (!toastEl) return;
    for (const l of toastEl.labels) l.destroy();
    toastEl.root.remove();
    toastEl = null;
  }

  function nextToast(): void {
    dropToast();
    const n = toasts.shift();
    if (!n || game.w.phase === 'over') {
      toastBusy = false;
      return;
    }
    toastBusy = true;
    const c = el('div', 'ok-anchor', toastGroup);
    c.style.left = `${CX}px`;
    // on the menu the toast sits under the top bar: rank, POWER and coins stay readable while they
    // count; in play it covers the wave line for a moment, never the health bar, coins or pause
    const menu = game.w.phase === 'title';
    const top = menu ? 172 : HUD.top + 96;
    const away = `translateY(${-(top + 80)}px)`;
    c.style.top = `${top}px`;
    const bg = el('div', '', c);
    bg.style.cssText = `position:absolute;left:-290px;top:-48px;width:580px;height:96px;border-radius:14px;background:${OAK_BG};box-shadow:${boardShadow(7)}`;
    for (const x of [-210, 204]) el('div', 'ok-rope', c).style.cssText = `left:${x}px;top:${-top - 420}px;height:${top + 374}px`;
    const seal = el('div', '', bg);
    seal.style.cssText = `position:absolute;left:18px;top:16px;width:62px;height:62px;border-radius:50%;display:grid;place-items:center;background:${GOLD_BG};color:${ON_GOLD};box-shadow:inset 0 2px 0 rgba(255,252,226,.85),inset 0 -3px 0 rgba(140,72,4,.42),0 3px 0 #8a4f0c`;
    seal.innerHTML = svgIcon('star', 38);
    const labels = [new Label(c, 36, -18, n.title, { size: 31, color: n.color, stroke: 5 }), new Label(c, 36, 20, n.sub, { size: 27, color: PALETTE.cream, stroke: 4 })];
    for (const l of labels) if (l.width > 460) l.setScale(460 / l.width);
    toastEl = { root: c, labels };
    audio.playPreset(SFX.fanfare, { volume: 0.6 });
    c.animate([{ transform: away }, { transform: 'translateY(8px) rotate(.6deg)', offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
    const out = c.animate([{ transform: 'none' }, { transform: away }], { delay: 1900, duration: 260, easing: EASE.cubicIn, fill: 'forwards' });
    out.onfinish = () => {
      if (toastEl?.root === c) nextToast();
    };
  }

  /** A neutral one-line notice near the bottom (core toast, position 'bottom'), e.g. "no ad right now". */
  let noticeEl: { root: HTMLElement; label: Label } | null = null;
  function notice(text: string): void {
    if (noticeEl) {
      noticeEl.label.destroy();
      noticeEl.root.remove();
    }
    const c = el('div', 'ok-anchor', toastGroup);
    c.style.left = `${CX}px`;
    c.style.top = '1236px';
    c.dataset.testid = 'notice';
    const bg = el('div', '', c);
    bg.style.cssText = `position:absolute;left:-320px;top:-36px;width:640px;height:72px;border-radius:12px;background:${WALNUT_BG};box-shadow:${boardShadow(5)}`;
    const label = new Label(c, 0, 0, text, { size: 28, color: PALETTE.cream, wrap: 600 });
    if (label.width > 600) label.setScale(600 / label.width);
    const mine = { root: c, label };
    noticeEl = mine;
    c.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: EASE.backOut });
    const out = c.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 2200, duration: 300, fill: 'forwards' });
    out.onfinish = () => {
      if (noticeEl !== mine) return;
      label.destroy();
      c.remove();
      noticeEl = null;
    };
  }

  function clearToasts(): void {
    toasts.length = 0;
    toastBusy = false;
    dropToast();
  }

  // ---- what the run writes to the save
  const tracker = createTracker(game, (id, coins) => queueToast(t('feat.title'), t('feat.won', { f: t(`feat.${id}.name`), n: num(coins) }), PALETTE.gold));

  // ---- screens
  /** the next shell comes back without its entrance (our own chapter switch rebuilds the menu) */
  let shellQuiet = false;
  /** the tab the next shell comes back on (Home, or where a new world left off) */
  let shellTab: TabId = 'home';
  /** our own rebuild keeps the good news already queued (an achievement earned in a pane) */
  let keepToasts = false;
  /** a new world for the title, the shell back on `tab` without its entrance (the menu stays where it was) */
  const titleOn = (tab: TabId, keep = false): void => {
    shellTab = tab;
    shellQuiet = true;
    keepToasts = keep;
    game.startRun({ daily: game.daily });
  };
  const title = createTitle(ui, homePane, {
    // chapter select: step through the chapters reached (and endless once unlocked), wrapping round
    chapter: (dir) => {
      const last = game.save.data.chapter;
      const c = game.chapter + dir;
      shellQuiet = true;
      game.startRun({ chapter: c > last ? 0 : c < 0 ? last : c });
    },
    // a mode's ready screen: back to the menu on the Events tab, with a run of chapters behind it
    leaveMode: () => titleOn('events'),
    // the duel's lobby, on the rival to beat next
    duel: () => game.startRun({ duel: { kind: 'rival', rival: nextRival(game.save.data.arsenal.duel), lobby: true } }),
  });
  const shell = createShell(ui, shellGroup, {
    home: homePane,
    // the Weapons pane changed the save: the run's levels are fixed when its world is made
    rebuild: (tab) => titleOn(tab, true),
    // the Events tab's daily switch: a new world, the menu back on Home without the entrances
    daily: () => {
      shellQuiet = true;
      keepToasts = true;
      title.quiet();
      game.startRun({ daily: !game.daily });
    },
    // the Events tab's modes (Blitz, Boss Rush): a new world on the arena, ready for the first shot
    mode: (m) => game.startRun({ mode: m, quick: true }),
    // a challenge for a friend: a new seed, which the link then carries
    dare: () => game.startRun({ challenge: { seed: challengeSeed(Math.floor(Math.random() * 0xffffffff)), target: null }, quick: true }),
    toast: (head, sub) => queueToast(head, sub, PALETTE.gold),
    changed: () => syncBadges(),
    chest: (p) => chests.play(p),
    chestBusy: () => chests.shown,
  });
  // the chest opening (chest.ts): over the menu and the result card, under the toasts
  const chests = createChestScreen(ui, chestGroup, { toast: (head, sub) => queueToast(head, sub, PALETTE.gold) });
  /** the run chest the result card offers: still where `grantRunChest` put it, unopened */
  const runChestWaiting = (): ChestKind | null => {
    const a = game.save.data.arsenal;
    return a.runChest >= 0 ? (a.chests[a.runChest] ?? null) : null;
  };
  /** the migration's welcome gold chest, presented once when the menu first comes up */
  function welcome(): void {
    if (!game.save.data.arsenal.welcome || chests.shown || DEV_TEST_RUN || !shell.shown) return;
    chests.play({
      take: (d) => {
        d.arsenal.welcome = false;
        const i = d.arsenal.chests.indexOf('gold');
        return i >= 0 ? openQueuedChest(d, i) : null;
      },
      title: t('chest.welcome'),
      sub: t('chest.welcomeSub'),
      done: (before) => {
        shell.opened(before);
        owedReveals();
      },
    });
  }
  /** weapons a boss unlocked (and the celestial look) not revealed yet: shown full-screen when the menu comes up */
  function owedReveals(): void {
    if (game.save.data.arsenal.reveals.length === 0 || chests.shown || DEV_TEST_RUN || !shell.shown) return;
    chests.reveals(() => syncBadges());
  }

  /** the day the badges were last worked out for (a menu left open past midnight works them out again) */
  let badgeDay = '';
  let badgeCheck = 0;
  /** the tab bar's red badges, from the save */
  function syncBadges(): void {
    const d = game.save.data;
    badgeDay = todayKey();
    // today's offers still to buy that the coins cover (a new day's offers are read without being stored)
    const key = todayKey();
    const got = boughtToday(d, key);
    const offers = peekOffers(key, d).offers;
    shell.badge('shop', offers.filter((o, i) => !got.includes(i) && d.coins >= o.coins && d.arsenal.weapons[o.weapon].level < WEAPON_MAX).length);
    // new weapons not looked at yet (their count), else a weapon ready to level up (the archer card marks its own affordable upgrades)
    const fresh = d.arsenal.unseen.length;
    shell.badge('weapons', fresh > 0 ? fresh : WEAPON_IDS.some((id) => canUpgrade(d, id)) ? '!' : 0);
    shell.badge('ranks', rankOf(progressScore(d).total) > d.rank ? '!' : 0);
    shell.badge('events', weekView(d, localDay()).open || (!game.daily && d.dailyDone !== todayKey()) ? '!' : 0);
  }
  const cards = createCards(ui, cardGroup, clearTransients, (syn) => voice.praise(t('cards.synergy', { s: t(`syn.${syn}`) }), PALETTE.focus, 56));
  const route = createRoute(ui, cardGroup, { pick: (i) => game.pickRoute(i), opened: clearTransients });
  const result = createResult(ui, resultGroup, {
    replay: () => game.startRun({ daily: game.daily, mode: game.mode, quick: true }),
    // ResultScene.revive → GameScene with revive: the same world, from the same wave, half health;
    // coins and best were banked as the run went, the revived run banks only what it adds
    revive: () => {
      const w = game.w;
      if (!game.revive()) return;
      menus.closeAll();
      result.hide();
      resultPending = false;
      tracker.revive();
      showBanner(waveLabel(w), null);
    },
    // ResultScene.double: the run's coins once more (never in a test run, which leaves the save alone)
    double: (amount) => {
      if (amount <= 0 || DEV_TEST_RUN || !game.w.bank) return 0;
      game.save.update((d) => {
        d.coins += amount;
      });
      doubledCoins += amount;
      return amount;
    },
    upgrades: () => titleOn('weapons'),
    shop: () => titleOn('shop'),
    runChest: runChestWaiting,
    openRunChest: () => {
      if (!runChestWaiting()) return false;
      return chests.play({ take: (d) => (d.arsenal.runChest >= 0 ? openQueuedChest(d, d.arsenal.runChest) : null) });
    },
    home: () => game.toTitle(),
    ranks: () => {
      if (!menus.ceremonyOpen) titleOn('ranks');
    },
  });
  const duelUi = createDuelUi(ui, { hud: hudGroup, menu: cardGroup, result: resultGroup }, {
    open: (o) => game.startRun({ duel: o }),
    home: () => titleOn('home'),
    point: hudPoint,
    float,
  });
  const dareUi = createChallengeUi(ui, { hud: hudGroup, card: menuGroup, result: resultGroup }, {
    start: (run) => game.startRun({ challenge: run, quick: true }),
    replay: () => game.restart(),
    home: () => game.toTitle(),
    notice,
  });
  // a friend's link (at launch, or while the app was in the background): its card waits for the title
  watchChallenges('okcu', (c) => dareUi.offer(c));
  const menus = createMenus(ui, menuGroup, {
    resume: () => {
      menus.closePause();
      game.setPaused(false);
    },
    quit: () => {
      tracker.bank(game.w);
      game.toTitle();
    },
    restart: () => {
      tracker.bank(game.w);
      game.restart();
    },
  });

  function openPause(): void {
    if (menus.pauseOpen) return;
    const phase = game.w.phase;
    // (an arena match has its own way out: ui/arena)
    if (phase === 'title' || phase === 'over' || game.w.duel?.stage === 'lobby' || game.w.duel?.arena) return;
    clearTransients();
    tracker.bank(game.w);
    cancelDrag();
    game.setPaused(true);
    menus.openPause();
  }
  // the app may be killed while hidden: bank first (main.ts pauses the run)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) tracker.bank(game.w);
  });

  // ---- per-run state (the world object is replaced on restart)
  let world: World | null = null;
  let coinShown = 0;
  let coinsInFlight = 0;
  /** the clear's and the bonus goal's coins are in the purse already but fly a moment later */
  let coinsOwed = 0;
  let hudAlpha = 0;
  /** what is special about the card offer on screen */
  let offerKind: OfferKind | null = null;
  let resultPending = false;
  /** coins of this run already doubled by an ad (a revived run doubles only what it added since) */
  let doubledCoins = 0;
  let lastTeach = -9;
  let lastCreak = 0;
  const seen = new Set<string>();
  /** "the field grows" toasts this run (at most two) */
  let growTips = 0;
  const brains = new Map<number, string>();

  function resetRun(w: World): void {
    world = w;
    timers.clear();
    clearTransients();
    if (!keepToasts) clearToasts();
    keepToasts = false;
    tracker.reset(w);
    menus.closeAll();
    cancelDrag();
    painter.clearCoins();
    cards.close();
    route.close();
    result.hide();
    duelUi.reset(w);
    dareUi.reset();
    title.clear();
    // a new world: the shell comes back on Home (quietly after our own chapter switch)
    shell.hide(true);
    seen.clear();
    growTips = 0;
    brains.clear();
    for (const e of w.enemies) seen.add(e.type);
    coinShown = w.run.coins;
    coinsInFlight = 0;
    coinsOwed = 0;
    offerKind = null;
    resultPending = false;
    doubledCoins = 0;
    goalLine = null;
    painter.snapHp(w);
    hudAlpha = w.phase === 'title' ? 0 : 1;
    if (w.phase === 'title') title.show(w);
    else if (!w.duel) showBanner(waveLabel(w), null); // a run that begins mid-way (?wave=N) announces where it is
  }

  /** delayed work that must not outlive the run it was scheduled in */
  function later(seconds: number, fn: (w: World) => void): void {
    const w = game.w;
    timers.after(seconds, () => {
      if (game.w === w) fn(w);
    });
  }

  const chapterName = (c: number): string => t(`chapter.${Math.min(CHAPTERS, c)}`);
  const objectiveText = (kind: string, limit: number): string => t(`obj.${kind}`, { n: limit });

  function waveLabel(w: World): string {
    // a mode has no chapter: Boss Rush counts its bosses, Blitz shows its clock instead
    if (w.rush) return t('mode.hud.boss', { n: w.rush.boss + 1, m: RUSH_BOSSES });
    if (w.blitz) return '';
    const p = stageOf(w.wave);
    if (p.endless) return t('hud.endlessWave', { n: w.wave - CHAPTERS * STAGES });
    return t('hud.where', { n: p.chapter + 1, s: p.stage });
  }

  /** a world point (logical px) in the HUD's logical px, wherever the stage's camera puts it */
  function hudPoint(x: number, y: number): { x: number; y: number } {
    const s = stage.toScreen(x, y);
    return { x: (s.x - painter.ox) / painter.k, y: (s.y - painter.oy) / painter.k };
  }

  function flyCoins(x: number, y: number, amount: number): void {
    if (amount <= 0 || game.challenge) return;
    const n = Math.min(12, Math.max(3, Math.round(amount / 2)));
    let left = amount;
    let i = 0;
    coinsInFlight += n;
    painter.flyCoins(x, y, n, () => {
      i += 1;
      coinsInFlight -= 1;
      const add = i === n ? left : Math.floor(amount / n);
      left -= add;
      coinShown += add;
      painter.coinPop();
      audio.playPreset(SFX.tick, { pitch: Math.min(12, i), jitter: 0 });
    });
  }

  /** A one-time tip the first time something new shows up in this run. */
  function teach(key: string, text: string): void {
    if (seen.has(`tip-${key}`)) return;
    seen.add(`tip-${key}`);
    voice.note(text);
  }

  const MOD_TIPS = { fog: 'hud.fogTip', lowCeiling: 'hud.ceilingTip', movingBase: 'hud.baseTip' } as const;

  const hasIntro = (type: string): boolean =>
    type === 'shield' || type === 'jumper' || type === 'bomber' || type === 'healer' || type === 'cover' || type === 'catcher' || type === 'ward' || type === 'elite' || type === 'volley' || type === 'mage' || type === 'armored' || type === 'splitter' || type === 'turtle';

  function onWaveStart(w: World, e: Extract<GameEvent, { t: 'waveStart' }>): void {
    const wave = e.wave;
    const types = new Set(w.enemies.map((x) => x.type));
    let intro: string | null = null;
    for (const type of types) {
      if (type === 'imp' || type === 'boss') continue;
      if (!seen.has(type) || (wave > 1 && type !== 'archer' && !seen.has(`intro-${type}`) && hasIntro(type))) {
        if (hasIntro(type)) intro = t(`hud.new.${type}`);
        seen.add(`intro-${type}`);
      }
      seen.add(type);
    }
    // field tips, once a run each: wind, ropes, barrels, rocks
    const tip = (key: string, on: boolean, text: string): void => {
      if (intro || !on || seen.has(`tip-${key}`)) return;
      intro = t(text);
      seen.add(`tip-${key}`);
    };
    tip('wind', w.wind !== 0, 'hud.windTip');
    tip('rope', w.movers.some((m) => m.kind === 'swing'), 'hud.ropeTip');
    tip('barrel', w.props.some((p) => p.active && p.kind === 'barrel'), 'hud.barrelTip');
    tip('rock', w.props.some((p) => p.active && p.kind === 'rock'), 'hud.rockTip');
    tip('bob', w.movers.some((m) => m.kind === 'bob'), 'hud.bobTip');
    tip('gust', w.gustEvery > 0, 'hud.gustTip');
    // a stage modifier is explained on its first stage, always: in the banner if it is free,
    // otherwise as a toast once the banner's intro has been read
    const mod = w.stageMod;
    if (mod && !seen.has(`modtip-${mod}`)) {
      seen.add(`modtip-${mod}`);
      const text = t(MOD_TIPS[mod]);
      if (!intro) intro = text;
      else later(3.4, () => teach(`mod-${mod}`, text));
    }
    const obj = e.objective && !game.challenge ? objectiveText(e.objective, e.limit) : null;
    // a grown field (hard widens it every chapter from the second): said at the first two
    // widenings of a run, after the banner
    // (not in a mode: its arena is the size it is)
    if (w.span > 1 && !w.mode && !seen.has(`tip-grow-${w.span}`) && growTips < 2) {
      growTips += 1;
      const key = `grow-${w.span}`;
      later(1.7, () => teach(key, t('hud.fieldGrows')));
    }
    if (e.boss && w.rush && w.rush.boss === 0) {
      // Boss Rush begins: the mode's name first (its rule stood on the ready screen), then the
      // first boss's own line
      showBanner(t('mode.go.bossrush'), null);
      const boss = e.boss;
      later(1.75, (now) => {
        if (now.phase === 'play' && now.rush?.boss === 0) showBanner(t(`boss.${boss}`), t(`boss.tip.${boss}`), true);
      });
    } else if (e.boss) {
      showBanner(t(`boss.${e.boss}`), t(`boss.tip.${e.boss}`), true);
    } else if (e.stage === 1 && wave > 1 && !stageOf(wave).endless) {
      // a new chapter: its name over the cross-fade into the new world
      audio.play('win', { volume: 0.5 });
      showBanner(chapterName(e.chapter), t('hud.chapterNo', { n: e.chapter + 1 }));
    } else {
      audio.playPreset(SFX.drum);
      // an elite says what it brings this chapter (chapters.ts eliteAffixes): swift, tough, mending
      const affix = e.elite && e.affixes?.length ? e.affixes.map((a) => t(`hud.affix.${a}`)).join(', ') : null;
      if (wave > 1 || w.startChapter > 0) showBanner(e.elite ? (affix ? `${t('hud.elite')} ${affix}` : t('hud.elite')) : waveLabel(w), intro ?? (e.stop === 'chest' ? t('route.chest.name') : obj), !!e.elite);
    }
    // landing thumps for archers dropping in (not for ones already standing: a run's first wave
    // and a rush's first boss stood at the title)
    if (w.enemies.some((x) => x.brain === 'spawn')) later(0.56, (now) => {
      if (now.enemies.length) audio.playPreset(SFX.slam, { volume: 0.6 });
    });
  }

  /**
   * GameScene.handleEvents: every sound, and the HUD's share of the feedback (coins, banners, tips, the
   * objective line). World effects, damage numbers and words, combat call-outs, the flash and the
   * vignettes are the fx module's.
   */
  /** the stage's bonus goal, answered with the "wave cleared" banner */
  let goalLine: { text: string; coins: number } | null = null;
  let eruptAt = -9;
  function handleEvents(w: World, events: readonly GameEvent[]): void {
    for (const e of events) {
      if (w.duel) duelUi.event(w, e);
      switch (e.t) {
        case 'shot':
          audio.playPreset(SFX.snap, { pitch: e.power * 3 });
          audio.playPreset(SFX.whistle, { volume: 0.6 + e.power * 0.4, pitch: e.power * 2 });
          break;
        case 'hit':
          if (e.extra && !e.ko) {
            // a barrage's extra arrow: a soft thunk only
            audio.playPreset(SFX.thunk, { volume: 0.45, pitch: e.part === 'head' ? 3 : 0 });
            break;
          }
          audio.playPreset(SFX.thunk, { pitch: e.part === 'head' ? 3 : 0 });
          if (e.crit) audio.playPreset(SFX.crit);
          if (e.slowmo) audio.playPreset(SFX.ping);
          break;
        case 'bodyThunk':
          audio.playPreset(SFX.thunk, { volume: 0.6, pitch: -2 });
          break;
        case 'playerHit':
          audio.playPreset(SFX.ouch);
          audio.playPreset(SFX.thunk, { volume: 0.7, pitch: -3 });
          // (Blitz: no health is lost, the clock pays: the bar stays still)
          if (!w.blitz) painter.hpPop(1);
          break;
        case 'blocked':
          audio.playPreset(SFX.bubble);
          break;
        case 'ko': {
          audio.playPreset(SFX.boing, { pitch: e.enemy === 'boss' ? -5 : 0 });
          const s = hudPoint(e.x, e.y);
          flyCoins(s.x, s.y, e.coins);
          break;
        }
        case 'loot': {
          const s = hudPoint(e.x, e.y);
          audio.playPreset(SFX.loot);
          if (e.kind === 'boss') {
            audio.play('win');
            // a boss beaten: the App Store rating prompt, when it is time (core review.ts)
            reviewMoment();
          }
          flyCoins(s.x, s.y, e.coins);
          break;
        }
        case 'poof':
          audio.playPreset(SFX.poof);
          brains.delete(e.id);
          break;
        case 'thunk':
          audio.playPreset(SFX.thock, { volume: e.owner === 'player' ? 1 : 0.5 });
          break;
        case 'bounce':
          audio.playPreset(SFX.thock, { pitch: 7 });
          break;
        case 'shieldHit':
          audio.playPreset(SFX.clang, { pitch: e.broke ? -4 : 0 });
          break;
        case 'plate':
          audio.playPreset(SFX.clang, { pitch: 4 });
          break;
        case 'bomb':
          audio.playPreset(SFX.boom, { volume: e.popped ? 0.7 : 1 });
          break;
        case 'barrel':
          audio.playPreset(SFX.boom);
          break;
        case 'blast':
          if (e.rocket) {
            // a firework: a bang and a crackle
            audio.playPreset(SFX.boom, { volume: 0.8, pitch: 2 });
            audio.playPreset(SFX.fuse, { volume: 0.7 });
          } else audio.playPreset(SFX.boom, { volume: 0.6, pitch: 4 });
          break;
        case 'boomCatch':
          audio.playPreset(SFX.thock, { volume: 0.6, pitch: 5 });
          audio.playPreset(SFX.plink, { volume: 0.5, pitch: 3 });
          break;
        case 'orbPop':
          audio.playPreset(SFX.plink);
          break;
        case 'apple':
          audio.playPreset(SFX.crunch);
          break;
        case 'heal':
          painter.hpPop(0.7);
          break;
        case 'healBeam':
          audio.playPreset(SFX.heal);
          break;
        case 'zap':
          audio.playPreset(SFX.zap);
          break;
        case 'caught':
          audio.playPreset(SFX.caught);
          teach('catcher-caught', t('hud.new.catcher'));
          break;
        case 'ward':
          audio.playPreset(SFX.ward, { pitch: e.up ? 5 : 0 });
          break;
        case 'bossPhase':
          audio.playPreset(SFX.roar);
          showBanner(t(e.rage ? 'hud.rage' : 'hud.phase2'), null);
          break;
        case 'summon':
          audio.playPreset(SFX.summon);
          break;
        case 'reinforce':
          audio.playPreset(SFX.thock, { volume: 0.8 });
          break;
        case 'blink':
          audio.playPreset(SFX.summon, { pitch: 9, volume: 0.7 });
          break;
        case 'chill':
          audio.playPreset(SFX.plink, { pitch: 8, volume: 0.6 });
          break;
        case 'rope':
          audio.playPreset(SFX.snapRope);
          break;
        case 'rockHit':
          audio.playPreset(SFX.crumble);
          break;
        case 'rockBreak':
          audio.playPreset(SFX.crumble, { volume: 0.8 });
          break;
        case 'multi':
          audio.playPreset(SFX.stinger, { pitch: e.n * 2 });
          break;
        case 'streak':
          audio.playPreset(SFX.stinger, { pitch: Math.min(12, e.n / 2) });
          break;
        case 'chain': {
          // an escalating payoff: higher pitch and a golden coin pop (the text is the fx module's)
          audio.playPreset(SFX.ping, { pitch: Math.min(12, e.n * 2) });
          const s = hudPoint(e.x, e.y);
          flyCoins(s.x, s.y, e.coins);
          break;
        }
        case 'focusReady':
          audio.playPreset(SFX.ready);
          break;
        case 'focus':
          if (e.on) audio.playPreset(SFX.focus);
          break;
        case 'enemyDraw':
          audio.playPreset(SFX.enemyDraw, { volume: 0.8 });
          break;
        case 'enemyShot':
          audio.playPreset(SFX.enemySnap);
          if (e.kind === 'bomb') audio.playPreset(SFX.fuse);
          if (e.kind === 'orb') audio.playPreset(SFX.summon, { pitch: 6, volume: 0.6 });
          break;
        case 'waveStart':
          onWaveStart(w, e);
          break;
        case 'eruption':
          // one roar per volley (each rock is its own event)
          if (painter.t - eruptAt > 0.4) {
            eruptAt = painter.t;
            audio.playPreset(SFX.roar, { volume: 0.35 });
            audio.playPreset(SFX.fuse, { volume: 0.5 });
          }
          break;
        case 'gust':
          audio.playPreset(SFX.charge, { volume: 0.45, pitch: e.wind > 0 ? 2 : -2 });
          break;
        case 'waveClear':
          // bank at every wave clear: nothing earned is lost if the app dies at the card pick
          tracker.bank(w, e.wave + 1);
          coinsOwed = e.coins;
          // let the knockout land first
          later(0.9, (now) => {
            if (overlayUp() || now.phase !== 'clear') return;
            audio.play('win', { volume: 0.7 });
            // the stage's bonus goal answers on the line under the banner, its coins follow the wave's
            const goal = goalLine;
            goalLine = null;
            showBanner(t('hud.clear'), goal ? goal.text : null);
            coinsOwed -= e.coins;
            flyCoins(CX, 520, e.coins);
            if (goal && goal.coins > 0) later(0.35, () => {
              audio.playPreset(SFX.loot);
              coinsOwed -= goal.coins;
              flyCoins(CX, 380, goal.coins);
            });
          });
          break;
        case 'objective':
          if (game.challenge) break;
          goalLine = { text: e.ok ? t('obj.done', { n: e.coins }) : t('obj.fail'), coins: e.ok ? e.coins : 0 };
          coinsOwed += goalLine.coins;
          break;
        case 'bonusStart':
          clearTransients();
          audio.play('win', { volume: 0.6 });
          showBanner(t(`bonus.${e.kind}`), t(`bonus.tip.${e.kind}`));
          break;
        case 'bonusHit': {
          const s = hudPoint(e.x, e.y);
          audio.playPreset(e.bull ? SFX.ping : SFX.tick, { pitch: e.bull ? 4 : 6 });
          flyCoins(s.x, s.y, e.coins);
          break;
        }
        case 'bonusEnd':
          if (e.grade !== 'none') audio.playPreset(SFX.fanfare);
          showBanner(t(`bonus.${e.grade}`), game.challenge ? null : t('bonus.hits', { n: e.hits, c: e.coins }));
          if (e.grade !== 'none') flyCoins(CX, 560, Math.max(3, Math.round(e.coins / 3)));
          break;
        case 'cards':
          offerKind = e.extra ? 'extra' : e.treasure ? 'treasure' : e.lean ? 'lean' : null;
          break;
        case 'modeStart':
          // Blitz's intro: its name, briefly (its rule stood on the ready screen and every second
          // counts; a rush is announced with its first boss, onWaveStart)
          if (e.mode === 'blitz') {
            audio.play('win', { volume: 0.5 });
            showBanner(t('mode.go.blitz'), null);
          }
          break;
        case 'blitzHit':
          // Blitz: the hit's seconds leave the clock (it jumps, a tag says how many; no shake)
          clockPop = 1;
          if (e.cost > 0) tag(hudGroup, CX + 128, top + 74, t('mode.hud.hit', { n: Math.round(e.cost) }), { color: PALETTE.danger, ink: 0xffffff, size: 28, rise: 26, hold: 700 });
          break;
        case 'land':
          // Blitz: an archer dropped in
          audio.playPreset(SFX.slam, { volume: 0.3 });
          break;
        case 'modeEnd':
          // the clock ran out, or the last boss fell: the call, then the result card (a pull in
          // progress is let go: nothing can be loosed any more)
          cancelDrag();
          clearTransients();
          audio.play('win', { volume: 0.7 });
          voice.banner({ text: t(`mode.end.${e.mode}`) });
          break;
        case 'dying':
          audio.play('lose');
          break;
        default:
          break;
      }
    }
  }

  // ---- input: drag anywhere on the stage; buttons win
  let dragId = -1;
  let pull: PullState | null = null;
  let lx0 = 0;
  let ly0 = 0;
  let lx = 0;
  let ly = 0;
  const root = stage.root;

  /** where the pull is, in the sim's px. A duel's camera moves: there the pull is measured on the screen itself. */
  const pullAt = (e: PointerEvent): { x: number; y: number } => {
    if (!game.w.duel) return stage.toLogical(e.clientX, e.clientY);
    const c = local(e);
    return { x: (c.x - painter.ox) / painter.k, y: (c.y - painter.oy) / painter.k };
  };

  const local = (e: PointerEvent): { x: number; y: number } => {
    const r = root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function cancelDrag(): void {
    if (dragId === -1) return;
    dragId = -1;
    pull = null;
    game.dragCancel();
  }

  root.addEventListener('pointerdown', (e) => {
    unlock();
    if (dragId !== -1) return;
    if (e.target instanceof Element && e.target.closest('[data-ui]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (game.paused || menus.pauseOpen) return;
    const phase = game.w.phase;
    if (phase === 'cards' || phase === 'route' || phase === 'dying' || phase === 'over') return;
    // (the arena's field pulls the string itself: ui/arena/field.ts)
    if (game.w.duel?.arena) return;
    if (game.w.duel) {
      // a tap goes past the versus intro and a round's banner; a pull can begin on the latter at once
      const stage = game.w.duel.stage;
      if (stage === 'lobby') return;
      game.skipDuel();
      if (stage === 'intro' || !duelCanAim(game.w)) return;
    }
    dragId = e.pointerId;
    const c = local(e);
    pull = { x0: c.x, y0: c.y, x: c.x, y: c.y };
    const p = pullAt(e);
    lx0 = lx = p.x;
    ly0 = ly = p.y;
    lastCreak = 0;
    game.dragStart(p.x, p.y);
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointers cannot be captured */
    }
  });
  root.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dragId || !pull) return;
    const c = local(e);
    pull.x = c.x;
    pull.y = c.y;
    const p = pullAt(e);
    lx = p.x;
    ly = p.y;
    game.dragMove(p.x, p.y);
  });
  root.addEventListener('pointerup', (e) => {
    if (e.pointerId !== dragId) return;
    const p = pullAt(e);
    lx = p.x;
    ly = p.y;
    game.dragMove(p.x, p.y);
    const tap = Math.hypot(lx0 - lx, ly0 - ly) < DRAG_DEAD;
    const at = pull;
    dragId = -1;
    pull = null;
    game.dragEnd();
    if (!tap) return;
    // a tap or a tiny drag: no dud arrow, but show what to do instead
    audio.playPreset(SFX.cancel);
    const phase = game.w.phase;
    if ((phase === 'title' || phase === 'play') && at && painter.t - lastTeach >= 0.9) {
      lastTeach = painter.t;
      title.nudge();
      float((at.x - painter.ox) / painter.k, (at.y - painter.oy) / painter.k - 70, t('title.tapHint'), { size: 40, color: PALETTE.cream, rise: 60, duration: 900 });
    }
  });
  root.addEventListener('pointercancel', (e) => {
    if (e.pointerId === dragId) cancelDrag();
  });
  root.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === dragId) cancelDrag();
  });
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('blur', cancelDrag);
  // labels measured before the web font arrived are redrawn (and the title re-laid out) once it is in
  const onFont = (): void => {
    rerenderLabels();
    if (title.shown && world && world.phase === 'title') title.relayout();
    if (shell.shown) shell.relayout();
  };
  void document.fonts?.load(`800 40px "${FACE}"`, 'AĞİŞÇÖÜ ağışçöü').then(onFont, () => undefined);

  // ---- frame
  function syncHud(w: World, real: number): void {
    // a duel has its own plates (duel.ts): the run's coins, weapon, wave board and gauge stay away
    for (const l of [bowText, focusText, objText, bonusText]) l.setVisible(!w.duel);
    // (a challenge pays nothing: its own counter hangs in the purse's place, challenge.ts)
    coinText.setVisible(!w.duel && !game.challenge);
    if (game.challenge) bowText.setVisible(false);
    if (w.duel) {
      track.sync(w, '', false);
      focusZone.style.display = 'none';
      const op = hudAlpha.toFixed(2);
      if (hudGroup.style.opacity !== op) hudGroup.style.opacity = op;
      return;
    }
    const showWave = w.phase !== 'title' && w.phase !== 'cards' && w.phase !== 'route' && w.phase !== 'bonus';
    const bannerUp = voice.busy;
    track.sync(w, showWave ? waveLabel(w) : '', showWave && w.phase !== 'over');
    objText.setText(w.objective && showWave && !game.challenge ? objectiveText(w.objective.kind, w.objective.limit) : '').setVisible(!bannerUp);
    // it stays clear of the camera button on its left
    objText.setScale(Math.min(1, 270 / Math.max(1, objText.width)));
    // Blitz: the clock (whole seconds) and the score; the clock stays up under a banner
    const bz = w.blitz;
    clockPop = Math.max(0, clockPop - real * 3.5);
    if (bz && w.phase !== 'title') {
      const s = Math.ceil(bz.left - 1e-6);
      const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const hot = bz.left <= 10;
      // the last ten seconds beat once a second: a swell at each second's start that dies away
      const beat = hot && w.phase === 'play' && !calmMotion() ? 0.2 * (bz.left - Math.floor(bz.left)) ** 3 : 0;
      const k = 1 + beat + (calmMotion() ? 0 : clockPop * 0.22);
      clockText.setText(hot ? '' : txt).setScale(k);
      clockHot.setText(hot ? txt : '').setScale(k);
      scoreText.setText(t('mode.hud.score', { n: num(bz.score) })).setVisible(!bannerUp);
      clockUp = true;
    } else if (clockUp) {
      clockUp = false;
      clockText.setText('');
      clockHot.setText('');
      scoreText.setText('');
    }
    const level = game.bowLevel;
    // the run's weapon and its level (hard, the 3D build); the classic setting still shows the forged bow
    if (w.difficulty === 'hard') bowText.setText(`${t(`weapon.${w.meta.weapon}`)}  ${t('weapons.lv', { n: w.meta.wlevel })}`);
    else bowText.setText(level > 0 ? t('bow.name', { name: t(`bow.${bowTier(level)}`), n: level }) : '');
    // a long weapon name shrinks rather than run onto the wave board
    bowText.setScale(Math.min(1, 204 / Math.max(1, bowText.width)));
    const b = w.bonus;
    bonusText.setText(!game.challenge && b && b.t >= 0 && b.grade === null ? t('bonus.hits', { n: b.hits, c: b.coins }) : '');
    // coins count up as the flying coins land; with none in the air the counter is simply the truth
    const purse = w.run.coins - (w.phase === 'clear' ? coinsOwed : 0);
    if (coinsInFlight <= 0 && coinShown !== purse) {
      const d = purse - coinShown;
      coinShown += Math.abs(d) <= 1 ? d : Math.sign(d) * Math.max(1, Math.round(Math.abs(d) * Math.min(1, real * 10)));
      if (d > 0) painter.coinPop();
    }
    coinText.setText(num(coinShown)).setScale(1 + painter.coinPopValue * 0.35);
    // the focus gauge's caption
    const live = w.phase !== 'title' && w.phase !== 'cards' && w.phase !== 'route' && w.player.alive;
    const ready = live && painter.focusReady;
    focusZone.style.display = live ? '' : 'none';
    focusText.setText(!live ? '' : ready ? t('hud.focusTap') : w.focusT > 0 ? t('hud.focus') : '').setScale(ready ? 1 + Math.sin(painter.t * 8) * 0.08 : 1);
    const op = hudAlpha.toFixed(2);
    if (hudGroup.style.opacity !== op) hudGroup.style.opacity = op;
  }

  return {
    update(frame: Frame) {
      const w = frame.w;
      const real = frame.real;
      // the arena's match is played on its side, on a layer of its own (ui/arena/field.ts)
      const across = w.duel?.arena != null && !w.duel.arena.lobby;
      stage.landscape(across);
      layer.style.display = across ? 'none' : '';
      if (painter.resize()) {
        layer.style.transform = `translate(${painter.ox}px, ${painter.oy}px) scale(${painter.k})`;
        setLabelRes(Math.min(3, window.devicePixelRatio || 1) * painter.k);
        // the menu follows the screen's real edges
        if (title.shown && w === world) title.relayout();
        if (shell.shown && w === world) shell.relayout();
      }
      if (w !== world) resetRun(w);
      voice.update(game.paused ? 0 : real);
      // a pause from elsewhere (the page was hidden) opens the menu; a resume closes it
      if (game.paused && !menus.pauseOpen) openPause();
      if (!game.paused && menus.pauseOpen) menus.closePause();
      if (!game.paused) timers.update(real);
      tracker.frame(w);
      handleEvents(w, frame.events);

      // the boss's entry beat: a roar as it lands
      for (const a of w.enemies) {
        const was = brains.get(a.id);
        if (a.type === 'boss' && was === 'spawn' && a.brain !== 'spawn' && a.brain !== 'jump') audio.playPreset(SFX.roar);
        brains.set(a.id, a.brain);
      }
      // string creak: a tick every 8 % of extra pull
      const shot = frame.aim?.shot;
      if (shot && dragId !== -1 && Math.abs(shot.power - lastCreak) > 0.08) {
        audio.playPreset(SFX.creak, { pitch: shot.power * 9, volume: 0.9 });
        lastCreak = shot.power;
      }

      // title → play: the first shot starts the run
      if (w.phase === 'title') {
        if (!title.shown && !result.shown) title.show(w);
      } else if (title.shown) {
        title.hide();
        // the run begins: the weapon in hand and its level announce themselves as the HUD fades in
        if (!calmMotion()) bowText.el.animate([{ transform: 'scale(2.1)', opacity: 0 }, { transform: 'scale(0.94)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { delay: 260, duration: 460, easing: 'ease-out', fill: 'backwards' });
      }
      // the tab shell frames the title's menu state; away in the ready state, in play and under the result
      const wantShell = w.phase === 'title' && title.shown && !title.ready && !result.shown;
      stage.menu(wantShell);
      if (wantShell && !shell.shown) {
        shell.show(shellTab, { quiet: shellQuiet });
        shellQuiet = false;
        shellTab = 'home';
        syncBadges();
        if (game.save.data.arsenal.welcome) later(0.7, () => welcome());
        else if (game.save.data.arsenal.reveals.length > 0) later(0.7, () => owedReveals());
      } else if (!wantShell && shell.shown) shell.hide();
      else if (shell.shown && (badgeCheck += real) > 1) {
        badgeCheck = 0;
        if (todayKey() !== badgeDay) syncBadges();
      }
      // the corner: pause in play, nothing on the title, over the result or a menu
      const phase = w.phase;
      const inDuel = w.duel !== null;
      pauseBtn.el.style.display = phase !== 'title' && phase !== 'over' && !menus.pauseOpen && (!inDuel || (w.duel!.stage !== 'lobby' && w.duel!.stage !== 'intro')) ? '' : 'none';
      // (a duel has a plate for each archer up there: its pause button hangs lower)
      const pauseTop = `${top - 48 + (inDuel ? 142 : 0)}px`;
      if (pauseBtn.el.style.top !== pauseTop) pauseBtn.el.style.top = pauseTop;
      // the camera button keeps the pause button company
      // (a duel has its own camera, ../view/duelcam.ts)
      const cam = inDuel ? 'none' : pauseBtn.el.style.display;
      if (camBtn.el.style.display !== cam) {
        camBtn.el.style.display = cam;
        dropCamNote();
      }
      // the HUD fades in with the first shot and out under the result card
      hudAlpha = w.phase === 'title' ? 0 : result.shown || duelUi.resultShown || dareUi.resultShown ? Math.max(0, hudAlpha - real / 0.2) : Math.min(1, hudAlpha + real / 0.3);

      painter.begin(real);
      if (showMarkers) painter.markers(w, w.time);
      painter.aim(w, frame.aim, pull);
      // the coin sits left of the counter, clear of it even while the number pops
      const coinX = HUD.coinTextRight - coinText.width * (1 + painter.coinPopValue * 0.35) - 30;
      if (w.duel?.arena) {
        // (its marks are the field's: ui/arena/field.ts)
      } else if (hudAlpha > 0 && w.duel) painter.duel(w, hudAlpha);
      else if (hudAlpha > 0) painter.hud(w, game.challenge ? 0 : coinX, hudAlpha);
      if (w.phase === 'title' && !pull && title.ready) painter.thumbHint();
      painter.coins(real, coinX);
      syncHud(w, real);
      duelUi.update(w, real);
      dareUi.update(w, shell.shown && wantShell && !chests.shown && !menus.ceremonyOpen);

      cards.sync(w, offerKind);
      route.sync(w.phase === 'route' && w.route ? { stage: stageOf(w.wave + 1).stage, stops: w.route.offer } : null);
      // dead → the result card, a beat after the fall
      if (w.duel?.arena) {
        if (w.phase === 'over' && !resultPending) {
          resultPending = true;
          clearTransients();
          duelUi.arena.finish(w);
        }
      } else if (w.duel) {
        if (w.phase === 'over' && !resultPending) {
          resultPending = true;
          let out: DuelOutcome | null = null;
          if (DEV_TEST_RUN) out = finishDuel(game.save.data, w, todayKey(), false);
          else {
            game.save.update((d) => {
              out = finishDuel(d, w, todayKey());
            });
          }
          clearTransients();
          cancelDrag();
          if (out) duelUi.finish(w, out);
        }
      } else if (game.challenge) {
        if (w.phase === 'over' && !resultPending) {
          resultPending = true;
          clearTransients();
          clearToasts();
          tracker.finish(w);
          later(0.35, (now) => dareUi.finish(now));
        }
      } else if (w.phase === 'over' && !result.shown && !resultPending) {
        resultPending = true;
        // (a mode that ended by its own rule keeps its closing call up until the card comes)
        const called = w.mode !== null && w.player.alive;
        if (!called) clearTransients();
        clearToasts();
        // GameScene.finish: bank everything (and the daily), then the result a beat later
        const run = tracker.finish(w);
        // (a mode that ended by its own rule first has its call: "TIME'S UP!", "ALL SIX DOWN!")
        later(called ? 1.15 : 0.35, () => {
          if (called) clearTransients();
          // the rewarded offers: revive once per run; double the coins not doubled yet (a real run
          // only, and never a mode run: it pays for its knockouts and nothing more)
          const ads = { revive: game.canRevive, double: DEV_TEST_RUN || !w.bank || w.mode ? 0 : Math.max(0, run.coins - doubledCoins) };
          result.show(run, ads);
          // ResultScene: a higher rank than the one last celebrated plays the ceremony
          const rank = rankOf(progressScore(game.save.data).total);
          if (rank > game.save.data.rank) {
            game.save.update((d) => {
              d.rank = rank;
            });
            later(0.5, () => {
              if (result.shown) menus.rankUp(rank);
            });
          }
        });
      }
      result.update(real);
    },
  };
}
