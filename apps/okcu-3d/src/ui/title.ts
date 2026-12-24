/**
 * The Home tab of the 3D build's main menu, over the live 3D scene (the tab shell around it, with
 * the top bar, the side buttons and the tab bar, is shell.ts).
 *
 * Two states:
 * - menu:  the game's name on a tournament banner hung from a pole (its O is a target with an arrow
 *          in it), the signpost at the bottom: the chapter board (or the daily's) with the
 *          recommended power, and PLAY in gold leaf hanging under it. The Privacy link (the policy
 *          page in the system browser) sits at the left edge beside PLAY, Rate at the right one.
 * - ready: PLAY swept the menu away (the shell hides too); only the "pull back & let go" hint,
 *          the menu button and the sound button are left, so the whole field is free for the
 *          first shot.
 * The first shot starts the run from either state (dragging on the open sky works in the menu
 * too), exactly as before; the result screen's Replay comes straight back in the ready state.
 * A mode world (Blitz, Boss Rush, started from the Events tab) is always in the ready state: its
 * name and rule stand under the hint, and the menu button leaves the mode (back to the Events tab).
 *
 * Everything lives in the HUD's logical 720 × 1280 layer; the parts follow the real screen edges
 * and safe areas (`Ui.view`), so tall phones put the extra height in the middle.
 */
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import { powerOf } from '@sim/arsenal';
import { CHAPTERS, RECOMMENDED_POWER } from '@sim/chapters';
import { dailyChallenge, liveStreak } from '@sim/progress';
import type { World } from '@sim/world';
import { externalLink, storeReviewUrl } from '@oyun/core/pure';
import { calmMotion, EASE, el, fitText, iconCanvas, Label, pressable, roundButton, TAB_BAR_H } from './dom';
import { dayName, num } from './fmt';
import type { Gfx } from './gfx';
import { svgIcon } from './icons';
import { cloudSweep, shineLoop, sway, unfurl } from './juice';
import { duelEmblem } from './duel';
import { arrowSvg, injectKit, ropes, targetSvg } from './kit';
import { PRIVACY_URL } from './online';
import { todayKey } from './save';
import type { Ui } from './screens';
import { BOARD_BG, boardShadow, CARVED, CLOTH_BG, CREAM, CREAM_DIM, GOLD_TEXT, GOOD, HEM, LEAF_TEXT, OAK_BG, SLOT_BG, SLOT_SHADOW, WALNUT_BG } from './theme';

const CX = 360;
const INK = PALETTE.ink;

export interface TitleScreen {
  readonly shown: boolean;
  /** the menu was put away with PLAY: the field is clear and waits for the first shot */
  readonly ready: boolean;
  show(w: World): void;
  hide(): void;
  /** the same title laid out again (resize, fonts), without the entrance */
  relayout(): void;
  /** a tap instead of a drag: the hint (or the PLAY button) jumps */
  nudge(): void;
  /** the next show answers a switch made elsewhere (the Events tab's daily): no entrance */
  quiet(): void;
  clear(): void;
}

/** The Home tab's ways out (the other screens are the shell's tabs). */
export interface TitleHooks {
  /** chapter select: the next (1) or previous (-1) chapter reached, wrapping round */
  chapter: (dir: 1 | -1) => void;
  /** the menu button on a mode's ready screen: leave the mode (the menu comes back on the Events tab) */
  leaveMode: () => void;
  /** the duel's lobby (duel.ts) */
  duel: () => void;
}

/** One colour per world (chapter theme order), for the chapter picker's island and rim. */
// chapters 1-9, then endless (index 9)
const WORLD_TINT = [0x6fdc4f, 0x9fe8ff, 0xffb24a, 0x8f7bff, 0xff6b3a, 0xf5e27a, 0x3fd27a, 0xb58bff, 0xe0a85a, 0xff6fb5];

const STYLE = `
.ok-m-part{position:absolute;width:0;height:0}
.ok-m-burger{position:absolute;left:26px;right:26px;height:8px;border-radius:3px;background:${CREAM};box-shadow:0 2px 0 rgba(20,8,4,.7)}
.ok-m-pole{position:absolute;left:-316px;top:-13px;width:632px;height:26px;border-radius:13px;background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-m-pole::before,.ok-m-pole::after{content:'';position:absolute;top:-7px;width:26px;height:40px;border-radius:9px;background:linear-gradient(180deg,#fff0ae,#f3ae2b 60%,#a8660f);box-shadow:0 4px 0 #7c450a}
.ok-m-pole::before{left:-12px}.ok-m-pole::after{right:-12px}
.ok-m-flag{position:absolute;left:-290px;top:4px;width:580px;height:236px;transform-origin:50% 0;filter:drop-shadow(0 12px 10px rgba(8,10,44,.38))}
.ok-m-cloth{position:absolute;inset:0;background:${CLOTH_BG};clip-path:polygon(0 0,100% 0,100% 100%,92% 88%,8% 88%,0 100%)}
.ok-m-hem{position:absolute;left:10px;right:10px;top:12px;bottom:40px;${HEM};outline-offset:0}
.ok-m-logo{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;padding-top:22px;pointer-events:auto;cursor:pointer;touch-action:none;white-space:nowrap}
.ok-m-logo small{font-size:46px;line-height:1;color:${CREAM};letter-spacing:.12em;margin-right:-.12em;${CARVED}}
.ok-m-logo b{display:flex;align-items:center;font-weight:inherit;line-height:1;margin-top:4px}
.ok-m-logo b>span{${LEAF_TEXT}}
.ok-m-o{position:relative;display:inline-block;flex:none}
.ok-m-o>i{position:absolute;left:50%;top:50%;transform-origin:0 50%;transform:translateY(-50%) rotate(38deg)}
.ok-m-post{position:absolute;top:-40px;width:26px;height:420px;border-radius:6px 6px 0 0;background:var(--grain),linear-gradient(90deg,#8a5932,#5b371d 55%,#2b160a);box-shadow:0 0 0 1px rgba(20,8,4,.6),6px 0 12px rgba(8,6,30,.3)}
.ok-m-card{position:absolute;left:-324px;top:-70px;width:648px;height:142px;border-radius:16px;display:flex;align-items:center;gap:4px;padding:0 18px;background:${BOARD_BG};box-shadow:${boardShadow(9)}}
.ok-m-arrow{width:74px;height:84px;flex:none;border-radius:13px;display:grid;place-items:center;padding-bottom:3px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-m-mid{flex:1;min-width:0;height:100%;display:flex;align-items:center;justify-content:center;gap:14px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-m-mid .c1{font-size:27px;line-height:1;color:${CREAM_DIM};${CARVED}}
.ok-m-mid .c2{font-size:44px;line-height:1.05;white-space:nowrap;color:${CREAM};${CARVED}}
.ok-m-rec{display:flex;align-items:center;gap:8px;margin-top:5px;font-size:26px;line-height:1;white-space:nowrap;${CARVED}}
.ok-m-rec>i{font-style:normal;padding:3px 10px 5px;border-radius:7px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-m-play{position:absolute;left:-242px;top:-66px;width:366px;height:128px;border-radius:22px;display:flex;align-items:center;justify-content:center;gap:16px;padding:0 24px 5px 10px;font-size:76px;line-height:1;pointer-events:auto;cursor:pointer;touch-action:none;white-space:nowrap}
.ok-m-duel{position:absolute;left:140px;top:-66px;width:208px;height:128px;border-radius:22px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding-bottom:6px;line-height:1;pointer-events:auto;cursor:pointer;touch-action:none;white-space:nowrap}
.ok-m-priv.two{top:-30px;height:58px;gap:1px;font-size:20px}
.ok-m-facts{position:absolute;left:-300px;width:600px;display:flex;justify-content:center;gap:8px}
.ok-m-facts>span{padding:7px 12px 9px;border-radius:9px;background:${WALNUT_BG};box-shadow:${boardShadow(4)};font-size:24px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-m-daily{flex-direction:column;justify-content:center;gap:8px}
.ok-m-daily>*{white-space:nowrap;line-height:1;${CARVED}}
.ok-m-priv{position:absolute;left:-50px;top:-40px;width:100px;height:82px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;border-radius:10px;background:${WALNUT_BG};box-shadow:${boardShadow(4)};pointer-events:auto;touch-action:none;font-size:22px;line-height:1;color:${CREAM};text-decoration:none;white-space:nowrap;${CARVED}}
`;

let styled = false;
function injectTitleStyle(): void {
  if (styled) return;
  styled = true;
  injectKit();
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

type Mode = 'menu' | 'ready';

export function createTitle(ui: Ui, parent: HTMLElement, hooks: TitleHooks): TitleScreen {
  injectTitleStyle();
  const calm = calmMotion();
  let root: HTMLElement | null = null;
  let menuG: HTMLElement | null = null;
  let readyG: HTMLElement | null = null;
  let world: World | null = null;
  let mode: Mode = 'menu';
  /** this build skips the entrance (a chapter switch, a relayout) */
  let soft = false;
  /** a show before this time (performance.now) is the answer to our own chapter / daily switch */
  let softUntil = 0;
  let labels: Label[] = [];
  let hint: Label | null = null;
  let pulse: Animation | null = null;
  let playFace: HTMLElement | null = null;
  let intervals: number[] = [];
  let swapTimer = 0;
  /** the chapter picker was just turned this way: the next build slides the card's content in from there */
  let turned: 1 | -1 | 0 = 0;

  function drop(): void {
    for (const i of intervals) window.clearInterval(i);
    intervals = [];
    window.clearTimeout(swapTimer);
    for (const l of labels) l.destroy();
    labels = [];
    hint = null;
    pulse = null;
    playFace = null;
    root?.remove();
    root = menuG = readyG = null;
  }

  const L = (l: Label): Label => {
    labels.push(l);
    return l;
  };

  const tap = (fn: () => void) => () => {
    ui.audio.play('tap');
    fn();
  };

  /** a moving part of a state: entered from / left towards `away` (a CSS transform) */
  function part(g: HTMLElement, x: number, y: number, away: string, delay: number): HTMLElement {
    const p = el('div', 'ok-m-part', g);
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.dataset.away = away;
    p.dataset.delay = String(delay);
    return p;
  }

  function enter(g: HTMLElement, base = 0): void {
    for (const p of Array.from(g.children) as HTMLElement[]) {
      const away = p.dataset.away;
      if (!away) continue;
      p.animate([{ transform: away, opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: base + Number(p.dataset.delay ?? 0), duration: 300, easing: 'cubic-bezier(.25,1.25,.45,1)', fill: 'backwards' });
    }
  }

  function leave(g: HTMLElement): void {
    for (const p of Array.from(g.children) as HTMLElement[]) {
      const away = p.dataset.away;
      if (!away) continue;
      p.animate([{ transform: 'none', opacity: 1 }, { transform: away, opacity: 0 }], { duration: 220, easing: EASE.cubicIn, fill: 'forwards' });
    }
  }

  function settle(g: HTMLElement, on: boolean): void {
    g.style.visibility = on ? '' : 'hidden';
    if (!on) return;
    for (const p of Array.from(g.children) as HTMLElement[]) for (const a of p.getAnimations()) a.cancel();
  }

  const startPulse = (): void => {
    if (!hint) return;
    pulse = hint.el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }], { duration: 520, direction: 'alternate', iterations: Infinity, easing: EASE.sine });
  };

  function setMode(next: Mode): void {
    if (!menuG || !readyG || next === mode) return;
    mode = next;
    window.clearTimeout(swapTimer);
    const out = next === 'ready' ? menuG : readyG;
    const inn = next === 'ready' ? readyG : menuG;
    leave(out);
    settle(inn, true);
    enter(inn, next === 'ready' ? 140 : 60);
    swapTimer = window.setTimeout(() => settle(out, false), 230);
  }

  // ---------------------------------------------------------------- build

  function build(w: World): void {
    const t = ui.t;
    const game = ui.game;
    const save = game.save.data;
    const daily = game.daily;
    const view = ui.view?.() ?? { top: 0, bottom: 1280 };
    const top = Math.max(-400, view.top);
    const bot = Math.min(1680, view.bottom);
    root = el('div', 'ok-group', parent);
    menuG = el('div', 'ok-group', root);
    readyG = el('div', 'ok-group', root);
    const on = (m: Mode) => () => mode === m && root !== null;
    if (calm) root.classList.add('ok-calm');
    const chapter = Math.min(CHAPTERS, game.chapter);
    const played = game.mode;
    const dare = game.challenge;
    const where = dare ? t('dare.name') : played ? t('mode.where', { m: t(`mode.${played}`), a: t('mode.arena') }) : daily ? t('title.dailyOn', { d: dayName(todayKey()) }) : chapter >= CHAPTERS ? t(`chapter.${CHAPTERS}`) : t('title.where', { n: chapter + 1, c: t(`chapter.${chapter}`) });

    // ---- the banner: the first word small, the name big in gold leaf, its first O a target
    const lang = document.documentElement.lang || 'tr';
    const poleY = top + 172;
    const BH = 236;
    const logoP = part(menuG, CX, poleY, 'translateY(-420px)', 0);
    ropes(logoP, -290, 580, -4, 900);
    el('div', 'ok-m-pole', logoP);
    const flag = el('div', 'ok-m-flag', logoP);
    el('div', 'ok-m-hem', el('div', 'ok-m-cloth', flag));
    const logo = el('div', 'ok-m-logo', flag);
    const name = t('title.name').toLocaleUpperCase(lang);
    const cut = name.indexOf(' ');
    const words = cut > 0 ? [name.slice(0, cut), name.slice(cut + 1)] : [name];
    const bull = words[words.length - 1]!.includes('O') ? words.length - 1 : 0;
    let arrow: HTMLElement | null = null;
    const letters = (host: HTMLElement, word: string, size: number, hit: boolean): void => {
      host.style.fontSize = `${size}px`;
      const at = hit ? word.indexOf('O') : -1;
      if (at < 0) {
        el('span', '', host).textContent = word;
        return;
      }
      if (at > 0) el('span', '', host).textContent = word.slice(0, at);
      const o = el('span', 'ok-m-o', host);
      const d = Math.round(size * 0.8);
      o.style.cssText = `width:${d}px;height:${d}px;margin:0 ${Math.round(size * 0.03)}px;background:none;filter:drop-shadow(0 4px 0 rgba(10,8,40,.5))`;
      o.innerHTML = targetSvg(d);
      arrow = el('i', '', o);
      arrow.innerHTML = arrowSvg(Math.round(size * 0.92));
      if (at + 1 < word.length) el('span', '', host).textContent = word.slice(at + 1);
    };
    if (words.length > 1) {
      const small = el('small', '', logo);
      small.style.cssText = 'display:flex;align-items:center';
      letters(small, words[0]!, bull === 0 ? 62 : 48, bull === 0);
    }
    const big = el('b', '', logo);
    letters(big, words[words.length - 1]!, 128, bull === words.length - 1);
    const wide = big.scrollWidth;
    if (wide > 520) big.style.zoom = String(520 / wide);
    const hit = arrow as HTMLElement | null;
    const twang = (): void => {
      hit?.animate([{ transform: 'translateY(-50%) rotate(38deg) translateX(260px)', opacity: 0 }, { transform: 'translateY(-50%) rotate(38deg)', opacity: 1, offset: 0.3 }, { transform: 'translateY(-50%) rotate(44deg)', offset: 0.42 }, { transform: 'translateY(-50%) rotate(34deg)', offset: 0.56 }, { transform: 'translateY(-50%) rotate(40deg)', offset: 0.74 }, { transform: 'translateY(-50%) rotate(38deg)' }], { duration: 520, easing: 'ease-out' });
    };
    if (!soft && mode === 'menu') unfurl(flag, 170, 380);
    sway(flag, 6200, 0.6);
    if (!calm && !soft && mode === 'menu') window.setTimeout(twang, 620);
    // a tap on the banner: another arrow
    pressable(logo, on('menu'), ui.unlock, () => {
      ui.audio.playPreset(SFX.thock, { volume: 0.6 });
      if (!calm) twang();
    });

    // ---- the start deck at the bottom, in the thumb's reach: the chapter card (or the daily card)
    // right over PLAY, which sits on the tab bar; the sky and the archer stay clear between
    const playY = bot - TAB_BAR_H - 92;
    const cardY = playY - 172;
    const infoY = poleY + BH + 2;
    // the signpost both boards hang on, standing behind the tab beam
    const postP = part(menuG, CX, cardY, 'translateY(460px)', 60);
    for (const x of [-276, 250]) el('div', 'ok-m-post', postP).style.left = `${x}px`;
    if (daily) {
      const ch = dailyChallenge(todayKey());
      const dP = part(menuG, CX, cardY, 'translateY(420px)', 60);
      const box = el('div', 'ok-m-card ok-m-daily', dP);
      const line = (text: string, size: number, color: string): void => {
        const e = el('div', '', box);
        e.style.color = color;
        fitText(e, text, size, 580);
      };
      line(t('title.dailyOn', { d: dayName(todayKey()) }), 42, GOLD_TEXT);
      line(t('title.dailyGoal', { n: ch.goal, m: t(`mod.${ch.mod}`) }), 31, CREAM);
      line(t('title.dailyInfo'), 26, CREAM_DIM);
      const st = liveStreak(save, todayKey());
      if (st > 0) {
        const f = el('div', 'ok-m-facts', part(menuG, CX, infoY, 'translateY(-20px)', 200));
        el('span', '', f).textContent = t('title.dailyStreak', { n: st });
      }
    } else {
      const tint = WORLD_TINT[chapter] ?? PALETTE.gold;
      const cP = part(menuG, CX, cardY, 'translateY(420px)', 60);
      const card = el('div', 'ok-m-card', cP);
      const pick = save.chapter > 0;
      if (pick) {
        const prev = el('div', 'ok-face ok-m-arrow', card);
        prev.innerHTML = svgIcon('left', 40);
        prev.dataset.testid = 'title-chapter-prev';
        prev.setAttribute('aria-label', t('menu.chapterPrev'));
        pressable(prev, on('menu'), ui.unlock, tap(() => switchChapter(-1)));
      }
      const mid = el('div', 'ok-m-mid', card);
      const isle = iconCanvas(mid, 84, 76, (g) => drawIsland(g, 42, 34, chapter, tint));
      if (turned !== 0 && !calm) {
        // a chapter switch: the new world's name slides in the way the picker was turned, its island hops
        mid.animate([{ transform: `translateX(${turned * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: EASE.cubicOut });
        isle.animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-14px) scale(1.15)', offset: 0.4 }, { transform: 'translateY(0) scale(1)' }], { delay: 120, duration: 420, easing: EASE.backOut });
        card.animate([{ transform: 'none' }, { transform: `rotate(${-turned * 1.6}deg)`, offset: 0.3 }, { transform: `rotate(${turned * 0.7}deg)`, offset: 0.65 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      }
      const txts = el('div', '', mid);
      txts.style.minWidth = '0';
      el('div', 'c1', txts).textContent = chapter >= CHAPTERS ? '' : t('title.chapter', { n: chapter + 1 });
      const c2 = el('div', 'c2', txts);
      fitText(c2, t(`chapter.${chapter}`), 44, pick ? 330 : 440);
      // the recommended power: green "easy" when the player's power reaches it, orange "tough" below
      const rec = RECOMMENDED_POWER[chapter];
      if (rec !== undefined) {
        const easy = powerOf(save) >= rec;
        const color = easy ? GOOD : '#ffb45c';
        const row = el('div', 'ok-m-rec', txts);
        row.dataset.testid = 'title-chapter-rec';
        const txt = el('span', '', row);
        fitText(txt, t('shell.recommended', { n: num(rec) }), 26, pick ? 230 : 320);
        const tag = el('i', '', row);
        tag.style.color = color;
        tag.textContent = t(easy ? 'shell.easy' : 'shell.tough');
      }
      if (pick) {
        mid.dataset.testid = 'title-chapter';
        pressable(mid, on('menu'), ui.unlock, tap(() => switchChapter(1)));
        const next = el('div', 'ok-face ok-m-arrow', card);
        next.innerHTML = svgIcon('right', 40);
        next.dataset.testid = 'title-chapter-next';
        next.setAttribute('aria-label', t('menu.chapterNext'));
        pressable(next, on('menu'), ui.unlock, tap(() => switchChapter(1)));
      }
      // the best wave, and the starting hand a later chapter deals
      const facts = [save.best > 0 ? t('title.best', { n: num(save.best) }) : '', w.startChapter > 0 ? t('title.hand', { n: w.cards.length }) : ''].filter(Boolean);
      if (facts.length > 0) {
        const f = el('div', 'ok-m-facts', part(menuG, CX, infoY, 'translateY(-20px)', 200));
        for (const x of facts) el('span', '', f).textContent = x;
      }
    }

    // ---- the privacy policy (App Store 5.1.1, Play user data policy): a plain link the native
    // app hands to the system browser (@oyun/core link.ts); a press on it never draws the bow
    const rateUrl = storeReviewUrl();
    const prP = part(menuG, 58, rateUrl ? playY + 34 : playY, 'translateX(-140px)', 200);
    const priv = externalLink(el('a', `ok-m-priv${rateUrl ? ' two' : ''}`, prP), PRIVACY_URL);
    priv.innerHTML = svgIcon('lock', rateUrl ? 26 : 34);
    fitText(el('span', '', priv), t('core.privacy'), 22, 88);
    priv.dataset.testid = 'title-privacy';
    priv.dataset.ui = '1';
    for (const type of ['pointerdown', 'pointerup'] as const) priv.addEventListener(type, (ev) => ev.stopPropagation());
    priv.addEventListener('pointerdown', () => ui.unlock());
    // iOS store build: "Rate" (the App Store review page) on a plate over it
    if (rateUrl) {
      const rP = part(menuG, 58, playY - 36, 'translateX(-140px)', 200);
      const rate = externalLink(el('a', 'ok-m-priv two', rP), rateUrl);
      rate.innerHTML = svgIcon('star', 26);
      fitText(el('span', '', rate), t('core.rate'), 22, 88);
      rate.dataset.ui = '1';
      for (const type of ['pointerdown', 'pointerup'] as const) rate.addEventListener(type, (ev) => ev.stopPropagation());
    }

    // ---- PLAY: the one big action, sitting on the tab bar
    const pP = part(menuG, CX, playY, 'translateY(420px)', 120);
    ropes(pP, -250, 500, -52, 60);
    ropes(pP, 130, 230, -52, 60);
    const play = el('div', 'ok-face gold ok-m-play', pP);
    shineLoop(play, 4200, 1400);
    play.dataset.testid = 'title-play';
    const label = el('span', '', play);
    const target = el('div', '', play);
    target.style.cssText = 'position:relative;width:104px;height:104px;flex:none;order:-1';
    iconCanvas(target, 104, 104, (g) => drawTarget(g, 52, 52, 46));
    const dart = iconCanvas(target, 104, 104, (g) => drawDart(g, 52, 52));
    dart.style.cssText += ';position:absolute;left:0;top:0';
    fitText(label, t('core.play'), 72, 216);
    playFace = play;
    const thunk = (): void => {
      if (mode !== 'menu') return;
      dart.animate([{ transform: 'translate(-90px, 40px) rotate(-10deg)', opacity: 0 }, { transform: 'translate(-30px, 12px)', opacity: 1, offset: 0.5 }, { transform: 'none', opacity: 1, offset: 0.62 }, { transform: 'rotate(-6deg)', offset: 0.74 }, { transform: 'rotate(3deg)', offset: 0.86 }, { transform: 'none' }], { duration: 760, easing: 'ease-out' });
      target.animate([{ transform: 'none' }, { transform: 'none', offset: 0.6 }, { transform: 'scale(0.9)', offset: 0.68 }, { transform: 'none' }], { duration: 760 });
    };
    if (!calm) intervals.push(window.setInterval(thunk, 3600));
    // ---- the duel beside it: one against one, the computer or a friend on the same phone
    const duel = el('div', 'ok-face red ok-m-duel', pP);
    duel.dataset.testid = 'title-duel';
    duel.innerHTML = duelEmblem(74);
    fitText(el('span', '', duel), t('duel.title'), 42, 180);
    pressable(duel, on('menu'), ui.unlock, tap(hooks.duel));
    pressable(play, on('menu'), ui.unlock, () => {
      ui.audio.playPreset(SFX.whistle, { volume: 0.8 });
      setMode('ready');
    });

    // ---- ready: the menu button, the sound button; the hint over the field
    const mP = part(readyG, 62, top + 62, 'translateX(-140px)', 0);
    const menuBtn = el('div', 'ok-round', mP);
    menuBtn.style.cssText = 'left:-46px;top:-46px;width:92px;height:92px';
    menuBtn.dataset.testid = 'title-menu';
    menuBtn.setAttribute('aria-label', t('core.menu'));
    for (const y of [25, 41, 57]) el('div', 'ok-m-burger', menuBtn).style.top = `${y}px`;
    pressable(menuBtn, on('ready'), ui.unlock, tap(() => (played || dare ? hooks.leaveMode() : setMode('menu'))));
    const hintY = Math.min(Math.max(top + 300, 250), 440);
    const hP = part(readyG, CX, hintY, 'scale(0.4)', 0);
    hint = L(new Label(hP, 0, 0, t('title.drag'), { size: 56, color: PALETTE.white, wrap: 640, stroke: 15 }));
    const sP = part(readyG, CX, hintY + hint.height / 2 + 30, 'translateY(-30px)', 120);
    const sub = L(new Label(sP, 0, 0, where, { size: 34, color: played || dare || daily ? PALETTE.gold : (WORLD_TINT[chapter] ?? PALETTE.cream), stroke: 10 }));
    if (sub.width > 640) sub.setScale(640 / sub.width);
    if (played || dare) {
      // a mode's rule in one line, under its name
      const rP = part(readyG, CX, hintY + hint.height / 2 + 30 + sub.height / 2 + 34, 'translateY(-30px)', 200);
      const rule = L(new Label(rP, 0, 0, dare ? (dare.target === null ? t('dare.make') : t('dare.goal', { n: num(dare.target) })) : t(`mode.tip.${played}`), { size: 28, color: PALETTE.cream, stroke: 8 }));
      if (rule.width > 640) rule.setScale(640 / rule.width);
    }
    // in the menu state the sound button is the shell's (its top bar)
    const sndP = part(readyG, 658, top + 62, 'translateX(140px)', 0);
    const snd = roundButton(sndP, 0, 0, 92, ui.audio.muted ? 'sound-off' : 'sound-on', ui.unlock, () => {
      const muted = ui.audio.toggleMute();
      snd.setIcon(muted ? 'sound-off' : 'sound-on');
      if (!muted) ui.audio.play('pop');
    });
    snd.el.dataset.testid = 'title-sound';
    snd.el.setAttribute('aria-label', t(ui.audio.muted ? 'core.soundOff' : 'core.soundOn'));

    // ---- the state to open in, and the entrance
    settle(menuG, mode === 'menu');
    settle(readyG, mode === 'ready');
    if (mode === 'ready') startPulse();
    if (!soft) enter(mode === 'menu' ? menuG : readyG, 60);
    turned = 0;
  }

  /** a switch that starts a new world at the title: its title comes back as it was, without the entrance */
  function quietly(fn: () => void): void {
    softUntil = performance.now() + 600;
    fn();
  }

  /** the clouds are closing: one island at a time */
  let turning = false;
  function switchChapter(dir: 1 | -1): void {
    if (turning) return;
    turning = true;
    cloudSweep(parent, dir, () => {
      turning = false;
      if (!world || mode !== 'menu') return;
      turned = dir;
      quietly(() => hooks.chapter(dir));
    });
  }

  function show(w: World, keepMode: boolean, quiet: boolean): void {
    drop();
    world = w;
    // (a mode world has no menu state: it is entered from the Events tab, ready to shoot)
    if (ui.game.mode || ui.game.challenge) mode = 'ready';
    else if (!keepMode) mode = ui.game.quick ? 'ready' : 'menu';
    soft = quiet;
    build(w);
    soft = false;
  }

  return {
    get shown() {
      return root !== null;
    },
    get ready() {
      return root !== null && mode === 'ready';
    },
    show(w) {
      // our own chapter / daily switch keeps the menu open and skips the entrance
      const quiet = performance.now() < softUntil;
      softUntil = 0;
      show(w, quiet, quiet);
    },
    relayout() {
      if (root && world) show(world, true, true);
    },
    quiet() {
      softUntil = performance.now() + 600;
    },
    hide() {
      const r = root;
      if (!r) return;
      for (const i of intervals) window.clearInterval(i);
      intervals = [];
      window.clearTimeout(swapTimer);
      const gone = labels;
      labels = [];
      hint = null;
      playFace = null;
      root = menuG = readyG = null;
      r.style.pointerEvents = 'none';
      for (const e of Array.from(r.querySelectorAll<HTMLElement>('[data-ui]'))) e.removeAttribute('data-ui');
      const a = r.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-60px)' }], { duration: 260, easing: EASE.cubicIn, fill: 'forwards' });
      a.onfinish = () => {
        for (const l of gone) l.destroy();
        r.remove();
      };
    },
    nudge() {
      if (mode === 'menu' && playFace) {
        playFace.animate([{ transform: 'scale(1.12) rotate(-3deg)' }, { transform: 'scale(0.96) rotate(2deg)', offset: 0.5 }, { transform: 'none' }], { duration: 420, easing: EASE.backOut });
        return;
      }
      if (!hint) return;
      pulse?.cancel();
      const a = hint.el.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 420, easing: EASE.backOut });
      a.onfinish = startPulse;
    },
    clear: drop,
  };
}

// ---------------------------------------------------------------------------- drawings

/** A floating island in a world's colour (the chapter picker's emblem). */
function drawIsland(g: Gfx, x: number, y: number, chapter: number, tint: number): void {
  g.fillStyle(INK, 1).fillTriangle(x - 34, y - 2, x + 34, y - 2, x + 4, y + 40);
  g.fillStyle(PALETTE.rock, 1).fillTriangle(x - 28, y + 1, x + 28, y + 1, x + 3, y + 34);
  g.fillStyle(PALETTE.rockDark, 1).fillTriangle(x + 3, y + 1, x + 28, y + 1, x + 3, y + 34);
  g.fillStyle(INK, 1).fillRoundedRect(x - 38, y - 14, 76, 22, 10);
  g.fillStyle(tint, 1).fillRoundedRect(x - 34, y - 11, 68, 16, 8);
  g.fillStyle(0xffffff, 0.35).fillRoundedRect(x - 28, y - 9, 30, 5, 3);
  // a little flag on the islands reached; a lantern by night; an ember on the lava
  g.lineStyle(4, INK, 1).lineBetween(x + 14, y - 12, x + 14, y - 34);
  g.fillStyle(chapter === 3 ? PALETTE.lantern : chapter === 4 ? PALETTE.fire : PALETTE.fletch, 1).fillTriangle(x + 16, y - 34, x + 32, y - 28, x + 16, y - 22);
}

/** The PLAY button's archery target. */
export function drawTarget(g: Gfx, x: number, y: number, r: number): void {
  g.fillStyle(INK, 1).fillCircle(x, y + 3, r + 4);
  const rings = [0xffffff, PALETTE.danger, 0xffffff, PALETTE.danger, PALETTE.gold];
  rings.forEach((c, i) => g.fillStyle(c, 1).fillCircle(x, y, r * (1 - i * 0.19)));
  g.lineStyle(3, INK, 0.35).strokeCircle(x, y, r * 0.62);
  g.fillStyle(0xffffff, 0.35).fillEllipse(x - r * 0.35, y - r * 0.45, r * 0.6, r * 0.28);
}

/** The arrow that keeps landing in the target's gold (drawn stuck, pointing in from the lower left). */
function drawDart(g: Gfx, x: number, y: number): void {
  const ex = x - 44;
  const ey = y + 30;
  g.lineStyle(8, INK, 1).lineBetween(x, y, ex, ey);
  g.lineStyle(4, PALETTE.shaftLight, 1).lineBetween(x, y, ex, ey);
  g.fillStyle(INK, 1).fillTriangle(ex - 4, ey - 12, ex + 10, ey + 2, ex - 14, ey + 10);
  g.fillStyle(PALETTE.fletch, 1).fillTriangle(ex - 2, ey - 8, ex + 6, ey + 1, ex - 10, ey + 6);
}
