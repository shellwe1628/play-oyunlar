/**
 * The tabbed main menu's frame around the Home tab (title.ts), over the live 3D scene:
 *
 * - top bar:      the rank on a cloth pennant with the player's POWER (`powerOf`), the purse, sound
 * - side boards:  the free chest (a countdown; gilded, it claims a wooden chest when ready), the
 *                 daily (a wax seal while today's is not done; opens the Events tab), the online
 *                 ranking, and the pile of waiting chests with its count
 * - tab beam:     Shop, Weapons, Home (centre), Ranks, Events; the open tab is a gilded shield
 *
 * Home is title.ts's layer (`ShellHooks.home`); Shop, Weapons, Ranks and Events are panes (shop.ts,
 * weapons.ts, ranks.ts, events.ts) inside the pavilion: leaving Home its striped awning rolls down
 * behind the top bar, and the panes slide sideways on a switch.
 * A change made in the Weapons pane (an upgrade, a selection) needs a new world before the next run
 * (its levels are fixed when the world is made): leaving the tab asks for one (`ShellHooks.rebuild`).
 * The free chest button offers the wooden chest at once, or a silver one for a rewarded ad
 * (`ui.rewarded('free_chest')`; no ad, or a cancelled one, still gives the wooden chest); the chest
 * then opens right away (chest.ts, `ShellHooks.chest`). The chest pile opens the line, oldest first.
 * Tabs switch with a tap or a horizontal swipe on the beam (and on the panes); a drag on the open
 * sky of the Home tab still draws the bow.
 *
 * The top bar answers every change of the save (`bump`): POWER climbs in green under a "+n" tag
 * (a weaker weapon chosen: it settles in orange under "−n"); coins gained fly into the purse and the
 * count follows them; coins spent count down under a red "−n".
 *
 * Everything lives in the HUD's logical 720 × 1280 layer and follows the real screen edges and
 * safe areas (`Ui.view`). Reduced motion (`calmMotion`): no loops or flights, numbers are simply
 * set, tabs cut instead of slide.
 */
import { drawBadge } from '@okcu/scenes/gear';
import { PALETTE } from '@okcu/textures';
import { markWeaponsSeen, powerOf } from '@sim/arsenal';
import { chestRng, claimFreeChest, freeChestWait, openChest, openQueuedChest } from '@sim/chests';
import type { ChestKind } from '@sim/arsenal';
import { progressScore, RANKS, rankOf } from '@sim/progress';
import type { ChestPlay } from './chest';
import { calmMotion, EASE, el, fitText, iconCanvas, pressable, roundButton, TAB_BAR_H } from './dom';
import type { Mode } from '@sim/modes';
import { createEventsPane, type EventsPane } from './events';
import { num } from './fmt';
import { css, type Gfx } from './gfx';
import { centreIn, countTo, flyTo, hang, pop, rectIn, sparkle, tag } from './juice';
import { injectKit, ropes } from './kit';
import type { Ui } from './screens';
import { clock, createShopPane, drawChestIcon, setShopView, type ShopPane } from './shop';
import { openOnline } from './online';
import { svgIcon, type IconName } from './icons';
import { createRanksPane, type RanksPane } from './ranks';
import { boardShadow, CARVED, CLOTH_BG, CLOTH_SHADOW, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, goldShadow, HEM, OAK_BG, ON_GOLD, PLANK_BG, SLOT_BG, SLOT_SHADOW } from './theme';
import { createWeaponsPane, type WeaponsPane } from './weapons';

export type TabId = 'shop' | 'weapons' | 'home' | 'ranks' | 'events';
export const TAB_IDS: readonly TabId[] = ['shop', 'weapons', 'home', 'ranks', 'events'];

export interface ShellHooks {
  /** the Home tab's layer (title.ts draws into it); the shell slides it with the tabs */
  home: HTMLElement;
  /** the Weapons pane changed the save: a new world (its levels), then the shell back on `tab` */
  rebuild: (tab: TabId) => void;
  /** the daily run on / off (the Events tab's button); the shell comes back on Home */
  daily: () => void;
  /** start a mode (the Events tab's Blitz or Boss Rush): a new world, ready for its first shot */
  mode: (mode: Mode) => void;
  /** the Events tab's "Challenge": a run that sets a score for a friend */
  dare: () => void;
  /** a small piece of good news at the top (the HUD's toast) */
  toast: (head: string, sub: string) => void;
  /** the shell changed the save (a free chest claimed, a weapon levelled, a buy): the badges again */
  changed: () => void;
  /** open a chest (chest.ts): false when there was nothing to open */
  chest: (p: ChestPlay) => boolean;
  /** the chest screen is up (no free chest sheet, no ad, over it) */
  chestBusy: () => boolean;
}

export interface Shell {
  readonly shown: boolean;
  readonly tab: TabId;
  /** build (if needed) and go to `tab`; `quiet` skips the entrance (a chapter switch) */
  show(tab: TabId, opts?: { quiet?: boolean }): void;
  /** a red badge on a tab: a count, '!' or 0 (none) */
  badge(tab: TabId, n: number | '!'): void;
  /** away during play (and the ready state); `instant` drops it without the fade */
  hide(instant?: boolean): void;
  /** the same shell laid out again (resize, fonts), on the same tab, without the entrance */
  relayout(): void;
  /** a chest opened from outside the shell (the welcome gift): POWER counts up from `before`, the pile and badges follow */
  opened(before: number): void;
}

const INK = PALETTE.ink;
/** POWER went down (a weaker weapon chosen): the "tough" orange, never an alarm red */
const TOUGH_DOWN = 0xffa23a;
const W = 720;
const TAB_W = W / 5;
const TAB_ICON: Record<TabId, IconName> = { shop: 'shop', weapons: 'weapons', home: 'home', ranks: 'ranks', events: 'events' };
const TAB_KEY: Record<TabId, string> = { shop: 'tab.shop', weapons: 'tab.weapons', home: 'tab.home', ranks: 'tab.ranks', events: 'tab.events' };

const STYLE = `
.ok-s-part{position:absolute;width:0;height:0}
.ok-s-bar{position:absolute;left:0;top:0;width:${W}px;height:120px;display:flex;align-items:center;gap:12px;padding:0 122px 0 14px}
.ok-s-chip{position:relative;height:88px;border-radius:14px;display:flex;align-items:center;gap:8px;padding:0 24px 0 12px;pointer-events:auto;cursor:pointer;touch-action:none;transition:transform .11s cubic-bezier(.3,0,.2,1);min-width:0;background:${CLOTH_BG};box-shadow:${CLOTH_SHADOW};${HEM};outline-offset:-7px}
.ok-s-chip.down{transform:translateY(4px)}
.ok-s-chip .t1{font-size:27px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-s-pow{display:flex;align-items:center;gap:6px;margin-top:6px;white-space:nowrap}
.ok-s-pow b{font-weight:inherit;font-size:21px;line-height:1;color:${GOLD_TEXT}}
.ok-s-pow span{font-size:29px;line-height:1;color:#fff;${CARVED}}
.ok-s-coins{height:66px;border-radius:14px;display:flex;align-items:center;gap:6px;padding:0 20px 0 6px;font-size:33px;color:${CREAM};margin-left:auto;white-space:nowrap;background:${OAK_BG};box-shadow:${boardShadow(5)};${CARVED}}
.ok-s-awn{position:absolute;left:-600px;width:${W + 1200}px;pointer-events:none;will-change:transform}
.ok-s-awn::before{content:'';position:absolute;left:0;right:0;top:0;bottom:63px;background:linear-gradient(180deg,rgba(26,8,32,.2) 60%,rgba(26,8,32,.5)),repeating-linear-gradient(90deg,#f4e6c6 0 60px,#bf2c39 60px 120px)}
.ok-s-awn::after{content:'';position:absolute;left:0;right:0;bottom:0;height:64px;background:var(--awning) 0 0/120px 64px repeat-x;filter:drop-shadow(0 7px 5px rgba(6,8,40,.5))}
.ok-s-side{position:absolute;left:-60px;top:-60px;width:120px;height:156px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-s-plank{position:absolute;left:8px;top:0;width:104px;height:100px;border-radius:18px;display:grid;place-items:center;color:${GOLD_TEXT};background:${OAK_BG};box-shadow:${boardShadow(7)};transition:transform .11s cubic-bezier(.3,0,.2,1)}
.ok-s-plank>svg{filter:drop-shadow(0 2px 0 rgba(20,8,4,.8))}
.ok-s-side.down .ok-s-plank{transform:translateY(6px)}
.ok-s-side>.lbl{position:absolute;left:-16px;right:-16px;top:110px;height:36px;display:flex;align-items:center;justify-content:center}
.ok-s-side>.lbl>span{padding:0 14px;height:34px;line-height:33px;border-radius:7px;background:${CLOTH_BG};box-shadow:0 2px 0 #0d163f,0 5px 8px rgba(6,8,36,.35);font-size:22px;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-s-side.ready .ok-s-plank{background:${GOLD_BG};box-shadow:${goldShadow(7)}}
.ok-s-side.ready .ok-s-plank::before{content:'';position:absolute;inset:-26px;border-radius:44px;background:radial-gradient(closest-side,rgba(255,224,120,.75),rgba(255,214,90,0));z-index:-1;animation:oks-glow 1.1s ease-in-out infinite alternate}
.ok-s-side.ready>.lbl>span{background:${GOLD_BG};color:${ON_GOLD};box-shadow:0 3px 0 #8a4f0c,0 6px 10px rgba(6,8,36,.35);font-size:25px;text-shadow:none}
@keyframes oks-glow{from{opacity:.35;transform:scale(.92)}to{opacity:1;transform:scale(1.08)}}
.ok-s-dot{position:absolute;right:-6px;top:-14px;animation:oks-pulse 1.3s ease-in-out infinite}
@keyframes oks-pulse{0%,100%{transform:rotate(-6deg) scale(1)}50%{transform:rotate(-6deg) scale(1.13)}}
.ok-s-tray{position:absolute;left:-600px;top:10px;width:${W + 1200}px;height:640px;background:linear-gradient(180deg,rgba(10,4,8,0) 60px,rgba(10,4,8,.42) 150px),${PLANK_BG};background-position:0 0,0 6px,0 0;box-shadow:inset 0 3px 0 rgba(255,226,178,.4),0 -8px 18px rgba(8,6,30,.34);pointer-events:auto;touch-action:none}
.ok-s-trim{position:absolute;left:-600px;top:0;width:${W + 1200}px;pointer-events:none}
.ok-s-tab{position:absolute;top:0;width:${TAB_W}px;height:${TAB_BAR_H}px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-s-tab>.lbl{position:absolute;left:2px;right:2px;top:113px;text-align:center;font-size:23px;line-height:1;color:${CREAM_DIM};white-space:nowrap;${CARVED}}
.ok-s-tab.on>.lbl{color:${GOLD_TEXT}}
.ok-s-med{position:absolute;left:50%;top:24px;width:84px;height:84px;margin-left:-42px;display:grid;place-items:center;color:${CREAM_DIM};transition:transform .2s cubic-bezier(.3,1.3,.5,1),color .12s}
.ok-s-med>svg{position:relative;filter:drop-shadow(0 2px 0 rgba(20,8,4,.85))}
.ok-s-tab.on .ok-s-med{color:${ON_GOLD};transform:translateY(-22px)}
.ok-s-tab.on .ok-s-med>svg{filter:drop-shadow(0 1px 0 rgba(255,250,215,.7))}
.ok-s-tab.down .ok-s-med{transform:translateY(5px)}
.ok-s-tab.on.down .ok-s-med{transform:translateY(-17px)}
.ok-s-tab>.ok-s-dot{right:auto;left:calc(50% + 16px);top:14px}
.ok-s-tab.on>.ok-s-dot{top:-12px}
.ok-s-sel{position:absolute;left:${TAB_W / 2 - 52}px;top:-10px;width:104px;height:112px;pointer-events:none;filter:drop-shadow(0 5px 0 #7c450a) drop-shadow(0 8px 7px rgba(8,4,20,.55));transition:transform .24s cubic-bezier(.3,1.2,.5,1)}
.ok-s-sel::before,.ok-s-sel::after{content:'';position:absolute;inset:0;clip-path:path('M52 0C66 7 84 10 104 10V54C104 84 84 102 52 112C20 102 0 84 0 54V10C20 10 38 7 52 0Z')}
.ok-s-sel::before{background:linear-gradient(180deg,#fff7d0,#c27a16)}
.ok-s-sel::after{background:${GOLD_BG};transform:scale(.9)}
.ok-s-pane{position:absolute;left:0;top:0;width:${W}px;height:1280px}
.ok-s-scrim{position:absolute;left:-2000px;top:-2000px;width:${W + 4000}px;height:${1280 + 4000}px;background:rgba(12,14,48,.62);pointer-events:auto;touch-action:none}
.ok-s-board{position:absolute;border-radius:20px;background:${PLANK_BG};box-shadow:${boardShadow(12)}}
.ok-s-sheet{position:absolute;border-radius:14px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-s-fc{position:absolute;left:60px;width:600px;padding:24px 28px 38px;border-radius:20px;display:flex;flex-direction:column;align-items:center;gap:10px;pointer-events:auto}
.ok-s-fc>h2{margin:0;font-size:52px;line-height:1.1;font-weight:inherit;color:${GOLD_TEXT};${CARVED}}
.ok-s-fc>p{margin:0 0 14px;text-align:center;font-size:27px;line-height:1.25;color:${CREAM};${CARVED}}
.ok-s-fc .row{display:flex;gap:18px;align-self:stretch}
.ok-s-fb{position:relative;flex:1;min-width:0;height:150px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:32px;line-height:1;white-space:nowrap;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-s-side.ready .ok-s-plank>svg{animation:oks-knock 2.6s ease-in-out infinite;transform-origin:50% 78%;color:${ON_GOLD};filter:none}
@keyframes oks-knock{0%,62%,100%{transform:none}66%{transform:rotate(-9deg) scale(1.08)}71%{transform:rotate(8deg) scale(1.08)}76%{transform:rotate(-6deg) scale(1.1)}81%{transform:rotate(5deg) scale(1.06)}88%{transform:translateY(-7px) scale(1.04,.96)}94%{transform:scale(1.06,.94)}}
.ok-s-pile .ok-s-plank>canvas{animation:oks-bob 1.9s ease-in-out infinite alternate}
@keyframes oks-bob{from{transform:translateY(2px) rotate(-2deg)}to{transform:translateY(-4px) rotate(2deg)}}
.ok-s-ring{position:absolute;inset:-6px;border-radius:inherit;border:6px solid ${css(PALETTE.heal)};pointer-events:none;will-change:transform,opacity}
.ok-calm .ok-s-dot,.ok-calm .ok-s-plank::before,.ok-calm .ok-s-plank>canvas,.ok-calm .ok-s-plank>svg{animation:none!important}
.ok-calm .ok-s-sel,.ok-calm .ok-s-med{transition:none}
`;

let styled = false;
function injectShellStyle(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

export function createShell(ui: Ui, parent: HTMLElement, hooks: ShellHooks): Shell {
  injectShellStyle();
  injectKit();
  const calm = calmMotion();
  const t = ui.t;
  const home = hooks.home;
  let root: HTMLElement | null = null;
  let tab: TabId = 'home';
  let intervals: number[] = [];
  const badges = new Map<TabId, number | '!'>();
  let tabEls = new Map<TabId, HTMLElement>();
  let sel: HTMLElement | null = null;
  let events: HTMLElement | null = null;
  let eventsPane: EventsPane | null = null;
  let weapons: HTMLElement | null = null;
  let weaponsPane: WeaponsPane | null = null;
  let shop: HTMLElement | null = null;
  let shopPane: ShopPane | null = null;
  let ranks: HTMLElement | null = null;
  let ranksPane: RanksPane | null = null;
  let awning: HTMLElement | null = null;
  /** the free chest's choice (wood now, or silver for an ad) */
  let chestSheet: HTMLElement | null = null;
  /** the Weapons pane changed the save since this world was made */
  let dirty = false;
  let powerEl: HTMLElement | null = null;
  let coinsEl: HTMLElement | null = null;
  let chipEl: HTMLElement | null = null;
  /** the top bar's running counts (POWER, coins): cancelled when a newer change starts */
  let stopPower: () => void = () => undefined;
  let stopCoins: () => void = () => undefined;
  /** the coins the top bar last counted to */
  let coinsShown = 0;
  let paneTop = 0;
  let paneBot = 1280;
  let dailyDot: HTMLElement | null = null;
  /** the side buttons (they belong to Home: away on the other tabs); `dir` the side they leave by */
  let sideParts: { p: HTMLElement; dir: number }[] = [];
  /** the chest pile's refresh (the count; hidden with none waiting) */
  let refreshPile: (() => void) | null = null;

  const tabX = (id: TabId): number => TAB_IDS.indexOf(id) * TAB_W;

  function drop(): void {
    for (const i of intervals) window.clearInterval(i);
    intervals = [];
    tabEls = new Map();
    dropRefs();
    root?.remove();
    root = null;
    resetHome();
  }

  function dropRefs(): void {
    weaponsPane?.destroy();
    weaponsPane = null;
    shopPane?.destroy();
    shopPane = null;
    eventsPane?.destroy();
    eventsPane = null;
    ranksPane?.destroy();
    ranksPane = null;
    stopPower();
    stopCoins();
    sel = events = weapons = shop = ranks = awning = dailyDot = powerEl = coinsEl = chipEl = chestSheet = null;
    sideParts = [];
    refreshPile = null;
  }

  function resetHome(): void {
    for (const a of home.getAnimations()) a.cancel();
    home.style.display = '';
    home.style.transform = '';
  }

  /** a moving part: enters from `away` (a CSS transform) after `delay` ms */
  function part(g: HTMLElement, x: number, y: number, away: string, delay: number, quiet: boolean): HTMLElement {
    const p = el('div', 'ok-s-part', g);
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    if (!quiet && !calm) p.animate([{ transform: away, opacity: 0 }, { transform: 'none', opacity: 1 }], { delay, duration: 360, easing: EASE.backOut, fill: 'backwards' });
    return p;
  }

  /** a horizontal swipe on `e` moves one tab over (capture phase: it wins over the tab under the finger) */
  function swipeable(e: HTMLElement): void {
    let x0 = 0;
    let y0 = 0;
    let id = -1;
    e.addEventListener(
      'pointerdown',
      (ev) => {
        id = ev.pointerId;
        x0 = ev.clientX;
        y0 = ev.clientY;
      },
      true,
    );
    e.addEventListener(
      'pointerup',
      (ev) => {
        if (ev.pointerId !== id) return;
        id = -1;
        const r = ui.stage.root.getBoundingClientRect();
        const k = r.width / W;
        const dx = (ev.clientX - x0) / k;
        const dy = (ev.clientY - y0) / k;
        if (Math.abs(dx) < 90 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
        ev.stopPropagation();
        for (const d of Array.from(e.querySelectorAll('.down'))) d.classList.remove('down');
        const i = TAB_IDS.indexOf(tab) + (dx < 0 ? 1 : -1);
        const next = TAB_IDS[Math.max(0, Math.min(TAB_IDS.length - 1, i))]!;
        if (next !== tab) {
          ui.audio.play('tap');
          select(next, true);
        }
      },
      true,
    );
  }

  // ---------------------------------------------------------------- build

  function build(quiet: boolean): void {
    const game = ui.game;
    const save = game.save.data;
    const view = ui.view?.() ?? { top: 0, bottom: 1280 };
    const top = Math.max(-400, view.top);
    const bot = Math.min(1680, view.bottom);
    root = el('div', 'ok-group', parent);
    if (calm) root.classList.add('ok-calm');
    const rank = rankOf(progressScore(save).total);

    // ---- the Shop, Weapons and Events panes (under the bars, hidden until their tab, built on first use)
    paneTop = top;
    paneBot = bot;
    const pane = (): HTMLElement => {
      const p = el('div', 'ok-s-pane', root!);
      p.style.display = 'none';
      swipeable(p);
      return p;
    };
    shop = pane();
    weapons = pane();
    ranks = pane();
    events = pane();

    // ---- the pavilion's awning, rolled up on Home
    awning = el('div', 'ok-s-awn', root);
    awning.style.cssText = `top:${top - 900}px;height:${900 + 128}px;visibility:hidden`;

    // ---- top bar: rank chip (opens the ranks) with the power, coins, sound
    const barP = part(root, 0, top, 'translateY(-130px)', 0, quiet);
    const bar = el('div', 'ok-s-bar', barP);
    const chip = el('div', 'ok-s-chip', bar);
    chip.dataset.testid = 'shell-rank';
    iconCanvas(chip, 76, 76, (g) => drawBadge(g.phaser, 38, 40, 24, rank, 0));
    const chipText = el('div', '', chip);
    chipText.style.minWidth = '0';
    fitText(el('div', 't1', chipText), t(`rank.${RANKS[rank]!.id}`), 27, 220);
    const pow = el('div', 'ok-s-pow', chipText);
    pow.dataset.testid = 'shell-power';
    iconCanvas(pow, 22, 28, (g) => drawBolt(g, 11, 14));
    el('b', '', pow).textContent = t('shell.power');
    powerEl = el('span', '', pow);
    powerEl.textContent = num(powerOf(save));
    chipEl = chip;
    pressable(chip, () => root !== null, ui.unlock, () => {
      ui.audio.play('tap');
      select('ranks', true);
    });
    const coins = el('div', 'ok-s-coins', bar);
    coins.dataset.testid = 'shell-coins';
    iconCanvas(coins, 56, 58, (g) => drawPurse(g, 28, 31));
    coinsEl = el('span', '', coins);
    coinsEl.textContent = num(save.coins);
    coinsShown = save.coins;
    const sndP = part(root, 658, top + 60, 'translateY(-130px)', 60, quiet);
    const snd = roundButton(sndP, 0, 0, 92, ui.audio.muted ? 'sound-off' : 'sound-on', ui.unlock, () => {
      const muted = ui.audio.toggleMute();
      snd.setIcon(muted ? 'sound-off' : 'sound-on');
      snd.el.setAttribute('aria-label', t(muted ? 'core.soundOff' : 'core.soundOn'));
      if (!muted) ui.audio.play('pop');
    });
    snd.el.dataset.testid = 'shell-sound';
    snd.el.setAttribute('aria-label', t(ui.audio.muted ? 'core.soundOff' : 'core.soundOn'));

    // ---- side buttons, left edge under the chapter card: free chest, daily
    const sideY = top + 470;
    const chestP = part(root, 76, sideY, 'translateX(-200px)', 140, quiet);
    const chest = el('div', 'ok-s-side', chestP);
    chest.dataset.testid = 'shell-chest';
    const chestPlank = el('div', 'ok-s-plank', chest);
    chestPlank.innerHTML = svgIcon('chest', 60);
    const chestLbl = el('span', '', el('div', 'lbl', chest));
    const refreshChest = (): void => {
      const wait = freeChestWait(ui.game.save.data.arsenal, Date.now());
      chest.classList.toggle('ready', wait === 0);
      chestLbl.textContent = wait === 0 ? t('shell.chestOpen') : clock(wait);
      chest.setAttribute('aria-label', wait === 0 ? t('shell.freeChest') : t('shell.chestIn', { t: clock(wait) }));
    };
    refreshChest();
    intervals.push(window.setInterval(refreshChest, 500));
    pressable(chest, () => root !== null && chestSheet === null && !hooks.chestBusy(), ui.unlock, () => {
      ui.audio.play('tap');
      if (freeChestWait(ui.game.save.data.arsenal, Date.now()) === 0) {
        openChestSheet(chestPlank, refreshChest);
        return;
      }
      // not yet: a shake (the label shows the time left)
      chestPlank.animate([{ transform: 'rotate(-7deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'none' }], { duration: 360 });
    });

    const dailyP = part(root, 76, sideY + 176, 'translateX(-200px)', 200, quiet);
    const daily = el('div', 'ok-s-side', dailyP);
    daily.dataset.testid = 'title-daily';
    const dailyPlank = el('div', 'ok-s-plank', daily);
    dailyPlank.innerHTML = svgIcon('events', 54);
    el('span', '', el('div', 'lbl', daily)).textContent = t('title.daily');
    dailyDot = el('div', 'ok-s-dot ok-seal', daily);
    dailyDot.textContent = '!';
    pressable(daily, () => root !== null, ui.unlock, () => {
      ui.audio.play('tap');
      select('events', true);
    });
    // online ranking, right edge on the chest's row: one tap from home, not only behind the Ranks tab
    const onlineP = part(root, 644, sideY, 'translateX(200px)', 140, quiet);
    const onlineSide = el('div', 'ok-s-side', onlineP);
    onlineSide.dataset.testid = 'shell-online';
    onlineSide.setAttribute('aria-label', t('shell.onlineAria'));
    el('div', 'ok-s-plank', onlineSide).innerHTML = svgIcon('globe', 56);
    el('span', '', el('div', 'lbl', onlineSide)).textContent = t('shell.online');
    pressable(onlineSide, () => root !== null, ui.unlock, () => {
      ui.audio.play('tap');
      openOnline();
    });
    // the chest pile, right edge on the daily's row: the chests waiting in the line, with their count
    const pileP = part(root, 644, sideY + 176, 'translateX(200px)', 200, quiet);
    const pile = el('div', 'ok-s-side ok-s-pile', pileP);
    pile.dataset.testid = 'shell-pile';
    const pilePlank = el('div', 'ok-s-plank', pile);
    let pileIcon: HTMLCanvasElement | null = null;
    el('span', '', el('div', 'lbl', pile)).textContent = t('chest.pile');
    const pileDot = el('div', 'ok-s-dot ok-seal', pile);
    refreshPile = (): void => {
      const q = ui.game.save.data.arsenal.chests;
      pileP.style.display = q.length > 0 ? '' : 'none';
      pileDot.textContent = q.length > 99 ? '99+' : String(q.length);
      pile.setAttribute('aria-label', t('chest.pileAria', { n: q.length }));
      // the oldest chest (the next to open) on top, a second one peeking behind when there are more
      const kind = q[0] ?? null;
      const key = kind && q.length > 1 ? `${kind}+${q[1]}` : kind;
      if (kind === null || key === (pileIcon?.dataset.k ?? null)) return;
      pileIcon?.remove();
      pileIcon = iconCanvas(pilePlank, 104, 100, (g) => {
        if (q.length > 1) drawChestIcon(g, q[1]!, 62, 38, 0.74);
        drawChestIcon(g, kind, 50, 56, 0.96);
      });
      pileIcon.dataset.k = key ?? '';
    };
    refreshPile();
    pressable(pile, () => root !== null && chestSheet === null, ui.unlock, () => {
      ui.audio.play('tap');
      openLine();
    });
    sideParts = [
      { p: chestP, dir: -1 },
      { p: dailyP, dir: -1 },
      { p: onlineP, dir: 1 },
      { p: pileP, dir: 1 },
    ];

    // ---- tab bar along the bottom edge
    const tabP = part(root, 0, bot - TAB_BAR_H, `translateY(${TAB_BAR_H + 80}px)`, 60, quiet);
    const tray = el('div', 'ok-s-tray', tabP);
    tray.dataset.ui = '1';
    el('div', 'ok-s-trim ok-rule', tabP);
    sel = el('div', 'ok-s-sel', tabP);
    const tabs = el('div', 'ok-s-part', tabP);
    tabs.style.cssText = 'left:0;top:0';
    swipeable(tabP);
    for (const id of TAB_IDS) {
      const tb = el('div', 'ok-s-tab', tabs);
      tb.style.left = `${tabX(id)}px`;
      tb.dataset.testid = `tab-${id}`;
      // the caption first: the element's text is its label (store/tools taps buttons by their text)
      const lbl = el('div', 'lbl', tb);
      fitText(lbl, t(TAB_KEY[id]), 23, TAB_W - 10);
      const med = el('div', 'ok-s-med', tb);
      // the old title test ids ride on the tabs that took their place
      if (id === 'shop') med.dataset.testid = 'title-shop';
      if (id === 'weapons') med.dataset.testid = 'title-forge';
      if (id === 'ranks') med.dataset.testid = 'title-ranks';
      med.innerHTML = svgIcon(TAB_ICON[id], 54);
      const dot = el('div', 'ok-s-dot ok-seal', tb);
      dot.style.display = 'none';
      tabEls.set(id, tb);
      pressable(tb, () => root !== null, ui.unlock, () => {
        ui.audio.play('tap');
        select(id, true);
      });
      if (!quiet && !calm) med.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { delay: 260 + TAB_IDS.indexOf(id) * 60, duration: 420, easing: EASE.backOut, fill: 'backwards' });
    }
    for (const [id, n] of badges) paintBadge(id, n);
  }

  /** the free chest is ready: open the wooden one now, or watch an ad for a silver one */
  function openChestSheet(plank: HTMLElement, refresh: () => void): void {
    if (!root || chestSheet) return;
    const view = ui.view?.() ?? { top: 0, bottom: 1280 };
    const m = el('div', 'ok-s-part', root);
    m.style.cssText = 'left:0;top:0';
    chestSheet = m;
    const sc = el('div', 'ok-s-scrim', m);
    let busy = false;
    const close = (): void => {
      if (chestSheet === m) chestSheet = null;
      m.remove();
    };
    sc.addEventListener('pointerdown', (e) => e.stopPropagation());
    sc.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      if (!busy) close();
    });
    const mid = (Math.max(-400, view.top) + Math.min(1680, view.bottom)) / 2;
    const rig = el('div', 'ok-group', m);
    ropes(rig, 60, 600, mid - 252, 1200);
    const board = el('div', 'ok-s-fc ok-oak', rig);
    board.dataset.testid = 'free-chest-sheet';
    board.dataset.ui = '1';
    board.addEventListener('pointerdown', (e) => e.stopPropagation());
    board.addEventListener('pointerup', (e) => e.stopPropagation());
    board.style.top = `${mid - 260}px`;
    iconCanvas(board, 200, 150, (g) => drawChestIcon(g, 'wood', 100, 80, 1.9));
    el('h2', '', board).textContent = t('free.title');
    el('p', '', board).textContent = t('free.sub');
    const row = el('div', 'row', board);
    const choice = (cls: string, kind: ChestKind, label: string, testid: string, ad: boolean): HTMLElement => {
      const b = el('div', `ok-s-fb ok-face ${cls}`, row);
      b.dataset.testid = testid;
      iconCanvas(b, 96, 74, (g) => drawChestIcon(g, kind, 48, 40, 0.95));
      fitText(el('span', '', b), label, 32, 250);
      if (ad) el('div', 'ok-ad', b).textContent = t('core.ad');
      pressable(b, () => !busy, ui.unlock, () => {
        ui.audio.play('tap');
        void claim(ad);
      });
      return b;
    };
    const wood = choice('gold', 'wood', t('free.open'), 'free-chest-open', false);
    const silver = choice('green', 'silver', t('free.ad'), 'free-chest-ad', true);
    hang(rig, 0, 260);

    async function claim(ad: boolean): Promise<void> {
      busy = true;
      wood.classList.add('off');
      silver.classList.add('off');
      // no ad (none to show, or cancelled): the wooden chest all the same
      const watched = ad ? await ui.rewarded('free_chest') : false;
      busy = false;
      wood.classList.remove('off');
      silver.classList.remove('off');
      close();
      // the chest screen came up meanwhile (the welcome gift): the chest is claimed into the line in
      // one update instead (the pile opens it later), so a watched ad is never lost
      if (hooks.chestBusy()) {
        let kind: ChestKind | null = null;
        let n = 0;
        ui.game.save.update((d) => {
          kind = claimFreeChest(d, Date.now(), watched);
          if (kind) d.arsenal.chests.push(kind);
          n = d.arsenal.chests.length;
        });
        if (root) refresh();
        refreshPile?.();
        if (kind) hooks.toast(t('shell.chestGot'), t('shell.chestQueued', { k: t(`chest.${kind as ChestKind}`), n }));
        hooks.changed();
        return;
      }
      // claimed and opened in one go (never queued); claimFreeChest may move the timer even when it
      // says no (a clock moved back), and the chest screen's update persists either way
      const opened = hooks.chest({
        take: (d) => {
          const kind = claimFreeChest(d, Date.now(), watched);
          return kind ? { kind, loot: openChest(d, kind, chestRng(d, kind)) } : null;
        },
        done: (before) => afterChest(before),
      });
      if (root) refresh();
      if (!opened) {
        refreshPile?.();
        return;
      }
      if (root && !calm) plank.animate([{ transform: 'scale(1.35) rotate(-8deg)' }, { transform: 'scale(0.9) rotate(4deg)', offset: 0.5 }, { transform: 'none' }], { duration: 520, easing: EASE.backOut });
    }
  }

  /** the line of waiting chests, oldest first, one after another */
  function openLine(): void {
    const take: ChestPlay['take'] = (d) => openQueuedChest(d, 0);
    hooks.chest({ take, more: { take, left: (d) => d.arsenal.chests.length }, done: (before) => afterChest(before) });
  }

  /** a chest was opened: the top bar counts up, the pile and the panes show the new save */
  function afterChest(before: number): void {
    bump(before);
    refreshPile?.();
    shopPane?.refresh();
    if (tab !== 'weapons') {
      weaponsPane?.destroy();
      weaponsPane = null;
    }
    hooks.changed();
  }

  function paintBadge(id: TabId, n: number | '!'): void {
    const tb = tabEls.get(id);
    const dot = tb?.querySelector<HTMLElement>('.ok-s-dot');
    if (dot) {
      dot.style.display = n === 0 ? 'none' : '';
      dot.textContent = n === 0 ? '' : n === '!' ? '!' : n > 99 ? '99+' : String(n);
    }
    if (id === 'events' && dailyDot) dailyDot.style.display = n === 0 ? 'none' : '';
  }

  function paneOf(id: TabId): HTMLElement | null {
    return { home, events, weapons, shop, ranks }[id];
  }

  function moveSel(id: TabId, animate: boolean): void {
    if (!sel) return;
    if (!animate) sel.style.transition = 'none';
    sel.style.transform = `translateX(${tabX(id)}px)`;
    if (!animate) {
      void sel.offsetWidth;
      sel.style.transition = '';
    }
    for (const [k, e] of tabEls) e.classList.toggle('on', k === id);
    if (!animate || calm) return;
    // the chosen tab's glyph hops onto the shield as it arrives
    tabEls.get(id)?.querySelector<SVGElement>('.ok-s-med>svg')?.animate([{ transform: 'none' }, { transform: 'translateY(-10px) scale(1.12)', offset: 0.35 }, { transform: 'translateY(2px) scale(0.97)', offset: 0.7 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
  }

  /** the awning rolls down over the tab pages and up again on Home */
  function awn(on: boolean, animate: boolean): void {
    const a = awning;
    if (!a) return;
    for (const x of a.getAnimations()) x.cancel();
    a.style.visibility = on ? '' : 'hidden';
    if (!animate || calm) return;
    const drop = [
      { transform: 'translateY(-150px)', easing: EASE.cubicOut },
      { transform: 'translateY(10px)', offset: 0.68, easing: 'ease-in-out' },
      { transform: 'none' },
    ];
    if (on) {
      a.animate(drop, { duration: 300 });
      return;
    }
    a.style.visibility = '';
    a.animate([{ transform: 'none' }, { transform: 'translateY(-150px)' }], { duration: 200, easing: EASE.cubicIn, fill: 'forwards' }).onfinish = () => {
      if (tab === 'home') a.style.visibility = 'hidden';
    };
  }

  /** slide the content panes from `a` to `b` */
  function slide(a: TabId, b: TabId, animate: boolean): void {
    const pa = paneOf(a);
    const pb = paneOf(b);
    if (!pb || pa === pb) return;
    const dir = TAB_IDS.indexOf(b) > TAB_IDS.indexOf(a) ? 1 : -1;
    for (const p of [pa, pb]) if (p) for (const an of p.getAnimations()) an.cancel();
    pb.style.display = '';
    pb.style.transform = '';
    if (!pa) return;
    if (!animate || calm) {
      pa.style.display = 'none';
      return;
    }
    pb.animate([{ transform: `translateX(${dir * W}px)` }, { transform: 'none' }], { duration: 280, easing: EASE.cubicOut });
    const out = pa.animate([{ transform: 'none' }, { transform: `translateX(${-dir * W}px)` }], { duration: 280, easing: EASE.cubicOut, fill: 'forwards' });
    out.onfinish = () => {
      if (tab === b || paneOf(tab) !== pa) {
        pa.style.display = 'none';
        out.cancel();
      }
    };
  }

  /** the side buttons in (Home) or out (the other tabs) */
  function sides(on: boolean, animate: boolean): void {
    sideParts.forEach(({ p, dir }, i) => {
      for (const a of p.getAnimations()) a.cancel();
      p.style.visibility = '';
      const out = [{ transform: 'none', opacity: 1 }, { transform: `translateX(${dir * 200}px)`, opacity: 0 }];
      if (!animate || calm) {
        p.style.visibility = on ? '' : 'hidden';
        return;
      }
      const a = p.animate(on ? [...out].reverse() : out, { duration: on ? 300 : 110, delay: on ? 120 + i * 60 : 0, easing: on ? EASE.backOut : EASE.quadOut, fill: on ? 'backwards' : 'forwards' });
      if (!on) a.onfinish = () => {
        p.style.visibility = 'hidden';
        a.cancel();
      };
    });
  }

  function select(next: TabId, animate: boolean): void {
    if (!root || next === tab) return;
    const prev = tab;
    tab = next;
    moveSel(next, animate);
    // leaving the Weapons pane after a change: a new world first, then the shell on `next`
    if (prev === 'weapons' && dirty) {
      dirty = false;
      hooks.rebuild(next);
      return;
    }
    if (next === 'weapons') {
      // the new weapons are seen now: their badge goes, their cards say "new" this once
      const fresh = [...ui.game.save.data.arsenal.unseen];
      if (fresh.length > 0) {
        ui.game.save.update((d) => {
          markWeaponsSeen(d);
        });
        hooks.changed();
        weaponsPane?.destroy();
        weaponsPane = null;
      }
      if (weapons && !weaponsPane) weaponsPane = createWeaponsPane(ui, weapons, paneTop, paneBot, weaponsHooks, !animate, fresh);
    }
    if (next === 'shop' && shop) {
      if (!shopPane) shopPane = createShopPane(ui, shop, paneTop, paneBot, shopHooks, !animate);
      else shopPane.refresh();
    }
    if (next === 'events' && events && !eventsPane) eventsPane = createEventsPane(ui, events, paneTop, paneBot, { daily: () => hooks.daily(), mode: (m) => hooks.mode(m), dare: () => hooks.dare(), changed: eventsChanged, toast: (h, sub) => hooks.toast(h, sub), buzz: () => ui.game.platform.haptic('success') }, !animate);
    if (next === 'ranks' && ranks) {
      ranksPane?.destroy();
      ranksPane = createRanksPane(ui, ranks, paneTop, paneBot, !animate);
    }
    if ((prev === 'home') !== (next === 'home')) awn(next !== 'home', animate);
    sides(next === 'home', animate);
    slide(prev, next, animate);
  }

  /** a gift or a quest paid: its coins fly from where they lay into the purse */
  const eventsChanged = (from?: HTMLElement): void => {
    bump(powerOf(ui.game.save.data), from);
    hooks.changed();
  };

  const weaponsHooks = {
    changed: (before: number) => {
      dirty = true;
      bump(before);
      hooks.changed();
    },
    looks: () => {
      ui.audio.play('tap');
      setShopView('looks');
      shopPane?.destroy();
      shopPane = null;
      select('shop', true);
    },
    toast: (head: string, sub: string) => hooks.toast(head, sub),
  };

  const shopHooks = {
    // coins, shards or a look changed: the top bar now; the Weapons pane draws again on its next visit
    changed: (before: number) => {
      bump(before);
      // (an ad that ended after a switch to the Weapons tab leaves the pane up: only its coins moved)
      if (tab !== 'weapons') {
        weaponsPane?.destroy();
        weaponsPane = null;
      }
      hooks.changed();
    },
    toast: (head: string, sub: string) => hooks.toast(head, sub),
    chest: (take: ChestPlay['take']) => hooks.chest({ take, done: (before) => afterChest(before) }),
  };

  /** the coins counter after a change: gained coins fly into it and it counts up; spent ones count down under a red "−n" */
  function bumpCoins(coins: number, source?: HTMLElement): void {
    const e = coinsEl;
    const r = root;
    if (!e || !r || coins === coinsShown) return;
    const from = coinsShown;
    coinsShown = coins;
    stopCoins();
    const chip = e.parentElement ?? e;
    if (calm) {
      e.textContent = num(coins);
      return;
    }
    const c = centreIn(chip, r);
    if (coins > from) {
      const n = Math.min(10, Math.max(4, Math.round((coins - from) / 120)));
      // the number starts as the first coin lands and is done with the last
      const at = source ? centreIn(source, r) : { x: 360, y: (paneTop + paneBot) / 2 };
      flyTo(r, at.x, at.y, c.x - 34, c.y, {
        kind: 'coin',
        n,
        onLand: (i) => {
          // the menu went away meanwhile (PLAY): nothing left to count on
          if (root !== r) return;
          if (i === 0) stopCoins = countTo(e, from, coins, 300 + n * 45, num);
          if (i % 2 === 0) ui.audio.play('coin', { volume: 0.5 });
          pop(chip, 1.1, 220);
        },
      });
      return;
    }
    stopCoins = countTo(e, from, coins, 420, num);
    pop(chip, 1.08, 300);
    tag(r, c.x, c.y + 66, `−${num(from - coins)}`, { color: PALETTE.danger, ink: 0xffffff, size: 26, rise: 22, hold: 750 });
  }

  /** the top bar after a change: POWER counts up from `before`, the coins follow, the Weapons medallion shows the selected weapon */
  function bump(before: number, source?: HTMLElement): void {
    const d = ui.game.save.data;
    const now = powerOf(d);
    bumpCoins(d.coins, source);
    const p = powerEl;
    if (!p) return;
    stopPower();
    if (calm || now === before) {
      p.textContent = num(now);
      return;
    }
    // stronger: the number climbs in green, the chip swells, a ring bursts off it and "+n" pops under it.
    // weaker (another weapon chosen): the number just settles, in orange, with a quiet "−n"
    const up = now > before;
    const hue = css(up ? PALETTE.heal : TOUGH_DOWN);
    stopPower = countTo(p, before, now, up ? 900 : 450, num);
    p.animate([{ color: '#fff' }, { color: hue, offset: 0.15 }, { color: hue, offset: 0.85 }, { color: '#fff' }], { duration: up ? 1500 : 800 });
    const chip = chipEl;
    if (!chip || !root) return;
    const box = rectIn(chip, root);
    tag(root, box.x + box.w - 56, box.y + box.h + 8, `${up ? '+' : '−'}${num(Math.abs(now - before))}`, { color: up ? PALETTE.heal : TOUGH_DOWN, size: up ? 32 : 26, bolt: true, hold: up ? 1500 : 900, rise: 18 });
    if (!up) return;
    chip.animate([{ transform: 'none' }, { transform: 'scale(1.1, 0.94)', offset: 0.2 }, { transform: 'scale(1.04, 1.08)', offset: 0.45 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' });
    for (let i = 0; i < 2; i++) {
      const ring = el('div', 'ok-s-ring', chip);
      ring.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.22, 1.6)', opacity: 0 }], { delay: i * 180, duration: 620, easing: EASE.cubicOut, fill: 'both' }).onfinish = () => ring.remove();
    }
    sparkle(root, box.x + box.w - 70, box.y + box.h / 2, { n: 8, reach: 90, ring: 0, colors: [PALETTE.heal, PALETTE.gold, PALETTE.white], delay: 120 });
  }

  return {
    get shown() {
      return root !== null;
    },
    get tab() {
      return tab;
    },
    show(next, opts) {
      const quiet = opts?.quiet ?? false;
      if (!root) {
        tab = 'home';
        build(quiet);
        moveSel('home', false);
        resetHome();
      }
      if (next !== tab) select(next, !quiet);
    },
    badge(id, n) {
      badges.set(id, n);
      paintBadge(id, n);
    },
    hide(instant = false) {
      const r = root;
      if (!r) return;
      for (const i of intervals) window.clearInterval(i);
      intervals = [];
      tabEls = new Map();
      dropRefs();
      root = null;
      tab = 'home';
      // a new world follows (or the run starts from this one, which the Home tab already brought up to date)
      dirty = false;
      resetHome();
      if (instant || calm) {
        r.remove();
        return;
      }
      r.style.pointerEvents = 'none';
      for (const e of Array.from(r.querySelectorAll<HTMLElement>('[data-ui]'))) e.removeAttribute('data-ui');
      const a = r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: EASE.cubicIn, fill: 'forwards' });
      a.onfinish = () => r.remove();
    },
    opened(before) {
      afterChest(before);
    },
    relayout() {
      if (!root) return;
      const keep = tab;
      drop();
      tab = 'home';
      build(true);
      moveSel('home', false);
      if (keep !== 'home') select(keep, false);
    },
  };
}

// ---------------------------------------------------------------------------- drawings

/** The power bolt beside POWER. */
function drawBolt(g: Gfx, x: number, y: number): void {
  const pts = (s: number, dx: number, dy: number) => [
    { x: x + (3 * s) + dx, y: y - 13 * s + dy },
    { x: x - 8 * s + dx, y: y + 2 * s + dy },
    { x: x - 1 * s + dx, y: y + 2 * s + dy },
    { x: x - 4 * s + dx, y: y + 13 * s + dy },
    { x: x + 8 * s + dx, y: y - 3 * s + dy },
    { x: x + 1 * s + dx, y: y - 3 * s + dy },
  ];
  g.fillStyle(INK, 1).fillPoints(pts(1.12, 0, 0));
  g.fillStyle(PALETTE.gold, 1).fillPoints(pts(0.85, 0, 0));
}

/** The purse beside the coins: a tied leather bag with gold showing at its mouth. */
function drawPurse(g: Gfx, x: number, y: number): void {
  const c = g.ctx;
  const bag = (k: number): void => {
    c.beginPath();
    c.moveTo(x - 9 * k, y - 8 * k);
    c.bezierCurveTo(x - 25 * k, y + 1 * k, x - 26 * k, y + 22 * k, x, y + 22 * k);
    c.bezierCurveTo(x + 26 * k, y + 22 * k, x + 25 * k, y + 1 * k, x + 9 * k, y - 8 * k);
    c.closePath();
  };
  g.fillStyle(INK, 1);
  bag(1.12);
  c.fill();
  for (const [dx, dy] of [[-8, -14], [8, -13], [0, -18]] as const) {
    g.fillStyle(INK, 1).fillCircle(x + dx, y + dy, 9);
    g.fillStyle(PALETTE.coinShade, 1).fillCircle(x + dx, y + dy, 7);
    g.fillStyle(PALETTE.coin, 1).fillCircle(x + dx - 1, y + dy - 1, 5.5);
  }
  const leather = c.createRadialGradient(x - 8, y, 2, x, y + 8, 28);
  leather.addColorStop(0, '#d98a4c');
  leather.addColorStop(0.55, '#a3552a');
  leather.addColorStop(1, '#6b2f16');
  c.fillStyle = leather;
  bag(1);
  c.fill();
  g.lineStyle(5, INK, 1).lineBetween(x - 11, y - 8, x + 11, y - 8);
  g.lineStyle(3, PALETTE.gold, 1).lineBetween(x - 11, y - 8, x + 11, y - 8);
  g.fillStyle(PALETTE.gold, 1).fillCircle(x, y + 8, 6);
  g.fillStyle(0xfff0b0, 1).fillCircle(x - 1.5, y + 6.5, 2.4);
}
