/**
 * The main menu's Shop tab ("Mağaza"), a pane inside the tab shell (shell.ts), in two views:
 *
 * - offers: the day's three weapon-shard offers (`dailyOffers`, snapshotted for the day; bought ones
 *   show "Bought") with the time left until they change at local midnight; the two chests sold for
 *   coins (`buyChest` queues one, which then opens at once on the chest screen) with the odds sheet that prints `CHEST_ODDS` exactly
 *   as the roll uses them; and coins for an ad (`ui.rewarded('shop_coins')`, `grantAdCoins`), gone
 *   once the day's three are used
 * - looks: the archer's looks (the old full-screen shop's): a preview with wear / buy, and the grid;
 *   a look unlocked by progress or bought (`buyCosmetic`) is the player's
 *
 * The page is a market stall: the day's shards hang on the wall as boards, the chests stand on a
 * shelf below them, the looks are portraits on cloth.
 *
 * Coins only: no real money anywhere. Every rule is the simulation's (sim/shop.ts, sim/chests.ts,
 * sim/meta.ts); every change goes through `save.update` (persisted at once) and tells the shell
 * (`changed`), which updates the top bar and the badges. Without ads (the web build: `rewarded`
 * resolves false) everything still works; the ad button just shows the neutral "no ad" notice.
 */
import { drawHeadIcon } from '@okcu/scenes/art';
import { drawCoin } from '@okcu/scenes/icons';
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import { powerOf, type ChestKind } from '@sim/arsenal';
import { CHEST_ODDS, openQueuedChest, SLING_UNLOCK_SHARDS } from '@sim/chests';
import { COSMETICS, cosmeticById, isUnlocked, type SaveData } from '@sim/meta';
import { unlockFeats } from '@sim/progress';
import { adCoins, AD_COINS_PER_DAY, boughtToday, buyChest, buyCosmetic, buyOffer, CHEST_PRICE, COSMETIC_PRICE, dailyOffers, grantAdCoins, peekOffers, storedDayHolds } from '@sim/shop';
import { WEAPON_MAX } from '@sim/weapons';
import { BOSS_KINDS } from '@sim/world';
import type { ChestTake } from './chest';
import { calmMotion, EASE, el, fitText, iconCanvas, pressable, TAB_BAR_H } from './dom';
import { num, upTo } from './fmt';
import type { Gfx } from './gfx';
import { svgIcon } from './icons';
import { centreIn, flyTo, hang, hangAll, knock, pop, shineLoop, sparkle } from './juice';
import { heading, injectKit, ropes, segments } from './kit';
import { todayKey } from './save';
import { featLine } from './progress';
import type { Ui } from './screens';
import { BOARD_BG, boardShadow, CARVED, CLOTH_BG, CREAM, CREAM_DIM, GOLD_TEXT, HEM, OAK_BG, PLANK_BG, SLOT_BG, SLOT_SHADOW } from './theme';
import { drawShard, drawWeaponIcon, traitName, traitText } from './weapons';

export type ShopView = 'offers' | 'looks';

export interface ShopHooks {
  /** the save changed here: `power` is the POWER before the change (the shell updates the top bar from it) */
  changed: (power: number) => void;
  /** good news at the top (an offer bought, ad coins, an achievement) */
  toast: (head: string, sub: string) => void;
  /** open a chest now (chest.ts): `take` applies it to the save; false when it gave nothing */
  chest: (take: ChestTake) => boolean;
}

export interface ShopPane {
  /** draw again from the save (another tab changed it) */
  refresh(): void;
  destroy(): void;
}

/** the view survives a rebuild of the pane (relayout, a new world); the Weapons tab's "Looks" sets it */
let view: ShopView = 'offers';
/** the look in the preview */
let lookFocus: string | null = null;

export function setShopView(v: ShopView): void {
  view = v;
}

const INK = PALETTE.ink;
const X0 = 24;
const WIDTH = 720 - 2 * X0;
export const CHEST_KINDS: readonly ChestKind[] = ['wood', 'silver', 'gold', 'boss'];

const STYLE = `
.ok-sh{position:absolute;left:${X0}px;width:${WIDTH}px;display:flex;flex-direction:column}
.ok-sh-seg{position:relative;height:76px;flex:none}
.ok-sh-head{position:relative;height:44px;flex:none}
.ok-sh-clock{display:inline-flex;align-items:center;gap:8px}
.ok-sh-odd{height:46px;padding:0 16px 2px 12px;border-radius:10px;display:flex;align-items:center;gap:7px;font-size:25px;line-height:1;white-space:nowrap;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-sh-row{position:relative;display:flex;gap:14px;flex:none}
.ok-sh-off{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;padding:12px 12px 16px;gap:7px;border-radius:14px;background:${PLANK_BG};box-shadow:${boardShadow(8)}}
.ok-sh-off::before,.ok-sh-off::after{content:'';position:absolute;top:-34px;height:42px;width:14px;background:var(--rope-y) repeat-y center bottom;z-index:-1}
.ok-sh-off::before{left:30px}.ok-sh-off::after{right:30px}
.ok-sh-plate{position:relative;width:100%;flex:1;min-height:0;border-radius:8px;background:${CLOTH_BG};box-shadow:inset 0 4px 9px rgba(4,6,34,.6),0 1px 0 rgba(255,226,178,.3);${HEM};outline-offset:-7px;overflow:hidden}
.ok-sh-plate>canvas{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}
.ok-sh-name{font-size:29px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-sh-trait{font-size:22px;line-height:1;color:${CREAM_DIM};white-space:nowrap}
.ok-sh-shards{position:absolute;left:0;right:0;bottom:7px;display:flex;align-items:center;justify-content:center;gap:5px;font-size:26px;line-height:1;color:#fff;white-space:nowrap;text-shadow:0 2px 0 #0d1238,0 0 6px #0d1238}
.ok-sh-tag{position:absolute;right:-6px;top:-10px;min-width:70px;height:52px;padding:0 10px;font-size:21px}
.ok-sh-off.done .ok-sh-plate{filter:saturate(.45) brightness(.62)}
.ok-sh-btn{position:relative;height:66px;border-radius:14px;display:flex;align-items:center;justify-content:center;gap:7px;padding:0 12px 3px;white-space:nowrap;font-size:32px;line-height:1;pointer-events:auto;cursor:pointer;touch-action:none;flex:none}
.ok-sh-btn.off,.ok-sh-btn.done{cursor:default}
.ok-sh-btn .red{color:#ff9c92}
.ok-sh-shelf{position:absolute;left:-10px;right:-10px;bottom:-14px;height:26px;border-radius:6px;background:${OAK_BG};box-shadow:${boardShadow(6)}}
.ok-sh-chest{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;padding:12px 14px 18px;gap:8px;border-radius:14px;background:${BOARD_BG};box-shadow:${boardShadow(8)}}
.ok-sh-chest .top{flex:1;min-height:0;display:flex;align-items:center;gap:10px}
.ok-sh-chest .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}
.ok-sh-chest .tx b{font-weight:inherit;font-size:31px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-sh-chest .tx span{display:flex;align-items:center;gap:6px;font-size:24px;line-height:1;color:#f1dfba;white-space:nowrap;${CARVED}}
.ok-sh-chest .tx em{font-style:normal}
.ok-sh-ad{position:relative;height:92px;border-radius:16px;display:flex;align-items:center;gap:16px;padding:0 20px 4px 18px;pointer-events:auto;cursor:pointer;touch-action:none;flex:none}
.ok-sh-ad>.ok-ad{position:static;font-style:normal;font-size:24px;height:42px}
.ok-sh-ad>b{flex:1;font-weight:inherit;font-size:36px;line-height:1;white-space:nowrap}
.ok-sh-ad>span{font-size:25px;line-height:1;white-space:nowrap;color:#d8f3d0}
.ok-sh-empty{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 40px;font-size:29px;line-height:1.25;border-radius:14px}
.ok-sh-prev{position:relative;display:flex;align-items:center;gap:22px;padding:16px 26px 16px 18px;flex:none;border-radius:16px;background:${BOARD_BG};box-shadow:${boardShadow(9)}}
.ok-sh-prev .face{position:relative;border-radius:50%;flex:none;background:radial-gradient(circle at 40% 30%,#cfeeff,#7fbce8 72%);box-shadow:inset 0 6px 12px rgba(12,20,70,.4),0 0 0 6px #8a5932,0 0 0 9px #2b160a,0 12px 0 -1px #1c0e06}
.ok-sh-prev .face>canvas{position:absolute;left:0;top:0}
.ok-sh-prev .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px}
.ok-sh-prev .tx b{font-weight:inherit;font-size:44px;line-height:1;color:${GOLD_TEXT};white-space:nowrap;${CARVED}}
.ok-sh-prev .tx span.n{font-size:26px;line-height:1.12;color:#f1dfba;${CARVED}}
.ok-sh-looks{display:grid;grid-template-columns:repeat(4,1fr);gap:14px 12px;flex:none}
.ok-sh-look{position:relative;border-radius:12px;background:${PLANK_BG};box-shadow:${boardShadow(6)};pointer-events:auto;cursor:pointer;touch-action:none;transition:transform .11s ease-out}
.ok-sh-look::before{content:'';position:absolute;inset:8px;border-radius:7px;background:radial-gradient(circle at 42% 26%,#bfe4fa,#6aa6da);box-shadow:inset 0 3px 8px rgba(12,20,70,.55)}
.ok-sh-look.shut::before{background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-sh-look.down{transform:translateY(4px)}
.ok-sh-look.on{box-shadow:0 0 0 5px ${GOLD_TEXT},0 0 0 7px #7c450a,${boardShadow(6)}}
.ok-sh-look>canvas{position:absolute;left:50%;top:6px;transform:translateX(-50%)}
.ok-sh-look .pr{position:absolute;left:8px;right:8px;bottom:8px;height:34px;border-radius:0 0 7px 7px;background:rgba(28,14,6,.82);display:flex;align-items:center;justify-content:center;gap:4px;font-size:25px;line-height:1;color:${GOLD_TEXT};white-space:nowrap}
.ok-sh-look .ck{position:absolute;right:-8px;top:-10px;width:42px;height:42px;min-width:0}
.ok-sh-modal{position:absolute;left:0;top:0;width:720px;height:1280px}
.ok-sh-board{position:absolute;left:30px;width:660px;border-radius:18px;padding:34px 30px 30px;display:flex;flex-direction:column;gap:12px;pointer-events:auto}
.ok-sh-board>h2{margin:0;text-align:center;font-size:48px;line-height:1.1;font-weight:inherit;color:${GOLD_TEXT};${CARVED}}
.ok-sh-odds{display:grid;grid-template-columns:1fr 150px 86px 86px;align-items:center;column-gap:8px;row-gap:9px}
.ok-sh-odds>.h{font-size:23px;line-height:1;color:${CREAM_DIM};text-align:center;white-space:nowrap}
.ok-sh-odds>.k{display:flex;align-items:center;gap:8px;min-width:0;height:82px;border-radius:10px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};padding-left:4px}
.ok-sh-odds>.k .nm{display:flex;flex-direction:column;gap:4px;min-width:0}
.ok-sh-odds>.k b{font-weight:inherit;font-size:27px;line-height:1;color:${CREAM};white-space:nowrap}
.ok-sh-odds>.k span{font-size:21px;line-height:1;color:${CREAM_DIM};white-space:nowrap}
.ok-sh-odds>.v{font-size:28px;line-height:1;color:${CREAM};text-align:center;white-space:nowrap;${CARVED}}
.ok-sh-odds>.v.p{color:${GOLD_TEXT}}
.ok-sh-note{font-size:24px;line-height:1.25;color:#f1dfba;${CARVED}}
`;

let styled = false;
function injectStyle(): void {
  if (styled) return;
  styled = true;
  injectKit();
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

/** h:mm:ss (or m:ss under an hour) */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** ms until the next local midnight (when `todayKey()` changes: the offers, the ad coins and the daily) */
export function msToMidnight(): number {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime() - n.getTime();
}

export function createShopPane(ui: Ui, pane: HTMLElement, top: number, bot: number, hooks: ShopHooks, quiet: boolean): ShopPane {
  injectStyle();
  const t = ui.t;
  const save = ui.game.save;
  const calm = calmMotion();
  let alive = true;
  let adBusy = false;
  let modal: HTMLElement | null = null;
  let resetEl: HTMLElement | null = null;
  let shownDay = todayKey();

  const scrim = el('div', 'ok-s-scrim', pane);
  scrim.dataset.ui = '1';
  const y0 = top + 132;
  const y1 = bot - TAB_BAR_H - 22;
  const avail = y1 - y0;
  const wrap = el('div', 'ok-sh', pane);
  wrap.style.top = `${y0}px`;
  wrap.style.height = `${avail}px`;
  // a press on the free space of the pane does nothing (and never reaches the scene)
  wrap.dataset.ui = '1';

  const segBox = el('div', 'ok-sh-seg', wrap);
  const seg = segments(segBox, 0, 0, WIDTH, 76, [{ id: 'offers', label: t('shop.tabOffers'), testid: 'shop-seg-offers' }, { id: 'looks', label: t('shop.tabLooks'), testid: 'shop-seg-looks' }], view, ui.unlock, (v) => {
    ui.audio.play('tap');
    view = v;
    render(true);
  });
  const body = el('div', '', wrap);
  body.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column';

  const tick = window.setInterval(() => {
    if (!alive) return;
    if (todayKey() !== shownDay) render(false);
    else if (resetEl) resetEl.textContent = t('shop.resetIn', { t: clock(msToMidnight()) });
  }, 1000);

  // ---------------------------------------------------------------- offers

  function renderOffers(d: SaveData): void {
    const key = shownDay;
    // a new day snapshots its offers into the save: persist that at once (only then: a redraw on
    // the same day reads them without writing the save)
    const peek = peekOffers(key, save.data);
    let offers = peek.offers;
    if (peek.fresh && !(save.data.arsenal.shopDay === key && offers.length === 0)) {
      save.update((s) => {
        offers = dailyOffers(key, s);
      });
    }
    const bought = boughtToday(save.data, key);
    const fixed = 44 * 2 + 92;
    const offerH = Math.round(Math.max(250, Math.min(440, (avail - 76 - fixed - 6 * 16) * 0.58)));
    const chestH = Math.round(Math.max(176, Math.min(300, avail - 76 - fixed - offerH - 6 * 16)));
    const gap = Math.max(12, Math.min(34, Math.floor((avail - 76 - fixed - offerH - chestH) / 6)));
    wrap.style.gap = `${gap}px`;
    body.style.gap = `${gap}px`;

    // ---- the day's offers
    const h1 = heading(el('div', 'ok-sh-head', body), 0, 0, WIDTH, t('shop.offers'));
    resetEl = h1.note;
    resetEl.textContent = t('shop.resetIn', { t: clock(msToMidnight()) });
    const row = el('div', 'ok-sh-row', body);
    row.style.height = `${offerH}px`;
    if (offers.length === 0) {
      const e = el('div', 'ok-cloth ok-sh-empty', row);
      e.textContent = t('shop.noOffers');
    }
    offers.forEach((o, i) => {
      const w = d.arsenal.weapons[o.weapon];
      const got = bought.includes(i);
      const maxed = w.level >= WEAPON_MAX;
      const c = el('div', `ok-sh-off${got ? ' done' : ''}`, row);
      c.dataset.offer = String(i);
      const plate = el('div', 'ok-sh-plate', c);
      const ph = offerH - 172;
      iconCanvas(plate, 190, ph, (g) => drawWeaponIcon(g, o.weapon, 95, ph / 2 - 10, Math.min(1.3, ph / 128), { level: w.owned ? w.level : 1 }));
      if (!w.owned) el('div', 'ok-sh-tag ok-seal', c).textContent = o.weapon === 'sling' ? `${Math.min(w.shards, SLING_UNLOCK_SHARDS)}/${SLING_UNLOCK_SHARDS}` : t('shop.newTag');
      fitText(el('div', 'ok-sh-name', c), t(`weapon.${o.weapon}`), 29, 188);
      // the weapon's signature, so a shard offer says what the weapon does differently
      const sig = el('div', 'ok-sh-trait', c);
      sig.title = traitText(o.weapon, t);
      sig.dataset.testid = `shop-trait-${i}`;
      fitText(sig, traitName(o.weapon, t), 22, 186);
      const sh = el('div', 'ok-sh-shards', plate);
      iconCanvas(sh, 22, 28, (g) => drawShard(g, 11, 14, 0.85));
      el('span', '', sh).textContent = t('shop.shards', { n: o.shards });
      const ok = !got && !maxed && d.coins >= o.coins;
      const b = btn(c, 'p', ok, () => buyOfferAt(i, c));
      b.dataset.testid = `shop-offer-${i}`;
      b.style.alignSelf = 'stretch';
      if (got) {
        b.classList.add('done');
        b.innerHTML = svgIcon('check', 28);
        fitText(el('span', '', b), t('shop.bought'), 28, 130);
      } else if (maxed) {
        fitText(b, t('weapons.maxBtn'), 28, 164);
      } else price(b, o.coins, d.coins >= o.coins, 32);
    });

    // ---- chests for coins (the odds sheet beside the heading)
    const h2 = heading(el('div', 'ok-sh-head', body), 0, 0, WIDTH, t('shop.chests'));
    const odds = el('div', 'ok-face oak ok-sh-odd', h2.el);
    h2.note.remove();
    odds.dataset.testid = 'shop-odds';
    el('span', '', odds).textContent = t('shop.odds');
    pressable(odds, () => modal === null, ui.unlock, () => {
      ui.audio.play('tap');
      openOdds();
    });
    const crow = el('div', 'ok-sh-row', body);
    crow.style.height = `${chestH}px`;
    for (const kind of ['silver', 'gold'] as const) {
      const c = el('div', 'ok-sh-chest', crow);
      const tp = el('div', 'top', c);
      const ih = Math.min(130, chestH - 84);
      // narrow enough for the gold chest's coin range beside it
      const iw = 100;
      // the chests on sale knock in turn
      knock(iconCanvas(tp, iw, ih, (g) => drawChestIcon(g, kind, iw / 2, ih / 2 + 4, Math.min(iw / 88, ih / 76))), 3600, kind === 'silver' ? 1200 : 3000);
      const tx = el('div', 'tx', tp);
      fitText(el('b', '', tx), t(`chest.${kind}`), 31, 280 - iw);
      const od = CHEST_ODDS[kind];
      const c1 = el('span', '', tx);
      iconCanvas(c1, 22, 22, (g) => drawCoin(g.phaser, 11, 11, 8.5));
      el('em', '', c1).textContent = `${num(od.coins[0])}–${num(od.coins[1])}`;
      const c2 = el('span', '', tx);
      iconCanvas(c2, 22, 24, (g) => drawShard(g, 11, 12, 0.72));
      el('em', '', c2).textContent = `${od.shards[0]}–${od.shards[1]}`;
      const cost = CHEST_PRICE[kind];
      const b = btn(c, 'p', d.coins >= cost, () => buyChestKind(kind));
      b.dataset.testid = `shop-chest-${kind}`;
      price(b, cost, d.coins >= cost, 34);
    }

    // ---- the rewarded coins: three a day, gone after that
    const n = adCoins(d, key);
    if (n !== null) {
      const used = storedDayHolds(d.arsenal.adCoinsDay, key) ? d.arsenal.adCoinsUsed : 0;
      const ad = el('div', `ok-face green ok-sh-ad${adBusy ? ' off' : ''}`, body);
      ad.dataset.testid = 'shop-ad-coins';
      const mark = el('i', '', ad);
      mark.className = 'ok-ad';
      mark.textContent = t('core.ad');
      fitText(el('b', '', ad), t('shop.coins', { n: num(n) }), 36, 330);
      el('span', '', ad).textContent = t('shop.adLeft', { n: AD_COINS_PER_DAY - used, m: AD_COINS_PER_DAY });
      if (!adBusy) shineLoop(ad, 3800, 1800);
      pressable(ad, () => !adBusy, ui.unlock, () => {
        ui.audio.play('tap');
        void watchAd(ad);
      });
    }
  }

  function buyOfferAt(i: number, card: HTMLElement): void {
    // the card belongs to the day on screen: after midnight it may be another day's offer, so draw the new day instead
    if (todayKey() !== shownDay) {
      ui.audio.playPreset(SFX.cancel);
      render(false);
      return;
    }
    const before = powerOf(save.data);
    const key = shownDay;
    let ok = false;
    let got: string[] = [];
    let offer: { weapon: string; shards: number } | null = null;
    let unlocked = false;
    save.update((d) => {
      offer = dailyOffers(key, d)[i] ?? null;
      const owned = offer ? d.arsenal.weapons[offer.weapon as 'sling'].owned : true;
      ok = buyOffer(d, key, i);
      if (ok && offer) {
        unlocked = !owned && d.arsenal.weapons[offer.weapon as 'sling'].owned;
        got = unlockFeats(d, null);
      }
    });
    if (!ok || !offer) {
      ui.audio.playPreset(SFX.cancel);
      render(false);
      return;
    }
    const o = offer as { weapon: string; shards: number };
    ui.audio.play('coin');
    render(false);
    const bought = body.querySelector<HTMLElement>(`[data-offer="${i}"]`) ?? card;
    pulse(bought);
    // the shards leave the card for the Weapons tab, where they now wait
    const host = pane.parentElement;
    const to = host?.querySelector<HTMLElement>('[data-testid="tab-weapons"] .ok-s-med');
    if (host && to && !calm) {
      const a = centreIn(bought, host);
      const b = centreIn(to, host);
      flyTo(host, a.x, a.y - 40, b.x, b.y, { kind: 'star', n: Math.max(3, Math.min(8, o.shards)), size: 30, color: 0xa77bff, ms: 600, gap: 50, onLand: (_i, last) => last && pop(to, 1.2, 380) });
    }
    hooks.changed(before);
    if (unlocked) hooks.toast(t('shop.weaponGot'), t(`weapon.${o.weapon}`));
    else hooks.toast(t('shop.offerGot'), t('shop.offerSub', { n: o.shards, w: t(`weapon.${o.weapon}`) }));
    feats(got);
  }

  function buyChestKind(kind: 'silver' | 'gold'): void {
    // paid for and opened in one go: the chest the buy queued (the last in the line) opens on the chest screen
    const opened = hooks.chest((d) => (buyChest(d, kind) ? openQueuedChest(d, d.arsenal.chests.length - 1) : null));
    if (!opened) {
      ui.audio.playPreset(SFX.cancel);
      return;
    }
    render(false);
  }

  async function watchAd(ad: HTMLElement): Promise<void> {
    if (adBusy) return;
    adBusy = true;
    ad.classList.add('off');
    const watched = await ui.rewarded('shop_coins');
    adBusy = false;
    // the ad was watched: the coins are the player's even if the pane went away meanwhile
    const before = powerOf(save.data);
    let granted = 0;
    if (watched) {
      const key = todayKey();
      save.update((d) => {
        const n = adCoins(d, key);
        if (n !== null && grantAdCoins(d, key)) granted = n;
      });
    }
    if (granted > 0) {
      ui.audio.play('coin');
      hooks.changed(before);
      hooks.toast(t('shop.adGot'), t('shop.coins', { n: num(granted) }));
    }
    if (alive) render(false);
  }

  // ---------------------------------------------------------------- the odds sheet

  function openOdds(): void {
    closeOdds();
    const m = el('div', 'ok-sh-modal', pane);
    modal = m;
    const sc = el('div', 'ok-s-scrim', m);
    sc.dataset.ui = '1';
      sc.addEventListener('pointerdown', (e) => e.stopPropagation());
    sc.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      closeOdds();
    });
    const rig = el('div', 'ok-group', m);
    const board = el('div', 'ok-oak ok-sh-board', rig);
    board.dataset.testid = 'shop-odds-sheet';
    board.dataset.ui = '1';
    board.addEventListener('pointerdown', (e) => e.stopPropagation());
    board.addEventListener('pointerup', (e) => e.stopPropagation());
    const h = el('h2', '', board);
    fitText(h, t('odds.title'), 48, 560);
    const grid = el('div', 'ok-sh-odds', board);
    for (const k of ['', 'odds.coins', 'odds.shards', 'odds.sling']) {
      const c = el('div', 'h', grid);
      if (k) fitText(c, t(k), 23, k === 'odds.coins' ? 150 : 86);
    }
    const src: Record<ChestKind, string> = { wood: 'odds.free', silver: 'odds.sale', gold: 'odds.sale', boss: 'odds.boss' };
    for (const kind of CHEST_KINDS) {
      // printed straight from CHEST_ODDS: the numbers the roll uses (inclusive ranges, the chance as a percent)
      const o = CHEST_ODDS[kind];
      const k = el('div', 'k', grid);
      iconCanvas(k, 74, 64, (g) => drawChestIcon(g, kind, 37, 34, 0.74));
      const nm = el('div', 'nm', k);
      fitText(el('b', '', nm), t(`chest.${kind}`), 27, 158);
      fitText(el('span', '', nm), t(src[kind]), 21, 158);
      el('div', 'v', grid).textContent = `${num(o.coins[0])}–${num(o.coins[1])}`;
      el('div', 'v', grid).textContent = `${o.shards[0]}–${o.shards[1]}`;
      const p = el('div', 'v p', grid);
      p.textContent = ui.t('odds.pct', { n: upTo(o.newWeaponChance * 100, 1) });
    }
    el('div', 'ok-sh-note', board).textContent = t('odds.note');
    const close = btn(board, 'p', true, () => {
      ui.audio.play('tap');
      closeOdds();
    });
    close.dataset.testid = 'shop-odds-close';
    close.style.cssText += ';height:84px;font-size:38px;margin:10px 130px 0';
    close.textContent = t('odds.close');
    // centred in the pane's free space
    const r = board.getBoundingClientRect();
    const host = pane.getBoundingClientRect();
    const k = host.width / 720 || 1;
    const bh = r.height / k || 760;
    const by = Math.max(y0, y0 + (avail - bh) / 2);
    board.style.top = `${by}px`;
    ropes(rig, 30, 660, by + 8, 1500);
    rig.prepend(...Array.from(rig.children).slice(1));
    hang(rig, 0, 300);
  }

  function closeOdds(): void {
    modal?.remove();
    modal = null;
  }

  // ---------------------------------------------------------------- looks

  function renderLooks(d: SaveData): void {
    resetEl = null;
    const gap = 16;
    wrap.style.gap = `${gap}px`;
    body.style.gap = `${gap}px`;
    const rows = Math.ceil(COSMETICS.length / 4);
    const prevH = Math.round(Math.max(200, Math.min(320, (avail - 76 - 2 * gap) * 0.26)));
    const tileH = Math.round(Math.max(104, Math.min(200, (avail - 76 - 2 * gap - prevH - 8 - (rows - 1) * 14) / rows)));
    if (lookFocus === null || !COSMETICS.some((c) => c.id === lookFocus)) lookFocus = d.cosmetic;
    const cos = cosmeticById(lookFocus);
    const owned = isUnlocked(cos, d.best, d.runs, d.bosses, d.arsenal.boughtLooks);
    const worn = d.cosmetic === cos.id;
    const cost = COSMETIC_PRICE(cos.id);

    const prev = el('div', 'ok-sh-prev', body);
    prev.style.height = `${prevH}px`;
    prev.dataset.testid = 'shop-look-preview';
    const fs = prevH - 52;
    const face = el('div', 'face', prev);
    face.style.width = face.style.height = `${fs}px`;
    iconCanvas(face, fs, fs, (g) => drawHeadIcon(g.phaser, fs / 2, fs / 2 + fs * 0.08, fs * 0.27, cos, owned));
    const tx = el('div', 'tx', prev);
    fitText(el('b', '', tx), t(`cos.${cos.id}`), 44, Math.min(380, 606 - fs));
    const note = el('span', 'n', tx);
    note.textContent = owned ? t('shop.owned') : t('shop.orBuy', { c: unlockText(cos.id) });
    const b = btn(tx, 'g', !worn && (owned || (cost !== null && d.coins >= cost)), () => lookAction(cos.id));
    b.dataset.testid = 'shop-look-action';
    b.style.alignSelf = 'flex-start';
    b.style.minWidth = '220px';
    if (worn) {
      b.classList.add('done');
      b.innerHTML = svgIcon('check', 28);
      el('span', '', b).textContent = t('shop.worn');
    } else if (owned) {
      b.textContent = t('shop.wear');
    } else if (cost !== null) {
      el('span', '', b).textContent = t('shop.buy');
      price(b, cost, d.coins >= cost, 32);
    }

    const grid = el('div', 'ok-sh-looks', body);
    for (const c of COSMETICS) {
      const tile = el('div', `ok-sh-look${c.id === lookFocus ? ' on' : ''}`, grid);
      tile.dataset.testid = `shop-look-${c.id}`;
      tile.style.height = `${tileH}px`;
      const un = isUnlocked(c, d.best, d.runs, d.bosses, d.arsenal.boughtLooks);
      tile.classList.toggle('shut', !un);
      const hs = tileH - (un ? 16 : 42);
      iconCanvas(tile, 140, hs, (g) => drawHeadIcon(g.phaser, 70, hs / 2 + 6, Math.min(40, hs * 0.27), c, un));
      if (d.cosmetic === c.id) {
        el('div', 'ok-seal ck', tile).innerHTML = svgIcon('check', 24);
      }
      const p = COSMETIC_PRICE(c.id);
      if (!un && p !== null) {
        const pr = el('div', 'pr', tile);
        iconCanvas(pr, 24, 24, (g) => drawCoin(g.phaser, 12, 12, 9));
        const s = el('span', '', pr);
        s.textContent = num(p);
        if (d.coins < p) s.style.color = '#ff9c92';
      }
      pressable(tile, () => true, ui.unlock, () => {
        if (lookFocus === c.id) {
          // a second tap on a look the player has wears it
          if (un && d.cosmetic !== c.id) lookAction(c.id);
          return;
        }
        ui.audio.play('tap');
        lookFocus = c.id;
        render(false);
      });
    }
  }

  function unlockText(id: string): string {
    const c = cosmeticById(id);
    return c.boss !== undefined ? t('shop.boss', { b: t(`boss.${BOSS_KINDS[c.boss]!}`) }) : c.runs > 0 ? t('shop.runs', { n: c.runs }) : t('shop.unlock', { n: c.wave });
  }

  function lookAction(id: string): void {
    const before = powerOf(save.data);
    const d0 = save.data;
    const c = cosmeticById(id);
    if (d0.cosmetic === id) return;
    if (isUnlocked(c, d0.best, d0.runs, d0.bosses, d0.arsenal.boughtLooks)) {
      save.update((d) => {
        d.cosmetic = id;
      });
      ui.audio.play('pop');
      render(false);
      pulse(body.querySelector<HTMLElement>('[data-testid="shop-look-preview"]'));
      hooks.changed(before);
      return;
    }
    let ok = false;
    let got: string[] = [];
    save.update((d) => {
      ok = buyCosmetic(d, id);
      if (ok) {
        d.cosmetic = id;
        got = unlockFeats(d, null);
      }
    });
    if (!ok) {
      ui.audio.playPreset(SFX.cancel);
      return;
    }
    ui.audio.playPreset(SFX.fanfare);
    render(false);
    pulse(body.querySelector<HTMLElement>('[data-testid="shop-look-preview"]'));
    hooks.changed(before);
    hooks.toast(t('shop.lookGot'), t(`cos.${id}`));
    feats(got);
  }

  // ---------------------------------------------------------------- helpers

  function feats(got: string[]): void {
    for (const f of got) hooks.toast(t('feat.title'), featLine(t, f));
  }

  function btn(parent: HTMLElement, variant: 'p' | 'g', enabled: boolean, fire: () => void): HTMLElement {
    const b = el('div', `ok-face ok-sh-btn${variant === 'g' ? ' gold' : ''}${enabled ? '' : ' off'}`, parent);
    pressable(b, () => enabled, ui.unlock, fire);
    return b;
  }

  function price(b: HTMLElement, n: number, enough: boolean, size: number): void {
    const s = el('span', enough ? '' : 'red', b);
    s.style.fontSize = `${size}px`;
    s.textContent = num(n);
    iconCanvas(b, 34, 34, (g) => drawCoin(g.phaser, 17, 17, 12.5));
  }

  function pulse(e: HTMLElement | null): void {
    if (calm || !e) return;
    e.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 420, easing: EASE.backOut });
    const c = centreIn(e, pane);
    sparkle(pane, c.x, c.y, { n: 10, reach: 120, ring: 84, colors: [PALETTE.gold, PALETTE.coin, PALETTE.white] });
  }

  function render(animate: boolean): void {
    if (!alive) return;
    const d = save.data;
    seg.set(view);
    body.replaceChildren();
    resetEl = null;
    // the day this draw shows (the tick draws again once when local midnight passes)
    shownDay = todayKey();
    if (view === 'offers') renderOffers(d);
    else renderLooks(d);
    if (!animate) return;
    // the boards come down on their ropes one after another; the rest of the page rises in
    const boards = Array.from(body.querySelectorAll<HTMLElement>('.ok-sh-off,.ok-sh-chest,.ok-sh-prev'));
    hangAll(boards, 40, 45);
    if (!calm) for (const [i, e] of Array.from(body.querySelectorAll<HTMLElement>('.ok-sh-look,.ok-sh-ad,.ok-sh-empty')).entries()) e.animate([{ transform: 'translateY(18px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: 80 + i * 14, duration: 200, easing: EASE.cubicOut, fill: 'backwards' });
  }

  render(!quiet);
  return {
    refresh() {
      closeOdds();
      render(false);
    },
    destroy() {
      alive = false;
      window.clearInterval(tick);
      pane.replaceChildren();
    },
  };
}

// ---------------------------------------------------------------------------- drawings

export const CHEST_LOOK: Record<ChestKind, { lid: number; body: number; band: number; lock: number }> = {
  wood: { lid: 0xc47e3e, body: 0x8a4f22, band: PALETTE.gold, lock: PALETTE.gold },
  silver: { lid: 0xd3dcec, body: 0x8f9bb8, band: 0xf6f9ff, lock: 0x58a6ff },
  gold: { lid: 0xffd84f, body: 0xe39a1c, band: 0xfff4c2, lock: 0xff6f9a },
  boss: { lid: 0x9b6be0, body: 0x5f3a9c, band: 0xff4d5e, lock: PALETTE.gold },
};

/** A chest of `kind` centred on (x, y): about 80 × 62 px at s = 1. */
export function drawChestIcon(g: Gfx, kind: ChestKind, x: number, y: number, s: number): void {
  const k = CHEST_LOOK[kind];
  g.at(x, y, s, s, 0, () => {
    g.fillStyle(INK, 1).fillRoundedRect(-40, -30, 80, 62, 12);
    g.fillStyle(k.body, 1).fillRoundedRect(-35, -4, 70, 31, 7);
    g.fillStyle(k.lid, 1).fillRoundedRect(-35, -26, 70, 22, 10);
    g.fillStyle(0xffffff, 0.3).fillRoundedRect(-30, -23, 40, 6, 3);
    g.fillStyle(INK, 1).fillRect(-38, -6, 76, 6);
    g.fillStyle(k.band, 1).fillRect(-25, -26, 9, 53).fillRect(16, -26, 9, 53);
    g.fillStyle(INK, 1).fillRoundedRect(-11, -12, 22, 24, 6);
    g.fillStyle(k.lock, 1).fillRoundedRect(-8, -9, 16, 18, 4);
    g.fillStyle(INK, 1).fillCircle(0, -2, 3).fillRect(-1.5, -1, 3, 6);
    if (kind === 'boss') {
      // two little horns on the lid
      g.fillStyle(INK, 1).fillTriangle(-34, -22, -20, -26, -34, -42).fillTriangle(34, -22, 20, -26, 34, -42);
      g.fillStyle(PALETTE.cream, 1).fillTriangle(-31, -25, -23, -27, -31, -36).fillTriangle(31, -25, 23, -27, 31, -36);
    }
    if (kind === 'gold') {
      g.fillStyle(0xffffff, 0.85).fillCircle(26, -18, 3).fillCircle(-28, 12, 2);
    }
  });
}
