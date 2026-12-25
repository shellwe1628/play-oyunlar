/**
 * The arena match on screen, sideways: a layer 720 px high and as wide as the phone (`Field`). From
 * the top: a plate for each side with its name, health and rage, the shot clock and the wind between
 * them; at the bottom, while this phone plays, the walk buttons, the angle dial and the power gauge
 * with the last shot's mark, and the turn's power-ups with the energy they cost. Pulling back
 * anywhere on the field aims. It only reads the stage (sim/arenaplay.ts) and calls the hooks.
 */
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import { ARENA, canUse, costOf, ENERGY, fly, powersOf, RAGE, walkRange, type PowerId, type ShotAction, type Side } from '@sim/arena';
import { arenaAim, arenaMine, arenaWalk, ownMrad } from '@sim/arenaplay';
import { PT } from '@sim/ragdoll';
import type { Archer, GameEvent, World } from '@sim/world';
import { DEV_SAFE } from '../../dev';
import { button, calmMotion, EASE, el, fitText, FONT, pressable } from '../dom';
import { css } from '../gfx';
import { svgIcon } from '../icons';
import { confetti, countTo, pop, sparkle, sunburst } from '../juice';
import type { Ui } from '../screens';
import { boardShadow, CARVED, CLOTH_BG, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, HEM, OAK_BG, ON_GOLD, RED_CLOTH_BG, SLOT_BG, SLOT_SHADOW, WALNUT_BG } from '../theme';
import { powerSvg, smallSvg, TINT } from './icons';

const H = 720;
/** a pull this long (px of the layer) is a full draw; shorter than DEAD it is taken back */
const DEAD = 26;
const FULL = 330;
/** px a second while a walk button is held */
const STRIDE = 95;
const SIDE = [RED_CLOTH_BG, CLOTH_BG] as const;
const INK = ['#e5485a', '#5b8cf4'] as const;

const STYLE = `
.ok-wide{position:absolute;left:0;top:0;height:${H}px;transform-origin:0 0;font-family:${FONT};font-weight:800;color:${CREAM};line-height:1.15;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;pointer-events:none}
.ok-wide *{box-sizing:border-box}
.ok-a-pen{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.ok-a-side{position:absolute;top:18px;width:430px;transition:filter .2s}
.ok-a-side.dim{filter:brightness(.74) saturate(.85)}
.ok-a-name{position:absolute;left:14px;top:0;height:48px;padding:0 26px 3px 18px;display:flex;align-items:center;gap:12px;line-height:1;white-space:nowrap;clip-path:polygon(0 0,100% 0,calc(100% - 16px) 50%,100% 100%,0 100%);${CARVED}}
.ok-a-side.r .ok-a-name{left:auto;right:14px;flex-direction:row-reverse;padding:0 18px 3px 26px;clip-path:polygon(0 0,100% 0,100% 100%,0 100%,16px 50%)}
.ok-a-you{padding:4px 11px 6px;border-radius:7px;font-size:24px;line-height:1;background:${GOLD_BG};color:${ON_GOLD};text-shadow:none}
.ok-a-bar{position:absolute;left:0;top:44px;width:430px;height:58px;border-radius:13px;background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-a-hp{position:absolute;left:9px;right:9px;top:8px;height:28px;border-radius:7px;overflow:hidden;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-a-hp>i,.ok-a-rage>i{position:absolute;left:0;top:0;bottom:0;border-radius:inherit}
.ok-a-side.r .ok-a-hp>i,.ok-a-side.r .ok-a-rage>i{left:auto;right:0}
.ok-a-hp>.lost{background:#ffe9b0;transition:width .55s .25s}
.ok-a-hp>.hp{background:linear-gradient(180deg,#ff8d85,#dc3444 55%,#a51c2f);transition:width .16s}
.ok-a-side.r .ok-a-hp>.hp{background:linear-gradient(180deg,#8db4ff,#3f74e8 55%,#2a4fb4)}
.ok-a-hp>b{position:absolute;left:12px;top:-1px;font-size:25px;line-height:28px;${CARVED}}
.ok-a-side.r .ok-a-hp>b{left:auto;right:12px}
.ok-a-rage{position:absolute;left:9px;right:9px;top:40px;height:10px;border-radius:5px;overflow:hidden;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-a-rage>i{background:linear-gradient(180deg,#fff0a0,#ffb42e);transition:width .3s}
.ok-a-side.full .ok-a-rage>i{animation:okaFull .7s ease-in-out infinite alternate}
@keyframes okaFull{from{filter:brightness(1)}to{filter:brightness(1.5)}}
.ok-a-tags{position:absolute;left:12px;top:112px;display:flex;gap:8px}
.ok-a-side.r .ok-a-tags{left:auto;right:12px;flex-direction:row-reverse}
.ok-a-tags>i{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;border:3px solid ${CREAM}}
.ok-a-mid{position:absolute;top:14px;width:240px;height:150px}
.ok-a-clock{position:absolute;left:72px;top:0;width:96px;height:96px;border-radius:50%;background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-a-clock>i{position:absolute;inset:8px;border-radius:50%}
.ok-a-clock>b{position:absolute;inset:17px;border-radius:50%;display:flex;align-items:center;justify-content:center;padding-bottom:4px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};font-size:42px;line-height:1;${CARVED}}
.ok-a-clock.hot>b{color:#ff8a80}
.ok-a-wind{position:absolute;left:30px;top:102px;width:180px;height:46px;border-radius:10px;background:${WALNUT_BG};box-shadow:${boardShadow(4)};display:flex;align-items:center;justify-content:center;gap:10px;font-size:31px;line-height:1;${CARVED}}
.ok-a-wind>span{display:flex;gap:1px}
.ok-a-wind>span>i{width:15px;height:20px;background:#a9d4ff;clip-path:polygon(0 0,45% 0,100% 50%,45% 100%,0 100%,55% 50%);opacity:.22}
.ok-a-wind>span>i.on{opacity:1}
.ok-a-wind.l>span{transform:scaleX(-1)}
.ok-a-wind>b{min-width:52px;text-align:center}
.ok-a-tray{position:absolute;left:0;right:0;bottom:0;height:200px;transition:transform .26s cubic-bezier(.3,.9,.3,1),opacity .2s}
.ok-a-tray.away{transform:translateY(230px);opacity:0}
.ok-a-tray.away *{pointer-events:none!important}
.ok-a-walk{position:absolute;bottom:26px;width:100px;height:96px;border-radius:18px;display:grid;place-items:center;padding-bottom:3px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-a-steps{position:absolute;bottom:136px;width:212px;height:16px;border-radius:8px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-a-steps>i{position:absolute;top:-6px;width:12px;height:28px;margin-left:-6px;border-radius:5px;background:${GOLD_BG};box-shadow:0 2px 3px rgba(0,0,0,.5)}
.ok-a-gauge{position:absolute;bottom:26px;height:112px;border-radius:16px;background:${OAK_BG};box-shadow:${boardShadow(6)}}
.ok-a-dial{position:absolute;left:14px;top:8px;width:142px;height:96px}
.ok-a-dial>b{position:absolute;right:2px;top:2px;font-size:32px;line-height:1;${CARVED}}
.ok-a-power{position:absolute;left:168px;right:18px;top:40px;height:40px;border-radius:9px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};overflow:hidden}
.ok-a-power>i{position:absolute;left:0;top:0;bottom:0;width:100%;background:linear-gradient(90deg,#7ccf72,#ffd75c 45%,#ff9a3a 72%,#e23b3b);clip-path:inset(0 100% 0 0)}
.ok-a-power>u{position:absolute;top:0;bottom:0;width:2px;background:rgba(255,243,214,.35)}
.ok-a-mark{position:absolute;top:16px;width:22px;height:24px;margin-left:-11px;background:${GOLD_TEXT};clip-path:polygon(0 0,100% 0,100% 45%,50% 100%,0 45%);filter:drop-shadow(0 2px 1px rgba(0,0,0,.6))}
.ok-a-num{position:absolute;right:20px;top:6px;font-size:29px;line-height:1;${CARVED}}
.ok-a-pows{position:absolute;bottom:22px;display:flex;gap:12px;flex-direction:row-reverse}
.ok-a-pow{position:relative;width:102px;height:102px;border-radius:26px;display:grid;place-items:center;color:${CREAM};pointer-events:auto;cursor:pointer;touch-action:none;transition:transform .13s,filter .15s;filter:drop-shadow(0 7px 0 rgba(28,12,6,.9)) drop-shadow(0 9px 6px rgba(8,6,30,.35))}
.ok-a-pow>i{position:absolute;inset:0;border-radius:26px;box-shadow:inset 0 0 0 4px rgba(255,236,190,.72),inset 0 0 0 7px rgba(24,10,6,.5),inset 0 14px 18px rgba(255,255,255,.22)}
.ok-a-pow>svg{position:relative;filter:drop-shadow(0 3px 0 rgba(20,8,14,.55))}
.ok-a-pow>b{position:absolute;right:-9px;top:-11px;min-width:42px;height:38px;padding:0 6px 2px 3px;border-radius:19px;display:flex;align-items:center;justify-content:center;font-size:27px;line-height:1;color:${ON_GOLD};background:${GOLD_BG};box-shadow:0 0 0 3px rgba(40,18,4,.85)}
.ok-a-pow.on{transform:translateY(-15px) scale(1.05)}
.ok-a-pow.on>i{box-shadow:inset 0 0 0 6px #ffe48a,0 0 0 4px #ffd75c,0 0 22px 6px rgba(255,214,92,.75)}
.ok-a-pow.no{filter:saturate(.25) brightness(.62) drop-shadow(0 7px 0 rgba(28,12,6,.9))}
.ok-a-energy{position:absolute;bottom:140px;height:38px;display:flex;align-items:center;gap:5px;padding:0 12px;border-radius:12px;background:${WALNUT_BG};box-shadow:${boardShadow(3)}}
.ok-a-energy>i{width:25px;height:28px;color:#4b3320;display:grid;place-items:center}
.ok-a-energy>i.on{color:#ffd75c}
.ok-a-energy>i.pay{color:#ff7a5c}
.ok-a-tell{position:absolute;bottom:186px;max-width:560px;padding:8px 20px 11px;border-radius:10px;background:${WALNUT_BG};box-shadow:${boardShadow(4)};font-size:28px;line-height:1.12;white-space:nowrap;${CARVED}}
.ok-a-tell>b{color:${GOLD_TEXT};margin-right:12px;font-weight:inherit}
.ok-a-say{position:absolute;top:206px;height:82px;display:flex;align-items:center;white-space:nowrap;font-size:48px;line-height:1;will-change:transform;${CARVED}}
.ok-a-say.s0{left:-300px;padding:0 66px 4px 340px;background:${RED_CLOTH_BG};clip-path:polygon(0 0,100% 0,calc(100% - 38px) 50%,100% 100%,0 100%)}
.ok-a-say.s1{right:-300px;padding:0 340px 4px 66px;background:${CLOTH_BG};clip-path:polygon(0 0,100% 0,100% 100%,0 100%,38px 50%)}
.ok-a-say>i{position:absolute;left:0;right:0;height:3px;background:repeating-linear-gradient(90deg,rgba(255,213,104,.8) 0 14px,transparent 14px 24px)}
.ok-a-note{position:absolute;bottom:166px;padding:8px 22px 11px;border-radius:10px;background:${OAK_BG};box-shadow:${boardShadow(4)};font-size:30px;line-height:1.1;white-space:nowrap;${CARVED}}
.ok-a-line{position:absolute;bottom:168px;left:50%;padding:9px 26px 12px;border-radius:10px;background:${RED_CLOTH_BG};box-shadow:0 5px 12px rgba(8,6,30,.45);font-size:30px;line-height:1.1;white-space:nowrap;transform:translateX(-50%);${CARVED}}
.ok-a-small{position:absolute;top:126px;width:68px;height:68px;border-radius:50%;display:grid;place-items:center;pointer-events:auto;cursor:pointer;touch-action:none;background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-a-words{position:absolute;top:208px;width:470px;display:flex;flex-wrap:wrap;gap:12px;padding:16px;border-radius:16px;pointer-events:auto;background:${OAK_BG};box-shadow:${boardShadow(7)}}
.ok-a-words>div{flex:1 1 200px;height:78px;border-radius:12px;display:flex;align-items:center;justify-content:center;padding:0 12px 4px;font-size:30px;line-height:1;white-space:nowrap;cursor:pointer;touch-action:none;pointer-events:auto}
.ok-a-bubble{position:absolute;padding:11px 24px 14px;border-radius:22px;background:#fffaf0;color:#38200f;font-size:34px;line-height:1.1;white-space:nowrap;box-shadow:0 6px 14px rgba(8,6,30,.4);transform:translate(-50%,-100%)}
.ok-a-bubble::after{content:'';position:absolute;left:50%;bottom:-15px;margin-left:-13px;border:13px solid transparent;border-top:16px solid #fffaf0;border-bottom:0}
.ok-a-used{position:absolute;display:flex;gap:14px;transform:translate(-50%,-100%)}
.ok-a-used>div{display:flex;align-items:center;gap:12px;height:66px;padding:0 22px 3px 14px;border-radius:33px;font-size:32px;line-height:1;white-space:nowrap;box-shadow:inset 0 0 0 4px rgba(255,236,190,.7),0 6px 12px rgba(8,6,30,.4);${CARVED}}
.ok-a-vs{position:absolute;height:104px;display:flex;align-items:center;white-space:nowrap;font-size:64px;line-height:1;${CARVED}}
.ok-a-vs>i{position:absolute;left:0;right:0;height:3px;background:repeating-linear-gradient(90deg,rgba(255,213,104,.8) 0 16px,transparent 16px 27px)}
.ok-a-seal{position:absolute;width:168px;height:168px;background:var(--seal) center/100% 100% no-repeat;display:flex;align-items:center;justify-content:center;font-size:80px;line-height:1;text-shadow:0 -3px 0 rgba(90,6,18,.9),0 2px 0 rgba(255,160,150,.35);filter:drop-shadow(0 10px 12px rgba(8,6,30,.5))}
.ok-a-board{position:absolute;border-radius:20px;pointer-events:auto}
.ok-a-head{position:absolute;left:-14px;right:-14px;top:-32px;height:92px;display:flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;clip-path:polygon(0 0,100% 0,95.500% 50%,100% 100%,0 100%,4.500% 50%);${HEM};${CARVED}}
.ok-a-row{position:absolute;left:30px;right:30px;height:54px;border-radius:10px;display:flex;align-items:center;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};line-height:1;${CARVED}}
.ok-a-row>b{width:176px;text-align:center;font-size:34px;font-weight:inherit}
.ok-a-row>span{flex:1;text-align:center;font-size:27px;color:${CREAM_DIM}}
.ok-a-shade{position:absolute;inset:0;background:rgba(12,14,48,.6);pointer-events:auto}
.ok-a-coin{width:36px;height:36px;flex:none;border-radius:50%;background:radial-gradient(circle at 36% 30%,#fff3b8,#ffce3a 55%,#c98412);box-shadow:0 0 0 3px #3b1f05}
`;

let styled = false;

export interface FieldInfo {
  names: readonly [string, string];
  me: Side;
  /** against somebody on another phone: words can be sent */
  net: boolean;
}
export interface FieldHooks {
  shoot(a: ShotAction): void;
  giveUp(): void;
  word(i: number): void;
}
export interface ResultInfo {
  won: boolean;
  coins: number;
  /** a rematch (null: the rival is gone), another rival from the line (null: this was not one), the arena's page */
  again: (() => void) | null;
  newFoe: (() => void) | null;
  page: () => void;
  home: () => void;
}
export interface Field {
  readonly root: HTMLElement;
  /** a match begins to be shown (its world is made) */
  open(w: World, info: FieldInfo): void;
  close(): void;
  event(w: World, e: GameEvent): void;
  update(w: World, real: number): void;
  /** a line that stays: the foe's or our own lost connection; null takes it away */
  status(text: string | null): void;
  bubble(w: World, side: Side, word: number): void;
  result(w: World, r: ResultInfo): void;
  /** the rematch's state on the result board */
  rematch(text: string | null, can: boolean): void;
  /** the match cannot go on */
  broken(text: string, label: string, go: () => void): void;
}

export function createField(ui: Ui, hooks: FieldHooks): Field {
  if (!styled) {
    styled = true;
    const s = document.createElement('style');
    s.textContent = STYLE;
    document.head.appendChild(s);
  }
  const { stage, t, audio } = ui;
  const root = el('div', 'ok-wide', stage.overlay);
  root.style.display = 'none';
  const pen = document.createElement('canvas');
  pen.className = 'ok-a-pen';
  const ctx = pen.getContext('2d')!;
  // the safe areas: turned a quarter, the phone's top is the field's left
  const probe = el('div', '', document.body);
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';

  let on = false;
  let info: FieldInfo = { names: ['', ''], me: 0, net: false };
  let k = 0.5;
  let W = 1558;
  let cw = 0;
  let ch = 0;
  /** the usable edges, px of the layer */
  let L = 20;
  let R = 1538;
  let B = 0;
  let clock = 0;

  // ---- what stands on the field
  interface Plate {
    root: HTMLElement;
    hp: HTMLElement;
    lost: HTMLElement;
    num: HTMLElement;
    rage: HTMLElement;
    tags: HTMLElement;
    shown: string;
    at: number;
  }
  let plates: Plate[] = [];
  let mid: { ring: HTMLElement; face: HTMLElement; root: HTMLElement; wind: HTMLElement; num: HTMLElement; text: string; blow: string } | null = null;
  let tray: { root: HTMLElement; steps: HTMLElement; needle: SVGElement; ghost: SVGElement; deg: HTMLElement; fill: HTMLElement; mark: HTMLElement; num: HTMLElement; pows: HTMLElement; energy: HTMLElement; gauge: HTMLElement } | null = null;
  let hud: HTMLElement | null = null;
  let say: HTMLElement | null = null;
  let sayLeft = 0;
  let tell: HTMLElement | null = null;
  let tellLeft = 0;
  let line: HTMLElement | null = null;
  let intro: HTMLElement | null = null;
  let words: HTMLElement | null = null;
  let ask: HTMLElement | null = null;
  let board: HTMLElement | null = null;
  let againBtn: ReturnType<typeof button> | null = null;
  let againNote: HTMLElement | null = null;

  // ---- this phone's turn
  let chosen: PowerId[] = [];
  let walking = 0;
  let walked = 0;
  let pull: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  let shot: { a: number; p: number } | null = null;
  let creak = 0;
  let coached = 0;
  let turnedHint = false;
  let wasMine = false;

  const tap = (fn: () => void) => (): void => {
    audio.play('tap');
    fn();
  };
  const press = (e: HTMLElement, fn: () => void, can: () => boolean = () => true): void => pressable(e, can, ui.unlock, fn);
  const archer = (w: World, s: Side): Archer => (s === 0 ? w.player : w.enemies[0]!);
  /** a world point in the layer's px */
  const at = (x: number, y: number): { x: number; y: number } => {
    const p = stage.toScreen(x, y);
    return { x: p.x / k, y: p.y / k };
  };
  const over = (w: World, s: Side, up = 30): { x: number; y: number } => {
    const b = archer(w, s).body;
    const p = at(b.x[PT.head]!, b.y[PT.head]!);
    return { x: Math.max(L + 150, Math.min(R - 150, p.x)), y: Math.max(230, p.y - up) };
  };
  const drop = (e: HTMLElement | null, frames?: Keyframe[], ms = 180): void => {
    if (!e) return;
    if (!frames || calmMotion()) return e.remove();
    e.animate(frames, { duration: ms, easing: EASE.cubicIn, fill: 'forwards' }).onfinish = () => e.remove();
  };

  function measure(): boolean {
    const w = stage.root.clientWidth;
    const h = stage.root.clientHeight;
    if (w === cw && h === ch) return false;
    cw = w;
    ch = h;
    k = h / H || 0.5;
    W = w / k;
    root.style.width = `${W}px`;
    root.style.transform = `scale(${k})`;
    const d = Math.min(2, window.devicePixelRatio || 1);
    pen.width = Math.max(1, Math.round(w * d));
    pen.height = Math.max(1, Math.round(h * d));
    const cs = getComputedStyle(probe);
    const px = (v: string): number => parseFloat(v) || 0;
    const turned = window.innerHeight > window.innerWidth;
    const [left, right, bottom] = turned
      ? [Math.max(px(cs.paddingTop), DEV_SAFE[0] || 0), Math.max(px(cs.paddingBottom), DEV_SAFE[1] || 0), px(cs.paddingLeft)]
      : [px(cs.paddingLeft), px(cs.paddingRight), px(cs.paddingBottom)];
    L = left / k + 22;
    R = W - right / k - 22;
    B = bottom / k;
    return true;
  }

  // ---------------------------------------------------------------- building

  function build(w: World): void {
    hud?.remove();
    const g = el('div', '', root);
    g.style.cssText = 'position:absolute;inset:0';
    hud = g;
    plates = ([0, 1] as const).map((s) => {
      const p = el('div', `ok-a-side${s === 1 ? ' r' : ''}`, g);
      p.style.left = `${s === 0 ? L : R - 430}px`;
      p.dataset.testid = `arena-plate-${s}`;
      const name = el('div', 'ok-a-name', p);
      name.style.background = SIDE[s];
      fitText(el('span', '', name), info.names[s], 31, s === info.me ? 270 : 350);
      if (s === info.me) el('span', 'ok-a-you', name).textContent = t('arena.you');
      const bar = el('div', 'ok-a-bar', p);
      const slot = el('div', 'ok-a-hp', bar);
      const lost = el('i', 'lost', slot);
      const hp = el('i', 'hp', slot);
      const num = el('b', '', slot);
      const rage = el('i', '', el('div', 'ok-a-rage', bar));
      const tags = el('div', 'ok-a-tags', p);
      const a = archer(w, s);
      num.textContent = String(Math.round(a.hp));
      if (!calmMotion()) p.animate([{ transform: 'translateY(-190px)' }, { transform: 'translateY(7px)', offset: 0.7 }, { transform: 'none' }], { duration: 420, delay: s * 60, easing: 'ease-out', fill: 'backwards' });
      return { root: p, hp, lost, num, rage, tags, shown: '', at: a.hp };
    });
    const m = el('div', 'ok-a-mid', g);
    m.style.left = `${(L + R) / 2 - 120}px`;
    const c = el('div', 'ok-a-clock', m);
    const wind = el('div', 'ok-a-wind', m);
    wind.title = t('arena.wind');
    const arrows = el('span', '', wind);
    for (let i = 0; i < 4; i++) el('i', '', arrows);
    mid = { root: c, ring: el('i', '', c), face: el('b', '', c), wind, num: el('b', '', wind), text: '-', blow: '' };

    // small round ones under this phone's plate: words, giving up
    const mine = info.me === 0;
    const small = (i: number, icon: 'flag' | 'talk', id: string, fn: () => void): void => {
      const b = el('div', 'ok-a-small', g);
      b.style.left = `${mine ? L + 12 + i * 82 : R - 80 - i * 82}px`;
      b.innerHTML = smallSvg(icon, 38);
      b.dataset.testid = id;
      press(b, tap(fn));
    };
    small(0, 'flag', 'arena-flag', askGiveUp);
    if (info.net) small(1, 'talk', 'arena-talk', toggleWords);
    if (mine) plates[0]!.tags.style.left = `${info.net ? 184 : 102}px`;
    else plates[1]!.tags.style.right = `${info.net ? 184 : 102}px`;
    buildTray(g);
  }

  function buildTray(g: HTMLElement): void {
    const r = el('div', 'ok-a-tray away', g);
    r.style.bottom = `${B}px`;
    // walking: held down, he goes; the bead shows how far he may
    for (const dir of [-1, 1] as const) {
      const b = el('div', 'ok-face ok-a-walk', r);
      b.style.left = `${L + (dir < 0 ? 0 : 112)}px`;
      b.innerHTML = svgIcon(dir < 0 ? 'left' : 'right', 46);
      b.dataset.testid = dir < 0 ? 'arena-left' : 'arena-right';
      b.dataset.ui = '1';
      const stop = (): void => {
        if (walking === dir) walking = 0;
        b.classList.remove('down');
      };
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        ui.unlock();
        walking = dir;
        b.classList.add('down');
        try {
          b.setPointerCapture(e.pointerId);
        } catch {
          /* a synthetic pointer */
        }
      });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, stop);
    }
    const steps = el('div', 'ok-a-steps', r);
    steps.style.left = `${L}px`;
    const bead = el('i', '', steps);

    const pw = 5 * 102 + 4 * 12;
    const gx = L + 240;
    const gauge = el('div', 'ok-a-gauge', r);
    gauge.style.cssText = `left:${gx}px;width:${Math.min(660, R - pw - 26 - gx)}px`;
    const dial = el('div', 'ok-a-dial', gauge);
    const flip = info.me === 1 ? ' transform="translate(142 0) scale(-1 1)"' : '';
    let ticks = '';
    for (let a = -15; a <= 75; a += 15) {
      const [s, c] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
      ticks += `<path d="M${22 + c * 66} ${76 - s * 66}L${22 + c * 74} ${76 - s * 74}"/>`;
    }
    dial.innerHTML = `<svg width="142" height="96" viewBox="0 0 142 96" style="position:absolute;inset:0;overflow:visible" aria-hidden="true"><g${flip}><path d="M22 76 95 95A75 75 0 0 0 31 1z" fill="#22120a" stroke="#1c0e06" stroke-width="3" stroke-linejoin="round"/><g stroke="${CREAM}" stroke-opacity=".75" stroke-width="3" stroke-linecap="round">${ticks}</g><g data-g><path d="M22 76H92" stroke="${GOLD_TEXT}" stroke-opacity=".45" stroke-width="4" stroke-dasharray="7 6"/></g><g data-n><path d="M22 76H84" stroke="#1c0e06" stroke-width="10" stroke-linecap="round"/><path d="M22 76H80" stroke="${CREAM}" stroke-width="5" stroke-linecap="round"/><path d="m98 76-17-9v18z" fill="${CREAM}" stroke="#1c0e06" stroke-width="2.500"/></g><circle cx="22" cy="76" r="9" fill="${GOLD_TEXT}" stroke="#1c0e06" stroke-width="3"/></g></svg>`;
    const deg = el('b', '', dial);
    if (info.me === 1) deg.style.cssText = 'right:auto;left:2px';
    const power = el('div', 'ok-a-power', gauge);
    const fill = el('i', '', power);
    for (const q of [25, 50, 75]) el('u', '', power).style.left = `${q}%`;
    const marks = el('div', '', gauge);
    marks.style.cssText = 'position:absolute;left:168px;right:18px;top:0;height:0';
    const mark = el('i', 'ok-a-mark', marks);
    const num = el('div', 'ok-a-num', gauge);
    num.style.cssText = 'top:82px;font-size:24px';

    const energy = el('div', 'ok-a-energy', r);
    energy.style.right = `${W - R}px`;
    for (let i = 0; i < ENERGY.max; i++) el('i', '', energy).innerHTML = svgIcon('bolt', 24);
    const pows = el('div', 'ok-a-pows', r);
    pows.style.right = `${W - R}px`;
    tray = { root: r, steps: bead, needle: dial.querySelector('[data-n]')!, ghost: dial.querySelector('[data-g]')!, deg, fill, mark, num, pows, energy, gauge };
  }

  // ---------------------------------------------------------------- the turn's choices

  function dealPowers(w: World): void {
    const p = w.duel!.arena!;
    if (!tray) return;
    tray.pows.textContent = '';
    chosen = [];
    walked = 0;
    const list = powersOf(p.s);
    // the comet first (nearest the thumb), the others in the offer's order
    [...list].reverse().forEach((id, i) => {
      const b = el('div', 'ok-a-pow', tray!.pows);
      b.dataset.testid = `arena-pow-${id}`;
      b.dataset.id = id;
      const [hi, lo] = TINT[id];
      el('i', '', b).style.background = `linear-gradient(180deg,${hi},${lo})`;
      b.insertAdjacentHTML('beforeend', powerSvg(id, 58));
      if (id !== 'comet') el('b', '', b).innerHTML = `${svgIcon('bolt', 19)}${costOf(id)}`;
      press(b, () => pick(w, id));
      if (!calmMotion()) b.animate([{ transform: 'translateY(150px) rotate(9deg)' }, { transform: 'translateY(-9px)', offset: 0.75 }, { transform: 'none' }], { duration: 330, delay: i * 55, easing: 'ease-out', fill: 'backwards' });
    });
    syncPowers(w);
    const last = p.last[info.me];
    tray.mark.style.display = tray.ghost.style.display = last ? '' : 'none';
    if (last) {
      tray.mark.style.left = `${last.p / 10}%`;
      tray.ghost.setAttribute('transform', `rotate(${(-last.a * 0.18) / Math.PI} 22 76)`);
    }
    dial(last?.a ?? 700, 0);
  }

  function pick(w: World, id: PowerId): void {
    if (!arenaMine(w)) return;
    const s = w.duel!.arena!.s;
    if (chosen.includes(id)) {
      chosen = chosen.filter((x) => x !== id);
      audio.playPreset(SFX.cancel);
      return syncPowers(w);
    }
    // what cannot go together makes room for the new one
    let next = [...chosen, id];
    if (!canUse(s, next)) next = [...chosen.filter((x) => canUse(s, [x, id])), id];
    if (!canUse(s, next)) next = [id];
    if (!canUse(s, next)) {
      audio.playPreset(SFX.cancel);
      explain(id, t('arena.noEnergy'));
      if (tray) pop(tray.energy, 1.2, 320);
      return;
    }
    chosen = next;
    audio.playPreset(SFX.pick, { pitch: chosen.length * 2 });
    explain(id, t(`arena.d.${id}`));
    syncPowers(w);
  }

  function explain(id: PowerId, text: string): void {
    tell?.remove();
    tell = el('div', 'ok-a-tell', hud!);
    tell.style.right = `${W - R}px`;
    tell.style.bottom = `${192 + B}px`;
    el('b', '', tell).textContent = t(`arena.p.${id}`);
    el('span', '', tell).textContent = text;
    tellLeft = 2.2;
  }

  function syncPowers(w: World): void {
    if (!tray) return;
    const s = w.duel!.arena!.s;
    const have = s.f[info.me].energy;
    const pay = chosen.reduce((n, id) => n + costOf(id), 0);
    for (const b of Array.from(tray.pows.children) as HTMLElement[]) {
      const id = b.dataset.id as PowerId;
      b.classList.toggle('on', chosen.includes(id));
      b.classList.toggle('no', !chosen.includes(id) && !canUse(s, [id]));
    }
    Array.from(tray.energy.children).forEach((e, i) => {
      e.className = i < have - pay ? 'on' : i < have ? 'pay' : '';
    });
    tray.energy.style.display = powersOf(s).length > 0 ? '' : 'none';
  }

  function dial(a: number, p: number): void {
    if (!tray) return;
    tray.needle.setAttribute('transform', `rotate(${((-a * 0.18) / Math.PI).toFixed(2)} 22 76)`);
    tray.deg.textContent = t('arena.degrees', { n: Math.round((a * 0.18) / Math.PI) });
    tray.fill.style.clipPath = `inset(0 ${100 - p / 10}% 0 0)`;
    tray.num.textContent = p > 0 ? `${Math.round(p / 10)}` : '';
  }

  // ---------------------------------------------------------------- the pull

  let world: World | null = null;
  function release(fire: boolean): void {
    const s = shot;
    pull = null;
    shot = null;
    if (!world || !arenaMine(world)) return;
    if (fire && s && !ask) {
      coached += 1;
      const use = chosen;
      hooks.shoot({ a: s.a, p: s.p, m: walked, use });
      return;
    }
    arenaAim(world, s?.a ?? 700, null);
    dial(world.duel!.arena!.last[info.me]?.a ?? 700, 0);
    if (fire) audio.playPreset(SFX.cancel);
  }
  function measurePull(): void {
    if (!pull || !world) return;
    const dx = pull.x0 - pull.x;
    const dy = pull.y0 - pull.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < DEAD || !arenaMine(world)) {
      if (shot) {
        shot = null;
        arenaAim(world, 700, null);
        dial(700, 0);
      }
      return;
    }
    const p = Math.round(1000 * Math.min(1, (len - DEAD) / (FULL - DEAD)));
    shot = { a: ownMrad(info.me, Math.atan2(dy, dx)), p };
    if (Math.abs(p - creak) > 80) {
      creak = p;
      audio.playPreset(SFX.creak, { pitch: (p / 1000) * 9, volume: 0.9 });
    }
  }
  stage.root.addEventListener('pointerdown', (e) => {
    if (!on || !world || pull) return;
    if (e.target instanceof Element && e.target.closest('[data-ui]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (words) return toggleWords();
    if (!arenaMine(world) || ask || board) return;
    const c = stage.local(e.clientX, e.clientY);
    pull = { id: e.pointerId, x0: c.x / k, y0: c.y / k, x: c.x / k, y: c.y / k };
    creak = 0;
    try {
      stage.root.setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer */
    }
  });
  stage.root.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pull?.id) return;
    const c = stage.local(e.clientX, e.clientY);
    pull.x = c.x / k;
    pull.y = c.y / k;
    measurePull();
  });
  stage.root.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pull?.id) return;
    const c = stage.local(e.clientX, e.clientY);
    pull.x = c.x / k;
    pull.y = c.y / k;
    measurePull();
    release(true);
  });
  for (const n of ['pointercancel', 'lostpointercapture'] as const) {
    stage.root.addEventListener(n, (e) => {
      if (e.pointerId === pull?.id) release(false);
    });
  }
  window.addEventListener('blur', () => {
    walking = 0;
    if (pull) release(false);
  });

  // ---------------------------------------------------------------- words and boards

  function announce(side: Side, text: string, note: string): void {
    drop(say);
    if (!hud) return;
    const box = el('div', '', hud);
    box.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    box.dataset.testid = 'arena-turn';
    const c = el('div', `ok-a-say s${side}`, box);
    if (side === 0) c.style.paddingLeft = `${L + 316}px`;
    else c.style.paddingRight = `${W - R + 316}px`;
    fitText(el('span', '', c), text, 48, 560);
    for (const y of ['top:8px', 'bottom:8px']) el('i', '', c).style.cssText = y;
    if (note) {
      const n = el('div', 'ok-a-note', box);
      n.textContent = note;
      n.style.cssText = `left:50%;bottom:${166 + B}px;transform:translateX(-50%)`;
    }
    say = box;
    sayLeft = note ? 2.8 : 1.5;
    if (!calmMotion()) box.animate([{ transform: `translateX(${side === 0 ? -760 : 760}px)` }, { transform: `translateX(${side === 0 ? 14 : -14}px)`, offset: 0.72 }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
    audio.playPreset(SFX.thock, { volume: 0.6, pitch: side === 0 ? 0 : 4 });
  }
  const dropSay = (): void => {
    const s = say;
    say = null;
    drop(s, [{ opacity: 1 }, { opacity: 0 }]);
  };

  function toggleWords(): void {
    if (words) {
      words.remove();
      words = null;
      return;
    }
    if (!hud) return;
    const b = el('div', 'ok-a-words', hud);
    b.dataset.ui = '1';
    b.style.cssText = info.me === 0 ? `left:${L}px` : `left:${R - 470}px`;
    for (let i = 0; i < 6; i++) {
      const c = el('div', 'ok-face', b);
      c.textContent = t(`arena.e.${i}`);
      c.dataset.testid = `arena-word-${i}`;
      press(c, tap(() => {
        toggleWords();
        hooks.word(i);
        if (world) bubble(world, info.me, i);
      }));
    }
    words = b;
    if (!calmMotion()) b.animate([{ transform: 'translateY(-20px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 160, easing: EASE.cubicOut });
  }
  function bubble(w: World, side: Side, word: number): void {
    if (!hud) return;
    const p = over(w, side, 46);
    const b = el('div', 'ok-a-bubble', hud);
    b.textContent = t(`arena.e.${word}`);
    b.style.left = `${p.x}px`;
    b.style.top = `${p.y}px`;
    b.animate([{ transform: 'translate(-50%,-100%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-100%) scale(1)', opacity: 1, offset: 0.12, easing: 'linear' }, { transform: 'translate(-50%,-100%)', opacity: 1, offset: 0.88 }, { transform: 'translate(-50%,-110%)', opacity: 0 }], { duration: 2300, easing: EASE.backOut }).onfinish = () => b.remove();
    audio.playPreset(SFX.bubble);
  }

  function card(width: number, height: number, x: number, y: number): HTMLElement {
    const b = el('div', 'ok-oak ok-a-board', root);
    b.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
    b.dataset.ui = '1';
    if (!calmMotion()) b.animate([{ transform: 'translateY(720px)' }, { transform: 'translateY(-10px)', offset: 0.74 }, { transform: 'none' }], { duration: 400, easing: 'ease-out' });
    return b;
  }
  function askGiveUp(): void {
    if (ask || board) return;
    if (pull) release(false);
    const shade = el('div', 'ok-a-shade', root);
    shade.dataset.ui = '1';
    const b = card(680, 290, W / 2 - 340, 200);
    const line1 = el('div', '', b);
    line1.style.cssText = `position:absolute;left:30px;right:30px;top:52px;text-align:center;line-height:1.15;${CARVED}`;
    fitText(line1, t('arena.giveUpAsk'), 34, 600);
    const shut = (): void => {
      shade.remove();
      b.remove();
      ask = null;
    };
    ask = b;
    b.addEventListener('oka-shut', shut);
    button(b, 178, 200, t('arena.giveUp'), ui.unlock, tap(() => {
      shut();
      hooks.giveUp();
    }), { width: 290, height: 100, fontSize: 40, variant: 'secondary' }).el.dataset.testid = 'arena-give-up';
    button(b, 494, 200, t('arena.stay'), ui.unlock, tap(shut), { width: 300, height: 100, fontSize: 42 }).el.dataset.testid = 'arena-stay';
  }
  const shutAsk = (): void => void ask?.dispatchEvent(new Event('oka-shut'));

  function dropBoards(): void {
    shutAsk();
    board?.remove();
    board = null;
    againBtn = null;
    againNote = null;
  }

  // ---------------------------------------------------------------- the introduction

  function buildIntro(): void {
    const g = el('div', '', root);
    g.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    intro = g;
    const y = 262;
    ([0, 1] as const).forEach((s) => {
      const v = el('div', 'ok-a-vs', g);
      const slant = s === 0 ? 'polygon(0 0,100% 0,calc(100% - 44px) 100%,0 100%)' : 'polygon(44px 0,100% 0,100% 100%,0 100%)';
      v.style.cssText = `${s === 0 ? 'left:0' : 'right:0'};top:${y + s * 26}px;width:${W / 2 - 14}px;background:${SIDE[s]};clip-path:${slant};justify-content:${s === 0 ? 'flex-end' : 'flex-start'};padding:0 124px 5px`;
      fitText(el('span', '', v), info.names[s], 60, W / 2 - 230);
      for (const at2 of ['top:10px', 'bottom:10px']) el('i', '', v).style.cssText = at2;
      if (!calmMotion()) v.animate([{ transform: `translateX(${s === 0 ? -900 : 900}px)` }, { transform: `translateX(${s === 0 ? 12 : -12}px)`, offset: 0.7 }, { transform: 'none' }], { duration: 360, delay: 200, easing: 'ease-out', fill: 'backwards' });
    });
    const seal = el('div', 'ok-a-seal', g);
    seal.textContent = t('duel.vs');
    seal.style.left = `${W / 2 - 84}px`;
    seal.style.top = `${y - 18}px`;
    // held upright, the picture lies on its side: say what to do, once
    if (window.innerHeight > window.innerWidth && !turnedHint) {
      turnedHint = true;
      const n = el('div', 'ok-a-note', g);
      n.style.cssText = `bottom:150px;left:${W / 2}px;transform:translateX(-50%);display:flex;align-items:center;gap:18px;padding:12px 28px 14px 20px;font-size:36px`;
      n.innerHTML = smallSvg('turn', 62);
      el('span', '', n).textContent = t('arena.turn');
    }
    if (calmMotion()) return;
    seal.animate([{ transform: 'scale(3.2) rotate(-24deg)', opacity: 0 }, { transform: 'scale(.9) rotate(-5deg)', opacity: 1, offset: 0.72 }, { transform: 'rotate(-8deg)', opacity: 1 }], { delay: 480, duration: 280, easing: EASE.cubicIn, fill: 'both' });
    window.setTimeout(() => {
      if (intro !== g) return;
      audio.playPreset(SFX.slam);
      sparkle(g, W / 2, y + 66, { n: 14, reach: 210, ring: 160, colors: [PALETTE.gold, PALETTE.white, 0xd8343f, 0x3f74e8] });
    }, 700);
  }

  // ---------------------------------------------------------------- the pen: aim, marks, shields

  function paint(w: World): void {
    const d = w.duel!;
    const p = d.arena!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pen.width, pen.height);
    const z = pen.width / Math.max(1, W);
    ctx.setTransform(z, 0, 0, z, 0, 0);
    // px of the layer per world px, here
    const o = at(archer(w, 0).anchorX, 600);
    const u = Math.abs(at(archer(w, 0).anchorX + 100, 600).x - o.x) / 100;
    for (const s of [0, 1] as const) {
      const a = archer(w, s);
      if (!a.alive) continue;
      const c = at((a.body.x[PT.neck]! + a.body.x[PT.pelvis]!) / 2, (a.body.y[PT.neck]! + a.body.y[PT.pelvis]!) / 2 + 8);
      if (shields[s] && d.stage !== 'won') {
        const r = 98 * u * (1 + (calmMotion() ? 0 : Math.sin(clock * 3 + s) * 0.02));
        const g = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.1, c.x, c.y, r);
        g.addColorStop(0, 'rgba(255,255,255,.05)');
        g.addColorStop(0.72, 'rgba(120,170,255,.16)');
        g.addColorStop(1, 'rgba(150,196,255,.62)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, 7);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(232,243,255,.9)';
        ctx.stroke();
        ctx.beginPath();
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,.75)';
        ctx.arc(c.x, c.y, r * 0.82, 3.6, 4.3);
        ctx.stroke();
      }
      // whose turn: a pennon tip bobbing over the head
      if (s === d.side && !pull && (d.stage === 'turn' || d.stage === 'aim')) {
        const top = at(a.body.x[PT.head]!, a.body.y[PT.head]! - 62);
        const y = top.y - 4 - (calmMotion() ? 0 : Math.abs(Math.sin(clock * 4)) * 13);
        ctx.beginPath();
        ctx.moveTo(top.x - 21, y - 27);
        ctx.lineTo(top.x + 21, y - 27);
        ctx.lineTo(top.x, y);
        ctx.closePath();
        ctx.fillStyle = INK[s];
        ctx.strokeStyle = CREAM;
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.fill();
      }
    }
    if (!pull) return;
    const { x0, y0 } = pull;
    // the pull itself: a rope from where the finger went down
    ctx.lineCap = 'round';
    const rope = (width: number, color: string, dash: number[]): void => {
      ctx.setLineDash(dash);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(pull!.x, pull!.y);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    rope(11, 'rgba(28,14,6,.55)', []);
    rope(6, '#e6c78d', [13, 9]);
    for (const [x, y, r, c] of [[x0, y0, 13, CREAM], [pull.x, pull.y, 25, INK[info.me]]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fillStyle = c;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(28,14,6,.7)';
      ctx.stroke();
    }
    if (!shot) return;
    // the first of the arrow's way, in still air: the wind is the player's to judge
    const from = { ...p.s, f: p.s.f.map((f, i) => (i === info.me ? { ...f, x: f.x + walked } : f)) as typeof p.s.f };
    const { path } = fly(from, info.me, shot.a, shot.p, 0);
    const n = Math.min(path.length / 2 - 1, 46);
    for (let i = 5; i <= n; i += 5) {
      const q = at(path[i * 2]!, path[i * 2 + 1]!);
      const f = 1 - i / 54;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 4 + 5 * f, 0, 7);
      ctx.fillStyle = `rgba(255,248,226,${(0.35 + 0.6 * f).toFixed(2)})`;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = `rgba(40,20,40,${(0.5 * f).toFixed(2)})`;
      ctx.stroke();
    }
  }
  /** shields up, as shown (the referee knows of a new one before the stage does) */
  let shields: [boolean, boolean] = [false, false];
  let frozen: [boolean, boolean] = [false, false];

  // ---------------------------------------------------------------- every frame

  function sync(w: World, real: number): void {
    const d = w.duel!;
    const p = d.arena!;
    const rest = d.stage === 'turn' || d.stage === 'aim' || d.stage === 'intro' || d.stage === 'lobby';
    const live = w.phase === 'play' && (d.stage === 'turn' || d.stage === 'aim') && p.s.winner < 0;
    if (rest) {
      shields = [p.s.f[0].shield, p.s.f[1].shield];
      frozen = [p.s.f[0].frozen, p.s.f[1].frozen];
    }
    ([0, 1] as const).forEach((s) => {
      const q = plates[s]!;
      const a = archer(w, s);
      const width = `${((100 * Math.max(0, a.hp)) / a.maxHp).toFixed(1)}%`;
      if (q.hp.style.width !== width) {
        q.hp.style.width = q.lost.style.width = width;
        if (q.at !== a.hp) {
          countTo(q.num, q.at, a.hp, 380);
          pop(q.root, 1.04, 280);
        }
        q.at = a.hp;
      }
      if (rest) {
        const rage = `${Math.round((100 * p.s.f[s].rage) / RAGE.max)}%`;
        if (q.rage.style.width !== rage) q.rage.style.width = rage;
        q.root.classList.toggle('full', p.s.f[s].rage >= RAGE.max);
      }
      const tags = `${shields[s] ? 's' : ''}${frozen[s] ? 'i' : ''}`;
      if (tags !== q.shown) {
        q.shown = tags;
        q.tags.textContent = '';
        for (const id of [shields[s] ? 'shield' : null, frozen[s] ? 'ice' : null] as const) {
          if (!id) continue;
          const i = el('i', '', q.tags);
          i.style.background = `linear-gradient(180deg,${TINT[id][0]},${TINT[id][1]})`;
          i.innerHTML = powerSvg(id, 26);
        }
      }
      q.root.classList.toggle('dim', live && s !== d.side);
    });
    if (mid) {
      const hot = live && p.clock <= 5;
      const share = live ? p.clock / ARENA.clock : 1;
      mid.ring.style.background = `conic-gradient(${hot ? '#ff5a4e' : INK[d.side]} ${(share * 360).toFixed(0)}deg,#1c0e06 0)`;
      const text = live && d.stage === 'aim' ? String(Math.ceil(p.clock - 1e-6)) : '';
      if (text !== mid.text) {
        mid.text = text;
        if (text) mid.face.textContent = text;
        else mid.face.innerHTML = svgIcon('swords', 38);
        mid.root.classList.toggle('hot', hot);
        if (hot && text && d.side === info.me) {
          pop(mid.root, 1.16, 260);
          audio.playPreset(SFX.tick, { volume: 0.8 });
        }
      }
      const v = Math.abs(w.wind) / 30;
      const blow = `${w.wind < 0 ? 'l' : 'r'}${v.toFixed(1)}`;
      if (blow !== mid.blow) {
        mid.blow = blow;
        mid.wind.className = `ok-a-wind ${w.wind < 0 ? 'l' : 'r'}`;
        const n = v === 0 ? 0 : Math.min(4, 1 + Math.floor(v / 2.6));
        const arrows = mid.wind.firstElementChild!;
        Array.from(arrows.children).forEach((e, i) => e.classList.toggle('on', i < n));
        mid.wind.style.flexDirection = w.wind < 0 ? 'row' : 'row-reverse';
        mid.num.textContent = v.toFixed(1).replace('.', document.documentElement.lang === 'tr' ? ',' : '.');
        pop(mid.wind, 1.12, 260);
      }
    }
    const mine = arenaMine(w) && !board;
    if (tray && mine !== wasMine) {
      wasMine = mine;
      tray.root.classList.toggle('away', !mine);
      if (mine) dealPowers(w);
      else {
        walking = 0;
        if (pull) release(false);
        tell?.remove();
        tell = null;
        chosen = [];
      }
    }
    if (mine && tray) {
      const [lo, hi] = walkRange(p.s);
      if (walking && !shot) {
        step += walking * STRIDE * real;
        const to = Math.max(lo, Math.min(hi, walked + Math.trunc(step)));
        step -= Math.trunc(step);
        if (to !== walked) {
          walked = to;
          arenaWalk(w, walked);
          if (Math.abs(walked) % 14 === 0) audio.playPreset(SFX.thock, { volume: 0.25, pitch: 6 });
        }
      } else step = 0;
      tray.steps.style.left = `${hi > lo ? (100 * (walked - lo)) / (hi - lo) : 50}%`;
      if (shot) {
        dial(shot.a, shot.p);
        arenaAim(w, shot.a, shot.p);
      }
    }
    if (sayLeft > 0 && (sayLeft -= real) <= 0) dropSay();
    if (say && (d.stage === 'cast' || d.stage === 'fly' || shot)) {
      sayLeft = 0;
      dropSay();
    }
    if (tellLeft > 0 && (tellLeft -= real) <= 0) {
      drop(tell, [{ opacity: 1 }, { opacity: 0 }]);
      tell = null;
    }
  }
  let step = 0;

  return {
    root,
    open(w, i) {
      info = i;
      on = true;
      world = w;
      root.style.display = '';
      if (!pen.isConnected) stage.overlay.insertBefore(pen, root);
      pen.style.display = '';
      cw = 0;
      measure();
      dropBoards();
      drop(say);
      say = null;
      drop(intro);
      intro = null;
      words?.remove();
      words = null;
      line?.remove();
      line = null;
      pull = null;
      shot = null;
      wasMine = false;
      hud?.remove();
      hud = null;
      if (w.duel!.stage !== 'intro') build(w);
      else buildIntro();
    },
    close() {
      if (!on) return;
      on = false;
      world = null;
      pull = null;
      shot = null;
      dropBoards();
      root.style.display = 'none';
      pen.style.display = 'none';
      hud?.remove();
      intro?.remove();
      hud = intro = say = words = tell = null;
      line?.remove();
      line = null;
    },
    event(w, e) {
      const d = w.duel;
      const p = d?.arena;
      if (!p) return;
      switch (e.t) {
        case 'arenaTurn': {
          if (!hud) build(w);
          const mine = e.side === info.me;
          const f = p.s.f[e.side];
          const text = e.bonus ? t('arena.oneMore') : mine ? t('duel.yourTurn') : t('duel.turn', { n: info.names[e.side] });
          const note = !mine || e.bonus ? '' : f.frozen ? t('arena.frozen') : coached === 0 ? t('arena.drag') : p.s.shots === 0 ? t('arena.opening') : p.s.shots >= ARENA.storm && p.s.shots < ARENA.storm + 2 ? t('arena.storm') : '';
          announce(e.side, text, note);
          break;
        }
        case 'arenaPass':
          if (hud) {
            const q = over(w, e.side, 40);
            float(q.x, q.y, t('duel.late'), PALETTE.danger);
          }
          audio.playPreset(SFX.cancel);
          break;
        case 'arenaUse': {
          if (!hud) break;
          const q = over(w, e.side, 54);
          const row = el('div', 'ok-a-used', hud);
          row.style.left = `${Math.max(L + 300, Math.min(R - 300, q.x))}px`;
          row.style.top = `${q.y}px`;
          for (const id of e.use) {
            const c = el('div', '', row);
            c.style.background = `linear-gradient(180deg,${TINT[id][0]},${TINT[id][1]})`;
            c.innerHTML = powerSvg(id, 40);
            el('span', '', c).textContent = t(`arena.p.${id}`);
          }
          row.animate([{ transform: 'translate(-50%,-60%) scale(.4)', opacity: 0 }, { transform: 'translate(-50%,-104%) scale(1.08)', opacity: 1, offset: 0.16 }, { transform: 'translate(-50%,-100%)', opacity: 1, offset: 0.24 }, { transform: 'translate(-50%,-100%)', opacity: 1, offset: 0.84 }, { transform: 'translate(-50%,-130%)', opacity: 0 }], { duration: 1300, easing: 'ease-out' }).onfinish = () => row.remove();
          if (e.use.includes('shield')) shields[e.side] = true;
          audio.playPreset(e.use.includes('comet') ? SFX.focus : e.use.includes('heal') ? SFX.heal : e.use.includes('shield') ? SFX.ward : SFX.ready);
          break;
        }
        case 'arenaIce':
          frozen[e.side] = true;
          audio.playPreset(SFX.plink, { pitch: 8 });
          break;
        case 'duelDown':
          dropSay();
          audio.play('win', { volume: 0.5 });
          break;
        default:
      }
    },
    update(w, real) {
      if (!on) return;
      world = w;
      clock += real;
      if (measure() && hud) {
        // the phone was turned: everything is laid out anew
        build(w);
        wasMine = false;
      }
      if (intro && w.duel!.stage !== 'intro') {
        drop(intro, [{ opacity: 1 }, { opacity: 0 }]);
        intro = null;
      }
      if (hud) sync(w, real);
      paint(w);
    },
    status(text) {
      if (!text) {
        line?.remove();
        line = null;
        return;
      }
      if (!line) {
        line = el('div', 'ok-a-line', root);
        line.dataset.testid = 'arena-status';
      }
      if (line.textContent !== text) line.textContent = text;
    },
    bubble,
    result(w, r) {
      dropBoards();
      dropSay();
      const p = w.duel!.arena!;
      const { s } = p;
      const winner = s.winner as Side;
      tray?.root.classList.add('away');
      if (hud) {
        hud.style.transition = 'opacity .25s';
        hud.style.opacity = '0';
        hud.style.visibility = 'hidden';
      }
      line?.remove();
      line = null;
      const bw = 640;
      const bh = 372;
      const b = card(bw, bh, Math.min(R - bw - 14, W * 0.5), 74);
      b.dataset.testid = 'arena-result';
      board = b;
      const head = el('div', 'ok-a-head', b);
      head.style.background = SIDE[winner];
      fitText(el('span', '', head), t(r.won ? 'duel.win' : 'duel.lose'), 56, bw - 110);
      const why = el('div', '', b);
      why.style.cssText = `position:absolute;left:30px;right:30px;top:78px;text-align:center;line-height:1.1;color:${CREAM_DIM};${CARVED}`;
      const loser: Side = winner === 0 ? 1 : 0;
      fitText(why, s.cause === 'points' ? `${info.names[winner]}: ${t('arena.end.points')}` : `${info.names[loser]}: ${t(`arena.end.${s.cause ?? 'hp'}`)}`, 29, bw - 60);
      const row = (y: number, a: string, label: string, z: string): void => {
        const e = el('div', 'ok-a-row', b);
        e.style.top = `${y}px`;
        el('b', '', e).textContent = a;
        el('span', '', e).textContent = label;
        el('b', '', e).textContent = z;
      };
      row(126, String(s.f[0].dealt), t('arena.damage'), String(s.f[1].dealt));
      row(190, `${s.f[0].landed}/${s.f[0].shots}`, t('duel.hits'), `${s.f[1].landed}/${s.f[1].shots}`);
      if (r.coins > 0) {
        const pay = el('div', 'ok-a-row', b);
        pay.style.cssText = 'top:254px;height:62px;justify-content:center;gap:12px';
        pay.dataset.testid = 'arena-coins';
        el('i', 'ok-a-coin', pay);
        const n = el('span', '', pay);
        n.style.cssText = `flex:none;font-size:36px;color:${GOLD_TEXT}`;
        n.textContent = `+${r.coins}`;
        window.setTimeout(() => {
          if (!n.isConnected) return;
          countTo(n, 0, r.coins, 500, (v) => `+${Math.round(v)}`);
          audio.playPreset(SFX.loot);
        }, 620);
      }
      againNote = el('div', '', b);
      againNote.style.cssText = `position:absolute;left:30px;right:30px;top:${r.coins > 0 ? 324 : 280}px;text-align:center;line-height:1.1;font-size:28px;color:${GOLD_TEXT};${CARVED}`;
      const y = bh + 74;
      const ways: { label: string; id: string; go: () => void }[] = [];
      if (r.again) ways.push({ label: t('duel.rematch'), id: 'arena-rematch', go: r.again });
      if (r.newFoe) ways.push({ label: t('arena.newFoe'), id: 'arena-next', go: r.newFoe });
      if (ways.length < 2) ways.push({ label: t('arena.back'), id: 'arena-page', go: r.page });
      ways.push({ label: t('duel.menu'), id: 'arena-home', go: r.home });
      ways.forEach((q, i) => {
        const small = ways.length === 3 && i > 0;
        const f = button(b, bw / 2 + (small ? (i === 1 ? -164 : 164) : 0), y + (i > 0 ? 116 : 0), q.label, ui.unlock, tap(q.go), { width: small ? 312 : bw, height: i > 0 ? 92 : 104, fontSize: i > 0 ? 38 : 50, variant: i > 0 ? 'secondary' : 'primary' });
        f.el.dataset.testid = q.id;
        if (i === 0 && r.again) againBtn = f;
      });
      audio.play(r.won ? 'win' : 'lose');
      if (r.won) {
        sunburst(b, bw / 2, 40, 420, PALETTE.gold, 2400, b.firstChild);
        confetti(root, W * 0.4, 120, 900, 34);
      }
    },
    rematch(text, can) {
      if (againNote) againNote.textContent = text ?? '';
      againBtn?.setEnabled(can);
    },
    broken(text, label, go) {
      dropBoards();
      dropSay();
      if (pull) release(false);
      const b = card(680, 280, W / 2 - 340, 210);
      b.dataset.testid = 'arena-broken';
      board = b;
      const m = el('div', '', b);
      m.style.cssText = `position:absolute;left:30px;right:30px;top:54px;text-align:center;line-height:1.15;${CARVED}`;
      fitText(m, text, 34, 610);
      button(b, 340, 190, label, ui.unlock, tap(go), { width: 420, height: 104, fontSize: 46 });
    },
  };

  function float(x: number, y: number, text: string, color: number): void {
    const f = el('div', '', hud!);
    f.style.cssText = `position:absolute;left:${x}px;top:${y}px;font-size:44px;line-height:1;white-space:nowrap;color:${css(color)};${CARVED}`;
    f.textContent = text;
    f.animate([{ transform: 'translate(-50%,0) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-20px)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50px)', opacity: 1, offset: 0.75 }, { transform: 'translate(-50%,-80px)', opacity: 0 }], { duration: 1200, easing: 'ease-out' }).onfinish = () => f.remove();
  }
}

