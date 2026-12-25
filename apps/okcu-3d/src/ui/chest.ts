/**
 * The chest opening: a full-screen moment over the menu (or the result card) that shows what a
 * chest gave. The save changes first (`ChestPlay.take`, one `save.update`), so nothing is lost if
 * the app dies mid-animation; the screen only shows the loot it got back.
 *
 * Sequence: the chest is let down onto the prize table and shakes (three knocks, each harder; the
 * last one cracks the wax seal on its lock), the lid flies off with a burst of light and gold
 * flecks, the coins count up, then each shard flies from the chest into its weapon's card one by
 * one (the card's bar fills, "+n", "upgrade ready" when it now can level up). A newly unlocked
 * weapon (the sling) gets a full-screen reveal; so do the weapons a boss unlocked and the sky boss's
 * celestial look (`arsenal.reveals`, queued by the run's bank): after a boss chest, or on their own
 * (`reveals`) when the menu comes up with some still owed. A tap skips to the summary; reduced
 * motion (`calmMotion`: prefers-reduced-motion, ?fx=0, ?calm=1) shows it at once, without movement.
 * The chest's odds line under its name is printed straight from `CHEST_ODDS` (as the shop's sheet).
 *
 * Where chests are opened (the flow, see hud.ts / shell.ts / shop.ts / screens.ts):
 * - the free chest and a chest bought in the shop open right away (they were asked for just now);
 * - a run's chest: the result card offers "Open chest" (exactly that run's chest, `arsenal.runChest`);
 *   left closed, it waits in the line like the boss and daily chests;
 * - the line (`arsenal.chests`): the Home tab's chest pile button (shown with a count while any
 *   wait) opens them oldest first, "Next chest (n)" between them, "Later" to stop;
 * - the migration's welcome gold chest: presented once, the first time the menu comes up
 *   (`arsenal.welcome`).
 */
import { drawCoin } from '@okcu/scenes/icons';
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import { canUpgrade, powerOf, takeReveal, upgradeCost, type ChestKind, type Reveal, type WeaponState } from '@sim/arsenal';
import { CHEST_ODDS, SLING_UNLOCK_SHARDS, type ChestLoot } from '@sim/chests';
import type { SaveData } from '@sim/meta';
import { unlockFeats } from '@sim/progress';
import { WEAPON_IDS, type WeaponId } from '@sim/weapons';
import { num, upTo } from './fmt';
import { button, calmMotion, EASE, el, fitText, iconCanvas, mix } from './dom';
import { css, type Gfx, rgba } from './gfx';
import { sway, unfurl } from './juice';
import { featLine } from './progress';
import type { Ui } from './screens';
import { CHEST_LOOK } from './shop';
import { boardShadow, CARVED, CLOTH_BG, CLOTH_SHADOW, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, HEM, LEAF_TEXT, OAK_BG, ON_GOLD, PLANK_BG, RED_CLOTH_BG, SLOT_BG, SLOT_SHADOW } from './theme';
import { drawShard, drawWeaponIcon, WEAPON_TINT } from './weapons';

/** Applies one chest to the save (inside `save.update`) and says what it gave; null: nothing to open. */
export type ChestTake = (d: SaveData) => { kind: ChestKind; loot: ChestLoot } | null;

export interface ChestPlay {
  take: ChestTake;
  /** the line behind this chest: "Next chest (n)" opens the next one while `left` says any wait */
  more?: { take: ChestTake; left: (d: SaveData) => number };
  /** a heading in place of the chest's name, and a line under it (the welcome gift) */
  title?: string;
  sub?: string;
  /** the screen closed: `power` is POWER before the first chest (the top bar counts up from it) */
  done?: (power: number) => void;
}

export interface ChestScreen {
  readonly shown: boolean;
  /** opens the first chest (the save changes now) and plays it; false, with nothing shown, when `take` gave nothing */
  play(p: ChestPlay): boolean;
  /** away at once (no `done`) */
  close(): void;
  /**
   * the reveals still owed (`arsenal.reveals`: a weapon a boss unlocked, the celestial look), one
   * full-screen moment each, then `done`; false, with nothing shown, when none is owed or a chest is up
   */
  reveals(done?: () => void): boolean;
}

export interface ChestHooks {
  toast: (head: string, sub: string) => void;
}

interface Opening {
  kind: ChestKind;
  loot: ChestLoot;
  /** the shard stacks' weapons before and after the chest */
  before: Record<WeaponId, WeaponState>;
  after: Record<WeaponId, WeaponState>;
  /** weapons of this chest that can level up now */
  ready: WeaponId[];
}

const INK = PALETTE.ink;
const CX = 360;
/** the big chest's scale over drawChestIcon's 80 × 62 design */
const S = 3;
const CW = 320;
const CH = 280;
/** where the chest's design origin sits in its canvases */
const OX = CW / 2;
const OY = 170;

const STYLE = `
.ok-c{position:absolute;left:0;top:0;width:720px;height:1280px}
.ok-c-scrim{position:absolute;left:-2000px;top:-2000px;width:4720px;height:5280px;background:var(--weave),radial-gradient(circle 760px at 50% 47%,rgba(64,86,190,.62),rgba(12,14,52,0)),repeating-linear-gradient(90deg,rgba(2,4,30,.42) 0,rgba(2,4,30,.06) 44px,rgba(150,170,255,.07) 84px,rgba(2,4,30,.04) 118px,rgba(2,4,30,.42) 150px),#10163f;pointer-events:auto;touch-action:none}
.ok-c-p{position:absolute;width:0;height:0}
.ok-c-h{position:absolute;left:30px;width:660px;text-align:center;font-size:66px;line-height:1.1;white-space:nowrap;${LEAF_TEXT}}
.ok-c-nm{position:absolute;left:30px;width:660px;text-align:center;line-height:1.1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-c-sub{position:absolute;left:60px;width:600px;text-align:center;font-size:29px;line-height:1.2;color:${CREAM};${CARVED}}
.ok-c-odds{position:absolute;left:70px;width:580px;height:44px;display:flex;align-items:center;justify-content:center;gap:20px;font-size:26px;line-height:1;color:${CREAM_DIM};white-space:nowrap;${CARVED}}
.ok-c-odds span{display:flex;align-items:center;gap:5px}
.ok-c-odds em{font-style:normal}
.ok-c-rays{position:absolute;left:-380px;top:-380px;width:760px;height:760px;border-radius:50%;-webkit-mask-image:radial-gradient(circle,#000 18%,transparent 68%);mask-image:radial-gradient(circle,#000 18%,transparent 68%);animation:okc-spin 22s linear infinite;pointer-events:none}
@keyframes okc-spin{to{transform:rotate(360deg)}}
.ok-c-glow{position:absolute;left:-170px;top:-170px;width:340px;height:340px;border-radius:50%;pointer-events:none}
.ok-c-table{position:absolute;z-index:0;left:-290px;top:80px;width:580px;height:40px;border-radius:9px;background:${OAK_BG};box-shadow:${boardShadow(9)}}
.ok-c-table::before,.ok-c-table::after{content:'';position:absolute;top:44px;width:34px;height:150px;background:${OAK_BG};box-shadow:inset 3px 0 0 rgba(255,226,178,.2),inset -4px 0 0 rgba(20,8,2,.4),0 5px 0 #1c0e06;z-index:-1}
.ok-c-table::before{left:34px;transform:skewX(4deg)}.ok-c-table::after{right:34px;transform:skewX(-4deg)}
.ok-c-table>i{position:absolute;left:150px;top:-3px;width:280px;height:96px;background:${RED_CLOTH_BG};${HEM};box-shadow:0 5px 0 rgba(60,4,16,.6);clip-path:polygon(0 0,100% 0,100% 78%,50% 100%,0 78%)}
.ok-c-shadow{position:absolute;left:-126px;top:72px;width:252px;height:30px;border-radius:50%;background:rgba(20,4,10,.5)}
.ok-c-chest{position:absolute;left:${-OX}px;top:${-OY}px;width:${CW}px;height:${CH}px}
.ok-c-chest>canvas{position:absolute;left:0;top:0}
.ok-c-wax{position:absolute;left:${OX - 44}px;top:${OY - 44}px;width:88px;height:88px;background:var(--seal) center/100% 100% no-repeat}
.ok-c-wax.l{clip-path:polygon(0 0,56% 0,44% 34%,60% 58%,46% 100%,0 100%)}
.ok-c-wax.r{clip-path:polygon(100% 0,56% 0,44% 34%,60% 58%,46% 100%,100% 100%)}
.ok-c-spark{position:absolute;left:-9px;top:-9px;width:18px;height:18px;pointer-events:none;clip-path:polygon(50% 0,64% 36%,100% 50%,64% 64%,50% 100%,36% 64%,0 50%,36% 36%)}
.ok-c-coins{position:absolute;left:0;width:720px;display:flex;align-items:center;justify-content:center;gap:12px;font-size:72px;line-height:1;color:${GOLD_TEXT};white-space:nowrap;${CARVED}}
.ok-c-cards{position:absolute;left:0;width:720px;display:flex;justify-content:center;gap:20px}
.ok-c-card{position:relative;width:222px;height:240px;border-radius:14px;background:${PLANK_BG};box-shadow:${boardShadow(8)};display:flex;flex-direction:column;align-items:center;padding:12px 12px 0;gap:9px}
.ok-c-plate{position:relative;width:198px;height:132px;border-radius:8px;background:${CLOTH_BG};box-shadow:inset 0 4px 9px rgba(4,6,34,.6),0 1px 0 rgba(255,226,178,.3);${HEM};outline-offset:-7px;overflow:hidden;flex:none}
.ok-c-plate>canvas{position:absolute;left:0;top:0}
.ok-c-name{font-size:31px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-c-bar{position:relative;width:196px;height:34px;border-radius:8px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};overflow:hidden;flex:none}
.ok-c-bar>i{position:absolute;left:3px;top:3px;bottom:3px;border-radius:5px;background:linear-gradient(180deg,#7f9cf0,#3f5fc0 60%,#2f4aa0);transition:width .18s ease-out}
.ok-c-bar.full>i{background:linear-gradient(180deg,#86d47a,#3d8c47)}
.ok-c-bar.max>i{background:${GOLD_BG}}
.ok-c-bar>span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:4px;font-size:25px;line-height:1;color:#fff;text-shadow:0 2px 0 #14080a,0 0 4px #14080a}
.ok-c-lv{position:absolute;left:10px;top:0;height:30px;padding:0 9px;border-radius:0 0 7px 7px;background:${GOLD_BG};color:${ON_GOLD};font-size:22px;line-height:28px;white-space:nowrap;box-shadow:0 3px 0 #8a4f0c}
.ok-c-plus{position:absolute;right:-16px;top:-20px;min-width:68px;height:66px;padding:0 6px;font-size:30px}
.ok-c-tag{position:absolute;left:50%;bottom:-26px;transform:translateX(-50%);height:40px;padding:0 14px 2px;border-radius:8px;font-size:24px;line-height:38px;white-space:nowrap;background:${GOLD_BG};color:${ON_GOLD};box-shadow:0 4px 0 #8a4f0c,0 6px 10px rgba(10,6,30,.4)}
.ok-c-skip{position:absolute;left:0;width:720px;text-align:center;font-size:28px;color:${CREAM_DIM};pointer-events:none;${CARVED}}
.ok-c-fly{position:absolute;pointer-events:none}
.ok-c-rev{position:absolute;left:0;top:0;width:720px;height:1280px}
.ok-c-orb{position:absolute;left:-160px;top:-176px;width:320px;height:380px;background:${CLOTH_BG};box-shadow:${CLOTH_SHADOW};${HEM};clip-path:polygon(0 0,100% 0,100% 72%,50% 100%,0 72%)}
.ok-c-rod{position:absolute;left:-190px;top:-190px;width:380px;height:24px;border-radius:12px;background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-c-orb>canvas{position:absolute;left:10px;top:16px}
.ok-c-desc{position:absolute;left:80px;width:560px;text-align:center;font-size:31px;line-height:1.2;color:#f1dfba;${CARVED}}
.ok-c-calm .ok-c-rays{animation:none}
`;

let styled = false;
function injectStyle(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

const snapshot = (d: SaveData): Record<WeaponId, WeaponState> => {
  const out = {} as Record<WeaponId, WeaponState>;
  for (const id of WEAPON_IDS) out[id] = { ...d.arsenal.weapons[id] };
  return out;
};

/** shards a weapon in this state collects towards its next step: unlock (the sling), a level, or none (top level) */
const needOf = (w: WeaponState): number | null => (!w.owned ? SLING_UNLOCK_SHARDS : (upgradeCost(w.level)?.shards ?? null));

export function createChestScreen(ui: Ui, parent: HTMLElement, hooks: ChestHooks): ChestScreen {
  injectStyle();
  const t = ui.t;
  let root: HTMLElement | null = null;
  let play: ChestPlay | null = null;
  let power = 0;
  let timers: number[] = [];
  /** shard flights in the air */
  const flights = new Set<Animation>();
  let raf = 0;
  /** the animation is running (a tap skips to the summary) */
  let running = false;
  let feats: string[] = [];

  function later(ms: number, fn: () => void): void {
    timers.push(window.setTimeout(fn, ms));
  }

  function stop(): void {
    for (const id of timers) window.clearTimeout(id);
    timers = [];
    // shards still in the air: cancelled (no onfinish, so no late landing on a card that is gone)
    for (const a of flights) a.cancel();
    flights.clear();
    window.cancelAnimationFrame(raf);
    running = false;
  }

  function apply(take: ChestTake): Opening | null {
    let o: Opening | null = null;
    ui.game.save.update((d) => {
      const before = snapshot(d);
      const r = take(d);
      if (!r) return;
      const ids = r.loot.shards.map((s) => s.weapon);
      o = { kind: r.kind, loot: r.loot, before, after: snapshot(d), ready: ids.filter((id) => canUpgrade(d, id)) };
      feats.push(...unlockFeats(d, null));
    });
    return o;
  }

  function close(): void {
    stop();
    root?.remove();
    root = null;
    play = null;
  }

  function finish(): void {
    const p = play;
    const got = feats;
    close();
    feats = [];
    p?.done?.(power);
    for (const id of got) hooks.toast(t('feat.title'), featLine(t, id));
  }

  /** the frame's rows really on screen */
  function frame(): { top: number; bot: number } {
    const v = ui.view?.() ?? { top: 0, bottom: 1280 };
    return { top: Math.max(-400, v.top), bot: Math.min(1680, v.bottom) };
  }

  function show(o: Opening, animate: boolean): void {
    stop();
    root?.remove();
    const calm = calmMotion();
    const anim = animate && !calm;
    const r = el('div', 'ok-c', parent);
    if (calm) r.classList.add('ok-c-calm');
    root = r;
    r.dataset.testid = 'chest-screen';
    r.dataset.kind = o.kind;
    const scrim = el('div', 'ok-c-scrim', r);
    scrim.dataset.ui = '1';
    scrim.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      ui.unlock();
    });
    scrim.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      // a tap while it plays: straight to the summary
      if (running && root === r) show(o, false);
    });
    if (anim) scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });

    const { top, bot } = frame();
    const span = bot - top;
    const cy = Math.round(top + Math.max(390, Math.min(span * 0.4, 520)));
    const look = CHEST_LOOK[o.kind];

    // ---- heading: the chest (or the welcome gift), its odds as the roll uses them
    const h = el('div', 'ok-c-h', r);
    h.style.top = `${top + 96}px`;
    fitText(h, play?.title ?? t(`chest.${o.kind}`), 66, 640);
    let y = top + 178;
    if (play?.sub) {
      const s = el('div', 'ok-c-sub', r);
      s.style.top = `${y}px`;
      s.textContent = play.sub;
      y += 70;
    }
    const od = CHEST_ODDS[o.kind];
    const odds = el('div', 'ok-c-odds', r);
    odds.dataset.testid = 'chest-odds';
    odds.style.top = `${y}px`;
    const o1 = el('span', '', odds);
    iconCanvas(o1, 22, 22, (g) => drawCoin(g.phaser, 11, 11, 8.5));
    el('em', '', o1).textContent = `${num(od.coins[0])}–${num(od.coins[1])}`;
    const o2 = el('span', '', odds);
    iconCanvas(o2, 22, 24, (g) => drawShard(g, 11, 12, 0.72));
    el('em', '', o2).textContent = `${od.shards[0]}–${od.shards[1]}`;
    // the sling chance only applies while the sling is locked and chapter 2 has been reached
    if (ui.game.save.data.chapter >= 1 && !o.before.sling.owned) el('span', '', odds).textContent = `${t('odds.sling')} ${t('odds.pct', { n: upTo(od.newWeaponChance * 100, 1) })}`;

    // ---- the chest: light behind it, the body, the lid (a canvas of its own, so it can fly off)
    const c = el('div', 'ok-c-p', r);
    c.style.left = `${CX}px`;
    c.style.top = `${cy}px`;
    const rays = el('div', 'ok-c-rays', c);
    rays.style.background = `repeating-conic-gradient(from 0deg,${rgba(mix(look.band, 0xffffff, 0.3), 0.55)} 0deg 9deg,transparent 9deg 22.5deg)`;
    const glow = el('div', 'ok-c-glow', c);
    glow.style.background = `radial-gradient(circle,${rgba(0xfff2b0, 0.95)} 0%,${rgba(look.lid, 0.45)} 38%,transparent 70%)`;
    const table = el('div', 'ok-c-table', c);
    el('i', '', table);
    el('div', 'ok-c-shadow', c);
    const box = el('div', 'ok-c-chest', c);
    const shut = iconCanvas(box, CW, CH, (g) => drawChestBody(g, o.kind, false));
    const open = iconCanvas(box, CW, CH, (g) => drawChestBody(g, o.kind, true));
    const lid = iconCanvas(box, CW, CH, (g) => drawChestLid(g, o.kind));
    lid.style.transformOrigin = `${OX}px ${OY - 20 * S}px`;
    // the wax seal over the lock, in two halves: the last knock breaks it
    const wax = [el('i', 'ok-c-wax l', box), el('i', 'ok-c-wax r', box)];
    const sparkLayer = el('div', 'ok-c-p', c);

    // ---- coins
    const coins = el('div', 'ok-c-coins', r);
    coins.dataset.testid = 'chest-coins';
    coins.style.top = `${cy + 146}px`;
    iconCanvas(coins, 64, 64, (g) => drawCoin(g.phaser, 32, 32, 25));
    const coinN = el('span', '', coins);

    // ---- one card per shard stack
    const cards = el('div', 'ok-c-cards', r);
    cards.style.top = `${cy + 244}px`;
    const stacks = o.loot.shards.map((s) => card(cards, o, s.weapon, s.n));
    if (o.loot.fromShards > 0) {
      // every weapon is at the top level: the shards came as coins
      const note = el('div', 'ok-c-sub', r);
      note.dataset.testid = 'chest-shards-coins';
      note.style.top = `${cy + 262}px`;
      note.textContent = t('chest.shardsToCoins', { n: o.loot.fromShards });
    }

    // ---- the buttons (once it has played)
    const btnY = Math.min(bot - 96, cy + 244 + 240 + 114);
    const skip = el('div', 'ok-c-skip', r);
    skip.style.top = `${btnY - 16}px`;
    skip.textContent = t('chest.tapSkip');

    const summary = (): void => {
      running = false;
      skip.remove();
      shut.style.display = 'none';
      lid.style.display = 'none';
      for (const h of wax) h.remove();
      open.style.display = '';
      rays.style.opacity = '1';
      glow.style.opacity = '1';
      coins.style.visibility = '';
      coinN.textContent = `+${num(o.loot.coins)}`;
      for (const k of stacks) k.final();
      afterLoot(r, o, false, () => buttons(r, btnY));
    };

    if (!anim) {
      summary();
      if (animate) ui.audio.playPreset(SFX.loot);
      return;
    }

    // ---- the animated sequence
    running = true;
    open.style.display = 'none';
    rays.style.opacity = '0';
    glow.style.opacity = '0';
    coins.style.visibility = 'hidden';
    for (const k of stacks) k.start();
    // drop in
    table.animate([{ transform: 'translateY(420px)' }, { transform: 'none' }], { duration: 260, easing: EASE.cubicOut });
    box.animate([{ transform: 'translateY(-900px)', easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: 'none', offset: 0.62 }, { transform: 'scale(1.09,.86)', offset: 0.72 }, { transform: 'translateY(-14px) scale(.98,1.04)', offset: 0.86 }, { transform: 'none' }], { duration: 560 });
    later(350, () => {
      ui.audio.playPreset(SFX.thock);
      table.animate([{ transform: 'none' }, { transform: 'translateY(9px)' }, { transform: 'none' }], { duration: 200, easing: EASE.quadOut });
    });
    // three knocks, each harder
    const knocks = [0.5, 0.8, 1.15];
    knocks.forEach((k, i) => {
      later(700 + i * 380, () => {
        ui.audio.playPreset(SFX.thock, { volume: 0.5 + i * 0.2, pitch: i * 2 });
        const a = 6 * k;
        box.animate(
          [
            { transform: 'none' },
            { transform: `rotate(${-a}deg) scale(${1 + 0.04 * k},${1 - 0.06 * k})` },
            { transform: `rotate(${a}deg) translateY(${-10 * k}px)` },
            { transform: `rotate(${-a * 0.5}deg)` },
            { transform: 'none' },
          ],
          { duration: 300, easing: EASE.sine },
        );
        lid.animate([{ transform: 'none' }, { transform: `translateY(${-8 * k}px)` }, { transform: 'none' }], { duration: 240 });
        sparks(sparkLayer, 3 + i * 2, 90, look.band);
        // the seal's crack opens with every knock, the last one throws its halves off
        wax.forEach((h, n) => {
          const d = n === 0 ? -1 : 1;
          h.animate(i < knocks.length - 1 ? [{ transform: 'none' }, { transform: `translateX(${d * (3 + i * 3)}px) rotate(${d * (3 + i * 3)}deg)` }] : [{ transform: `translateX(${d * 8}px) rotate(${d * 6}deg)`, opacity: 1 }, { transform: `translate(${d * 110}px,-40px) rotate(${d * 90}deg)`, opacity: 1, offset: 0.45 }, { transform: `translate(${d * 170}px,170px) rotate(${d * 200}deg)`, opacity: 0 }], { duration: i < knocks.length - 1 ? 160 : 620, easing: EASE.cubicOut, fill: 'forwards' });
        });
      });
    });
    // the lid pops
    const tPop = 700 + knocks.length * 380 + 120;
    later(tPop, () => {
      ui.audio.playPreset(SFX.loot);
      ui.audio.play('pop');
      shut.style.display = 'none';
      open.style.display = '';
      lid.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(40px,-240px) rotate(28deg)', opacity: 1, offset: 0.6 }, { transform: 'translate(70px,-300px) rotate(40deg)', opacity: 0 }], { duration: 700, easing: EASE.cubicOut, fill: 'forwards' });
      box.animate([{ transform: 'scale(1.16,.84)' }, { transform: 'scale(.94,1.08)', offset: 0.5 }, { transform: 'none' }], { duration: 420, easing: EASE.backOut });
      rays.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 500, easing: EASE.backOut, fill: 'forwards' });
      glow.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.3)', offset: 0.3 }, { opacity: 1, transform: 'scale(1)' }], { duration: 700, easing: EASE.cubicOut, fill: 'forwards' });
      sparks(sparkLayer, 18, 230, 0xfff2b0);
    });
    // the coins count up
    const tCoins = tPop + 380;
    const countMs = 750;
    later(tCoins, () => {
      coins.style.visibility = '';
      coins.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: EASE.backOut });
      ui.audio.play('coin');
      const t0 = performance.now();
      const step = (): void => {
        const u = Math.min(1, (performance.now() - t0) / countMs);
        coinN.textContent = `+${num(o.loot.coins * (1 - (1 - u) ** 3))}`;
        if (u < 1) raf = window.requestAnimationFrame(step);
        else coins.animate([{ transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 260, easing: EASE.backOut });
      };
      step();
      flyCoins(sparkLayer, coins, cy);
    });
    // the shards, one by one into their cards
    let at = tCoins + countMs - 100;
    const gap = 130;
    const flight = 560;
    o.loot.shards.forEach((s, si) => {
      const k = stacks[si]!;
      later(at - 200, () => k.enter());
      for (let i = 0; i < s.n; i++) {
        later(at + i * gap, () => {
          const to = k.target();
          fly(r, cy - 40, to, flight, () => {
            k.add();
            ui.audio.playPreset(SFX.plink, { pitch: i });
          });
        });
      }
      at += s.n * gap + flight + 120;
    });
    later(at + 150, () => {
      if (root !== r) return;
      for (const k of stacks) k.final();
      running = false;
      skip.remove();
      afterLoot(r, o, true, () => buttons(r, btnY));
    });
  }

  /** the chest's own unlock (the sling), then, after a boss chest, every reveal still owed; then `next` */
  function afterLoot(r: HTMLElement, o: Opening, animate: boolean, next: () => void): void {
    const owed = (): void => (o.kind === 'boss' ? revealOwed(r, animate, next) : next());
    if (o.loot.unlocked) reveal(r, o.loot.unlocked, animate, owed);
    else owed();
  }

  /** the reveals in `arsenal.reveals`, one after the other (each leaves the save as it comes up), then `next` */
  function revealOwed(r: HTMLElement, animate: boolean, next: () => void): void {
    if (root !== r) return;
    let got: Reveal | null = null;
    ui.game.save.update((d) => {
      got = takeReveal(d);
    });
    const id = got as Reveal | null;
    if (id === null) {
      next();
      return;
    }
    reveal(r, id, animate, () => revealOwed(r, animate, next));
  }

  /** a weapon's card: plate, name, the shard bar (counts up as shards land), "+n", "upgrade ready" / "new" */
  function card(parent: HTMLElement, o: Opening, id: WeaponId, n: number): { start(): void; enter(): void; target(): { x: number; y: number }; add(): void; final(): void } {
    const b = o.before[id];
    const a = o.after[id];
    const e = el('div', 'ok-c-card', parent);
    e.dataset.testid = `chest-card-${id}`;
    const plate = el('div', 'ok-c-plate', e);
    const iconAt = (locked: boolean): HTMLCanvasElement => iconCanvas(plate, 198, 132, (g) => drawWeaponIcon(g, id, 99, 68, 0.95, { level: locked ? 1 : a.level, silhouette: locked }));
    let icon = iconAt(!b.owned);
    const lv = el('div', 'ok-c-lv', plate);
    lv.textContent = b.owned ? t('weapons.lv', { n: b.level }) : '';
    lv.style.display = b.owned ? '' : 'none';
    fitText(el('div', 'ok-c-name', e), t(`weapon.${id}`), 31, 194);
    const bar = el('div', 'ok-c-bar', e);
    const fill = el('i', '', bar);
    const txt = el('span', '', bar);
    let count = 0;
    const paint = (w: WeaponState, shards: number): void => {
      const need = needOf(w);
      bar.classList.toggle('max', need === null);
      bar.classList.toggle('full', need !== null && shards >= need);
      fill.style.width = `calc(${need === null ? 100 : Math.min(100, (shards / need) * 100)}% - 6px)`;
      txt.textContent = '';
      txt.appendChild(iconCanvas(txt, 20, 22, (g) => drawShard(g, 10, 11, 0.66)));
      // enough for the next step (a level, or the unlock): say so instead of "4/2"
      txt.append(need === null ? `${shards}` : shards >= need ? t('chest.enough', { n: shards }) : `${shards}/${need}`);
    };
    let plus: HTMLElement | null = null;
    const tags = (): void => {
      if (o.loot.unlocked === id) {
        const tg = el('div', 'ok-c-tag new', e);
        fitText(tg, t('chest.newTag'), 24, 200);
      } else if (o.ready.includes(id)) {
        const tg = el('div', 'ok-c-tag up', e);
        tg.dataset.testid = 'chest-up-ready';
        fitText(tg, t('chest.upReady'), 24, 200);
      }
    };
    return {
      start() {
        paint(b, b.shards);
        e.style.visibility = 'hidden';
      },
      enter() {
        e.style.visibility = '';
        e.animate([{ transform: 'translateY(60px) scale(.8)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: EASE.backOut });
      },
      target() {
        const host = root?.getBoundingClientRect();
        const pr = plate.getBoundingClientRect();
        const k = host && host.width ? host.width / 720 : 1;
        return host ? { x: (pr.left + pr.width / 2 - host.left) / k, y: (pr.top + pr.height / 2 - host.top) / k } : { x: CX, y: 900 };
      },
      add() {
        count += 1;
        paint(b, b.shards + count);
        if (!plus) plus = el('div', 'ok-c-plus ok-seal', e);
        plus.textContent = `+${count}`;
        plus.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], { duration: 200, easing: EASE.backOut });
        e.animate([{ transform: 'scale(1.08,.92)' }, { transform: 'none' }], { duration: 200, easing: EASE.backOut });
      },
      final() {
        e.style.visibility = '';
        if (!b.owned && a.owned) {
          icon.remove();
          icon = iconAt(false);
          plate.prepend(icon);
          lv.textContent = t('weapons.lv', { n: a.level });
          lv.style.display = '';
        }
        paint(a, a.shards);
        if (!plus) plus = el('div', 'ok-c-plus ok-seal', e);
        plus.textContent = `+${n}`;
        if (!e.querySelector('.ok-c-tag')) tags();
      },
    };
  }

  /** a shard from the chest's mouth along an arc into a card */
  function fly(layer: HTMLElement, fromY: number, to: { x: number; y: number }, ms: number, land: () => void): void {
    const s = iconCanvas(layer, 48, 54, (g) => drawShard(g, 24, 27, 1.5), 'ok-c-fly');
    const x0 = CX + (Math.random() - 0.5) * 60;
    const y0 = fromY;
    const cx = (x0 + to.x) / 2 + (Math.random() - 0.5) * 160;
    const cyy = Math.min(y0, to.y) - 180 - Math.random() * 80;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const x = (1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx + u * u * to.x;
      const y = (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cyy + u * u * to.y;
      const sc = u < 0.2 ? 0.4 + u * 3 : 1 - (u - 0.2) * 0.45;
      frames.push({ transform: `translate(${x - 24}px,${y - 27}px) rotate(${u * 540}deg) scale(${sc})`, offset: u });
    }
    s.style.transform = String(frames[0]!.transform);
    const a = s.animate(frames, { duration: ms, easing: 'cubic-bezier(.45,0,.75,1)', fill: 'forwards' });
    flights.add(a);
    a.onfinish = () => {
      flights.delete(a);
      s.remove();
      land();
    };
  }

  /** a little burst of light dots around the chest */
  function sparks(layer: HTMLElement, n: number, reach: number, color: number): void {
    for (let i = 0; i < n; i++) {
      const p = el('div', 'ok-c-spark', layer);
      p.style.background = `radial-gradient(circle,#fff 0 24%,${css(color)} 60%)`;
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
      const d = reach * (0.55 + Math.random() * 0.45);
      const x = Math.cos(ang) * d;
      const y = Math.sin(ang) * d - 30;
      const sc = 0.7 + Math.random() * 1.1;
      const a = p.animate(
        [
          { transform: `translate(0,-40px) scale(${sc})`, opacity: 1 },
          { transform: `translate(${x}px,${y}px) scale(${sc})`, opacity: 1, offset: 0.7 },
          { transform: `translate(${x * 1.1}px,${y * 1.1 + 30}px) scale(0)`, opacity: 0 },
        ],
        { duration: 600 + Math.random() * 400, easing: EASE.cubicOut, fill: 'forwards' },
      );
      a.onfinish = () => p.remove();
    }
  }

  /** coins jump out of the chest towards the counter */
  function flyCoins(layer: HTMLElement, counter: HTMLElement, cy: number): void {
    const host = root?.getBoundingClientRect();
    const cr = counter.getBoundingClientRect();
    const k = host && host.width ? host.width / 720 : 1;
    const ty = host ? (cr.top + cr.height / 2 - host.top) / k - cy : 150;
    for (let i = 0; i < 9; i++) {
      const cv = iconCanvas(layer, 36, 36, (g) => drawCoin(g.phaser, 18, 18, 14), 'ok-c-fly');
      cv.style.left = '-18px';
      cv.style.top = '-18px';
      const x = (Math.random() - 0.5) * 300;
      const a = cv.animate(
        [
          { transform: 'translate(0,-40px) scale(.5)' },
          { transform: `translate(${x}px,${-150 - Math.random() * 90}px) scale(1)`, offset: 0.45 },
          { transform: `translate(${x * 0.15 - 60}px,${ty}px) scale(.7)`, opacity: 0.2 },
        ],
        { duration: 650, delay: i * 45, easing: EASE.sine, fill: 'both' },
      );
      a.onfinish = () => cv.remove();
    }
  }

  /** a new weapon (or the celestial look): the full-screen reveal, then `next` */
  function reveal(r: HTMLElement, id: Reveal, animate: boolean, next: () => void): void {
    const cel = id === 'celestial';
    const tint = cel ? CELESTIAL_TINT : WEAPON_TINT[id];
    const m = el('div', 'ok-c-rev', r);
    m.dataset.testid = 'chest-reveal';
    m.dataset.reveal = id;
    const sc = el('div', 'ok-c-scrim', m);
    sc.dataset.ui = '1';
    sc.addEventListener('pointerdown', (e) => e.stopPropagation());
    sc.addEventListener('pointerup', (e) => e.stopPropagation());
    const { top, bot } = frame();
    const oy = Math.round(top + (bot - top) * 0.42);
    const p = el('div', 'ok-c-p', m);
    p.style.left = `${CX}px`;
    p.style.top = `${oy}px`;
    const rays = el('div', 'ok-c-rays', p);
    rays.style.cssText += ';left:-520px;top:-520px;width:1040px;height:1040px';
    rays.style.background = `repeating-conic-gradient(from 0deg,${rgba(mix(tint, 0xffffff, 0.35), 0.6)} 0deg 8deg,transparent 8deg 20deg)`;
    const glow = el('div', 'ok-c-glow', p);
    glow.style.cssText += ';left:-260px;top:-260px;width:520px;height:520px';
    glow.style.background = `radial-gradient(circle,${rgba(0xffffff, 0.8)} 0%,${rgba(tint, 0.5)} 40%,transparent 70%)`;
    // the new weapon hangs on a tournament banner
    const orb = el('div', 'ok-c-orb', p);
    const rod = el('div', 'ok-c-rod', p);
    if (cel) {
      // the weapon in hand, starlit
      const sel = ui.game.save.data.arsenal.selected;
      iconCanvas(orb, 300, 300, (g) => {
        drawWeaponIcon(g, sel, 150, 150, 1.75, { level: ui.game.save.data.arsenal.weapons[sel].level });
        drawStars(g, 150, 150);
      });
    } else iconCanvas(orb, 300, 300, (g) => drawWeaponIcon(g, id, 150, 150, 1.75, { level: 1 }));
    const h = el('div', 'ok-c-h', m);
    h.style.top = `${oy - 318}px`;
    fitText(h, t(cel ? 'chest.newLook' : 'chest.newWeapon'), 64, 640);
    const name = el('div', 'ok-c-nm', m);
    name.style.top = `${oy + 214}px`;
    fitText(name, t(cel ? 'chest.celestial' : `weapon.${id}`), 56, 640);
    const desc = el('div', 'ok-c-desc', m);
    desc.style.top = `${oy + 286}px`;
    desc.textContent = t(cel ? 'chest.celestialDesc' : `weapon.desc.${id}`);
    const ok = button(m, CX, Math.min(bot - 110, oy + 446), t('chest.great'), ui.unlock, () => {
      ui.audio.play('tap');
      m.remove();
      next();
    }, { width: 380, height: 104, fontSize: 42 });
    ok.el.dataset.testid = 'chest-reveal-ok';
    if (!animate) return;
    ui.audio.playPreset(SFX.fanfare);
    ui.audio.play('win');
    sc.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
    rays.animate([{ transform: 'scale(.2) rotate(-40deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: EASE.cubicOut });
    glow.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.4)', opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 800, easing: EASE.cubicOut });
    rod.animate([{ transform: 'translateY(-700px)' }, { transform: 'translateY(8px)', offset: 0.8 }, { transform: 'none' }], { duration: 340, easing: EASE.cubicOut, fill: 'backwards' });
    unfurl(orb, 330, 420);
    sway(orb, 5200, 0.6);
    h.animate([{ transform: 'scale(2.2)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: 650, easing: EASE.backOut, fill: 'backwards' });
    name.animate([{ transform: 'translateY(30px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: 850, easing: EASE.backOut, fill: 'backwards' });
    desc.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 1000, fill: 'backwards' });
    ok.el.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: 1150, easing: EASE.backOut, fill: 'backwards' });
    sparks(p, 24, 330, tint);
  }

  /** "Next chest (n)" + "Later" while the line has more, else "Collect" */
  function buttons(r: HTMLElement, y: number): void {
    if (root !== r) return;
    const p = play;
    const left = p?.more ? p.more.left(ui.game.save.data) : 0;
    const calm = calmMotion();
    const made: HTMLElement[] = [];
    if (left > 0 && p?.more) {
      const more = p.more;
      const later = button(r, CX - 170, y, t('chest.later'), ui.unlock, () => {
        ui.audio.play('tap');
        finish();
      }, { width: 300, height: 104, fontSize: 38, variant: 'secondary' });
      later.el.dataset.testid = 'chest-later';
      const nx = button(r, CX + 160, y, t('chest.next', { n: left }), ui.unlock, () => {
        ui.audio.play('tap');
        const o = apply(more.take);
        if (o) show(o, true);
        else finish();
      }, { width: 320, height: 104, fontSize: 38 });
      nx.el.dataset.testid = 'chest-next';
      made.push(later.el, nx.el);
    } else {
      const ok = button(r, CX, y, t('chest.collect'), ui.unlock, () => {
        ui.audio.play('tap');
        finish();
      }, { width: 420, height: 104, fontSize: 42 });
      ok.el.dataset.testid = 'chest-collect';
      made.push(ok.el);
    }
    if (!calm) made.forEach((b, i) => b.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: i * 70, easing: EASE.backOut, fill: 'backwards' }));
  }

  return {
    get shown() {
      return root !== null;
    },
    play(p) {
      if (root) return false;
      const before = powerOf(ui.game.save.data);
      feats = [];
      const o = apply(p.take);
      if (!o) return false;
      play = p;
      power = before;
      show(o, true);
      return true;
    },
    close,
    reveals(done) {
      if (root || ui.game.save.data.arsenal.reveals.length === 0) return false;
      stop();
      const r = el('div', 'ok-c', parent);
      if (calmMotion()) r.classList.add('ok-c-calm');
      r.dataset.testid = 'reveal-screen';
      root = r;
      play = done ? { take: () => null, done: () => done() } : null;
      power = powerOf(ui.game.save.data);
      feats = [];
      revealOwed(r, !calmMotion(), finish);
      return true;
    },
  };
}

/** the celestial look's colour (the reveal's light and orb) */
const CELESTIAL_TINT = 0x6f7dff;

/** a few four-point stars over the celestial reveal's weapon */
function drawStars(g: Gfx, cx: number, cy: number): void {
  const c = g.ctx;
  const stars: [number, number, number][] = [
    [-92, -70, 22],
    [88, -84, 16],
    [100, 60, 24],
    [-78, 86, 14],
    [8, -112, 12],
  ];
  c.save();
  for (const [x, y, r] of stars) {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const d = i % 2 === 0 ? r : r * 0.32;
      c.lineTo(cx + x + Math.cos(a) * d, cy + y + Math.sin(a) * d);
    }
    c.closePath();
    c.fillStyle = '#fff6c8';
    c.strokeStyle = css(INK);
    c.lineWidth = 4;
    c.stroke();
    c.fill();
  }
  c.restore();
}

// ---------------------------------------------------------------------------- drawings

/** The big chest's body (drawChestIcon's design, below the lid seam); `open`: the inside shows, glowing. */
function drawChestBody(g: Gfx, kind: ChestKind, open: boolean): void {
  const k = CHEST_LOOK[kind];
  g.at(OX, OY, S, S, 0, () => {
    if (open) {
      // the back wall, the glowing inside and a few coins peeking over the rim
      g.fillStyle(INK, 1).fillRoundedRect(-40, -22, 80, 28, 10);
      g.fillStyle(mix(k.body, INK, 0.5), 1).fillRoundedRect(-35, -18, 70, 20, 6);
      g.fillStyle(0xffd86b, 0.9).fillRoundedRect(-31, -12, 62, 12, 5);
      g.fillStyle(0xfff6d0, 0.95).fillRoundedRect(-24, -10, 48, 6, 3);
      drawCoin(g.phaser, -16, -9, 6);
      drawCoin(g.phaser, 15, -10, 5.5);
      drawCoin(g.phaser, 2, -12, 6.5);
    }
    g.fillStyle(INK, 1).fillRoundedRect(-40, -6, 80, 38, 12).fillRect(-40, -6, 80, 12);
    g.fillStyle(k.body, 1).fillRoundedRect(-35, -1, 70, 28, 7);
    g.fillStyle(0xffffff, 0.16).fillRoundedRect(-31, 1, 62, 5, 2);
    g.fillStyle(k.band, 1).fillRect(-25, -1, 9, 28).fillRect(16, -1, 9, 28);
    g.fillStyle(INK, 1).fillRect(-38, -6, 76, 5);
    // the lock hangs on the front
    g.fillStyle(INK, 1).fillRoundedRect(-11, -8, 22, 22, 6);
    g.fillStyle(k.lock, 1).fillRoundedRect(-8, -5, 16, 16, 4);
    g.fillStyle(INK, 1).fillCircle(0, 1, 3).fillRect(-1.5, 2, 3, 6);
  });
}

/** The big chest's lid (above the seam). */
function drawChestLid(g: Gfx, kind: ChestKind): void {
  const k = CHEST_LOOK[kind];
  g.at(OX, OY, S, S, 0, () => {
    g.fillStyle(INK, 1).fillRoundedRect(-40, -30, 80, 26, 12).fillRect(-40, -16, 80, 12);
    g.fillStyle(k.lid, 1).fillRoundedRect(-35, -26, 70, 20, 10);
    g.fillStyle(0xffffff, 0.3).fillRoundedRect(-30, -23, 40, 6, 3);
    g.fillStyle(k.band, 1).fillRect(-25, -26, 9, 20).fillRect(16, -26, 9, 20);
    if (kind === 'boss') {
      g.fillStyle(INK, 1).fillTriangle(-34, -22, -20, -26, -34, -42).fillTriangle(34, -22, 20, -26, 34, -42);
      g.fillStyle(PALETTE.cream, 1).fillTriangle(-31, -25, -23, -27, -31, -36).fillTriangle(31, -25, 23, -27, 31, -36);
    }
    if (kind === 'gold') g.fillStyle(0xffffff, 0.85).fillCircle(26, -18, 3);
  });
}
