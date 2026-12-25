/**
 * The duel's interface (rules: games/okcu/src/sim/duel.ts, camera: ../view/duelcam.ts):
 *
 * - the lobby: the rival stands on its island behind a board where the player picks who to face
 *   (or two players on one phone) and starts;
 * - the versus intro: the split screen's cloths, the rope between them and the seal on it;
 * - the match: a health plate for each side on ropes, its name on a cloth in its colour with a target
 *   for every round won, the shot clock between them, and the pennon that says whose turn it is: it
 *   comes in from that side of the screen and points at the archer;
 * - the result: a board under the winner, who goes on cheering above it.
 *
 * Red is always the left side and blue the right one; two players are called by their colours.
 */
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import { DUEL, duelPaidLeft, human, nextRival, RIVALS, rivalOpen, type DuelKind, type DuelOptions, type DuelOutcome, type DuelState, type Side } from '@sim/duel';
import type { GameEvent, World } from '@sim/world';
import { button, calmMotion, EASE, el, fitText, iconCanvas, pressable, roundButton } from './dom';
import { css } from './gfx';
import { svgIcon } from './icons';
import { createArenaUi, type ArenaUi } from './arena';
import { cloudSweep, confetti, countTo, hang, knock, pop, popIn, shineLoop, sparkle, sunburst, sway, unfurl } from './juice';
import { arrowSvg, clothTitle, injectKit, ropes, segments, targetSvg } from './kit';
import { todayKey } from './save';
import type { Ui } from './screens';
import { drawChestIcon } from './shop';
import { boardShadow, CARVED, CLOTH_BG, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, goldShadow, HEM, LEAF_TEXT, OAK_BG, ON_GOLD, RED_CLOTH_BG, SLOT_BG, SLOT_SHADOW } from './theme';
import { voice } from './voice';

const CX = 360;

const STYLE = `
.ok-d-plate{position:absolute;top:32px;width:284px;height:60px;border-radius:14px;background:${OAK_BG};box-shadow:${boardShadow(6)};transition:filter .2s}
.ok-d-plate .slot{position:absolute;left:12px;right:12px;top:12px;bottom:14px;border-radius:8px;overflow:hidden;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-d-plate .slot>i{position:absolute;top:0;bottom:0;border-radius:7px}
.ok-d-plate .lost{background:${CREAM};transition:width .5s cubic-bezier(.4,0,.6,1) .28s}
.ok-d-plate .hp{transition:width .12s ease-out;box-shadow:inset 0 5px 0 rgba(255,255,255,.3),inset 0 -5px 0 rgba(20,4,20,.28)}
.ok-d-plate.s0 .slot>i{right:0}
.ok-d-plate.s1 .slot>i{left:0}
.ok-d-plate.s0 .hp{background:linear-gradient(180deg,#ff7d86,#d42a40 55%,#a81a30)}
.ok-d-plate.s1 .hp{background:linear-gradient(180deg,#8db4ff,#3f74e8 55%,#2a4fb4)}
.ok-d-tab{position:absolute;top:86px;height:70px;width:252px;display:flex;align-items:center;gap:8px;padding:10px 14px 0;clip-path:polygon(0 0,100% 0,100% 100%,50% 88%,0 100%);background:${RED_CLOTH_BG};color:${CREAM}}
.ok-d-tab.s1{background:${CLOTH_BG};flex-direction:row-reverse}
.ok-d-tab>b{flex:1;min-width:0;font-weight:inherit;line-height:1;white-space:nowrap;padding-bottom:6px;${CARVED}}
.ok-d-tab.s1>b{text-align:right}
.ok-d-pip{position:relative;width:34px;height:34px;flex:none;margin-bottom:6px;border-radius:50%;background:${SLOT_BG};box-shadow:inset 0 3px 6px rgba(0,0,0,.6),0 0 0 2px rgba(255,226,178,.4)}
.ok-d-pip>svg{position:absolute;left:-2px;top:-2px}
.ok-d-clock{position:absolute;left:${CX - 50}px;top:12px;width:100px;height:100px;border-radius:50%;background:${OAK_BG};box-shadow:${boardShadow(6)}}
.ok-d-clock>i{position:absolute;inset:9px;border-radius:50%}
.ok-d-clock>b{position:absolute;inset:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;padding-bottom:4px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};font-weight:inherit;font-size:46px;line-height:1;color:${CREAM};${CARVED}}
.ok-d-clock.hot>b{color:#ff8a80}
.ok-d-turn{position:absolute;top:262px;height:92px;display:flex;align-items:center;white-space:nowrap;color:${CREAM};font-size:52px;line-height:1;background:${RED_CLOTH_BG};will-change:transform;${CARVED}}
.ok-d-turn.s1{background:${CLOTH_BG}}
.ok-d-turn.gold{background:${GOLD_BG};color:${ON_GOLD};text-shadow:0 1px 0 rgba(255,248,210,.75)}
.ok-d-turn.s0{padding:0 74px 4px 640px;left:-600px;clip-path:polygon(0 0,100% 0,calc(100% - 44px) 50%,100% 100%,0 100%)}
.ok-d-turn.s1{padding:0 640px 4px 74px;right:-600px;clip-path:polygon(0 0,100% 0,100% 100%,0 100%,44px 50%)}
.ok-d-turn>i{position:absolute;left:0;right:0;height:3px;background:repeating-linear-gradient(90deg,rgba(255,213,104,.8) 0 14px,transparent 14px 24px)}
.ok-d-turn.gold>i{background:repeating-linear-gradient(90deg,rgba(110,58,8,.7) 0 14px,transparent 14px 24px)}
.ok-d-line{position:absolute;top:366px;padding:8px 22px 11px;border-radius:10px;background:${OAK_BG};box-shadow:${boardShadow(4)};font-size:28px;line-height:1.1;white-space:nowrap;color:${CREAM};${CARVED}}
.ok-d-glow{position:absolute;top:-500px;bottom:-500px;width:84px;pointer-events:none;opacity:0;transition:opacity .25s}
.ok-d-glow.s0{left:0;background:linear-gradient(90deg,rgba(216,52,63,.62),rgba(216,52,63,.18) 45%,rgba(216,52,63,0))}
.ok-d-glow.s1{right:0;background:linear-gradient(270deg,rgba(40,84,214,.66),rgba(40,84,214,.18) 45%,rgba(40,84,214,0))}
.ok-d-vs{position:absolute;height:112px;display:flex;align-items:center;white-space:nowrap;color:${CREAM};background:${RED_CLOTH_BG};${CARVED}}
.ok-d-vs.s1{background:${CLOTH_BG}}
.ok-d-vs>i{position:absolute;left:0;right:0;height:3px;background:repeating-linear-gradient(90deg,rgba(255,213,104,.8) 0 16px,transparent 16px 27px)}
.ok-d-seal{position:absolute;left:${CX - 92}px;top:${640 - 92}px;width:184px;height:184px;background:var(--seal) center/100% 100% no-repeat;display:flex;align-items:center;justify-content:center;font-size:88px;line-height:1;color:${CREAM};text-shadow:0 -3px 0 rgba(90,6,18,.9),0 2px 0 rgba(255,160,150,.35);filter:drop-shadow(0 10px 12px rgba(8,6,30,.5))}
.ok-d-board{position:absolute;left:28px;width:664px;border-radius:20px;pointer-events:auto}
.ok-d-name{position:absolute;left:112px;width:440px;text-align:center;line-height:1;white-space:nowrap;color:${GOLD_TEXT};${CARVED}}
.ok-d-say{position:absolute;left:104px;width:456px;text-align:center;line-height:1;white-space:nowrap;color:${CREAM};${CARVED}}
.ok-d-arrow{position:absolute;width:76px;height:88px;border-radius:14px;display:grid;place-items:center;padding-bottom:3px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-d-med{position:absolute;width:78px;height:78px;border-radius:50%;display:grid;place-items:center;pointer-events:auto;cursor:pointer;touch-action:none;color:${CREAM};background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-d-med.no{color:#a48a64;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-d-med.won{color:${ON_GOLD};background:${GOLD_BG};box-shadow:${goldShadow(5)}}
.ok-d-med.on::after{content:'';position:absolute;inset:-9px;border-radius:50%;border:4px solid ${GOLD_TEXT};box-shadow:0 2px 0 rgba(40,18,4,.6)}
.ok-d-tray{position:absolute;left:32px;width:600px;height:66px;border-radius:12px;display:flex;align-items:center;justify-content:center;gap:12px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};font-size:29px;line-height:1;white-space:nowrap;color:${CREAM};${CARVED}}
.ok-d-tray>.dim{color:${CREAM_DIM}}
.ok-d-tray>.pay{color:${GOLD_TEXT};font-size:34px}
.ok-d-coin{width:36px;height:36px;flex:none;border-radius:50%;background:radial-gradient(circle at 36% 30%,#fff3b8,#ffce3a 55%,#c98412);box-shadow:0 0 0 3px #3b1f05}
.ok-d-flag{position:absolute;top:120px;width:236px;height:132px;display:flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;color:${CREAM};clip-path:polygon(0 0,100% 0,100% 100%,50% 86%,0 100%);padding-bottom:14px;${HEM};${CARVED}}
.ok-d-head{position:absolute;left:-14px;right:-14px;top:-36px;height:96px;display:flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;color:${CREAM};clip-path:polygon(0 0,100% 0,95.5% 50%,100% 100%,0 100%,4.500% 50%);${CARVED}}
.ok-d-head.red{background:${RED_CLOTH_BG}}
.ok-d-score{position:absolute;left:0;right:0;top:66px;height:112px;display:flex;align-items:center;justify-content:center;gap:30px;font-size:112px;line-height:1}
.ok-d-score>b{font-weight:inherit;min-width:74px;text-align:center;${LEAF_TEXT}}
.ok-d-score>b.no{background:none;color:${CREAM_DIM};filter:none;${CARVED}}
.ok-d-score>i{width:22px;height:60px;background:radial-gradient(circle at 50% 12px,${CREAM} 9px,transparent 10px),radial-gradient(circle at 50% 48px,${CREAM} 9px,transparent 10px);opacity:.8}
.ok-d-who{position:absolute;top:96px;width:176px;height:58px;display:flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;color:${CREAM};border-radius:4px;${CARVED}}
.ok-d-row{position:absolute;left:32px;width:600px;height:50px;border-radius:10px;display:flex;align-items:center;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};line-height:1;color:${CREAM};${CARVED}}
.ok-d-row>b{width:170px;text-align:center;font-weight:inherit;font-size:34px}
.ok-d-row>span{flex:1;text-align:center;font-size:27px;color:${CREAM_DIM}}
`;

let styled = false;
function injectDuelStyle(): void {
  if (styled) return;
  styled = true;
  injectKit();
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

export interface DuelUiHooks {
  /** a new duel (or the lobby again) in place of this world */
  open: (o: DuelOptions) => void;
  home: () => void;
  /** a world point in the HUD's logical px */
  point: (x: number, y: number) => { x: number; y: number };
  /** a word that rises at a point of the HUD */
  float: (x: number, y: number, text: string, o: { size: number; color: number; rise?: number; duration?: number }) => void;
}

export interface DuelUi {
  readonly resultShown: boolean;
  /** the arena: its page is the board's third tab */
  readonly arena: ArenaUi;
  /** a new world: everything of the last one goes; a duel's own pieces come up */
  reset(w: World): void;
  event(w: World, e: GameEvent): void;
  update(w: World, real: number): void;
  /** the match is over and in the save: the board under the winner */
  finish(w: World, out: DuelOutcome): void;
}

/** One target with a red and a blue arrow in its gold: the duel's emblem (the title's button wears it too). */
export function duelEmblem(size: number): string {
  // both arrows in the one gold: whose came first?
  const len = Math.round(size * 0.68);
  const at = size / 2;
  const arrow = (deg: number, feather: string): string => `<i style="position:absolute;left:${at}px;top:${at - 13}px;transform-origin:0 50%;transform:rotate(${deg}deg)">${arrowSvg(len, feather)}</i>`;
  return `<span style="position:relative;display:block;width:${size}px;height:${size}px;flex:none">${targetSvg(size)}${arrow(148, '#ff5a62')}${arrow(32, '#4f86ff')}</span>`;
}

export function createDuelUi(ui: Ui, layers: { hud: HTMLElement; menu: HTMLElement; result: HTMLElement }, hooks: DuelUiHooks): DuelUi {
  injectDuelStyle();
  const t = ui.t;
  const arena = createArenaUi(ui, { open: (o) => {
    // (the page again in another costume: no entrance)
    quiet = lobby !== null && o.lobby === true;
    hooks.open(o);
  }, home: hooks.home });
  let hud: HTMLElement | null = null;
  let lobby: HTMLElement | null = null;
  let versus: HTMLElement | null = null;
  let result: HTMLElement | null = null;
  let turnEl: HTMLElement | null = null;
  /** seconds the turn's pennon still hangs */
  let turnLeft = 0;
  let plates: { root: HTMLElement; tab: HTMLElement; hp: HTMLElement; lost: HTMLElement; pips: HTMLElement[]; wins: number }[] = [];
  let glows: HTMLElement[] = [];
  let clock: { root: HTMLElement; ring: HTMLElement; face: HTMLElement; text: string } | null = null;
  let swept = false;
  let turning = false;
  /** the lobby comes back after our own clouds: no entrance */
  let quiet = false;
  let coached = false;

  /** what a side is called: a colour with two players, else "You" and the rival's name */
  const nameOf = (d: DuelState, s: Side): string => (d.kind === 'two' ? t(s === 0 ? 'duel.red' : 'duel.blue') : s === 0 ? t('duel.you') : t(`rival.${RIVALS[d.rival]!.id}`));

  const tap = (fn: () => void) => (): void => {
    ui.audio.play('tap');
    fn();
  };

  function drop(): void {
    for (const e of [hud, lobby, versus, result]) e?.remove();
    hud = lobby = versus = result = turnEl = null;
    plates = [];
    glows = [];
    clock = null;
    swept = false;
    turnLeft = 0;
  }

  // ---------------------------------------------------------------- the lobby

  const go = (o: DuelOptions, dir: 1 | -1): void => {
    if (turning) return;
    turning = true;
    cloudSweep(layers.menu, dir, () => {
      turning = false;
      quiet = true;
      hooks.open({ ...o, lobby: true });
    });
  };

  function buildLobby(w: World): void {
    const d = w.duel!;
    const save = ui.game.save.data.arsenal.duel;
    const view = ui.view?.() ?? { top: 0, bottom: 1280 };
    const root = el('div', 'ok-group', layers.menu);
    lobby = root;
    const soft = quiet || calmMotion();
    quiet = false;
    const headY = Math.max(-400, view.top) + 66;
    ropes(root, 190, 340, headY - 40, 500);
    clothTitle(root, headY, t('duel.title'));
    roundButton(root, 64, headY, 92, 'home', ui.unlock, tap(hooks.home)).el.dataset.testid = 'duel-home';

    const H = 548;
    const y = Math.min(1500, view.bottom) - 22 - H;
    const board = el('div', 'ok-d-board ok-oak', root);
    board.style.cssText = `top:${y}px;height:${H}px`;
    board.dataset.ui = '1';
    const tabs: DuelKind[] = ['rival', 'two', 'arena'];
    segments<DuelKind>(board, 32, 28, 600, 74, [{ id: 'rival', label: t('duel.cpu'), testid: 'duel-tab-rival' }, { id: 'two', label: t('duel.two'), testid: 'duel-tab-two' }, { id: 'arena', label: t('arena.tab'), testid: 'duel-tab-arena' }], d.kind, ui.unlock, (k) => {
      ui.audio.play('tap');
      go(k === 'arena' ? arena.page() : k === 'two' ? { kind: 'two' } : { kind: 'rival', rival: nextRival(save) }, tabs.indexOf(k) > tabs.indexOf(d.kind) ? 1 : -1);
    });
    if (d.kind === 'arena') {
      arena.lobby(board);
      if (!soft) board.animate([{ transform: 'translateY(620px)' }, { transform: 'translateY(-10px)', offset: 0.75 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      return;
    }

    let open = true;
    if (d.kind === 'two') {
      const flag = (s: Side, x: number): HTMLElement => {
        const f = el('div', 'ok-d-flag', board);
        f.style.left = `${x}px`;
        f.style.background = s === 0 ? RED_CLOTH_BG : CLOTH_BG;
        fitText(el('span', '', f), nameOf(d, s), 46, 190);
        sway(f, 5200 + s * 500, 0.5);
        return f;
      };
      flag(0, 32);
      flag(1, 396);
      const em = el('div', '', board);
      em.style.cssText = 'position:absolute;left:278px;top:124px';
      em.innerHTML = duelEmblem(108);
      const line = (at: number, text: string): void => {
        const e = el('div', 'ok-d-say', board);
        e.style.cssText = `left:32px;width:600px;top:${at}px`;
        fitText(e, text, 31, 590);
      };
      line(290, t('duel.two.how'));
      line(338, t('duel.two.win'));
    } else {
      const r = RIVALS[d.rival]!;
      open = rivalOpen(save, d.rival);
      const wins = save.wins[d.rival] ?? 0;
      const step = (dir: 1 | -1): void => {
        ui.audio.play('tap');
        go({ kind: 'rival', rival: (d.rival + dir + RIVALS.length) % RIVALS.length }, dir);
      };
      for (const dir of [-1, 1] as const) {
        const a = el('div', 'ok-face ok-d-arrow', board);
        a.style.cssText = `top:124px;${dir < 0 ? 'left:28px' : 'right:28px'}`;
        a.innerHTML = svgIcon(dir < 0 ? 'left' : 'right', 42);
        a.dataset.testid = dir < 0 ? 'duel-prev' : 'duel-next';
        pressable(a, () => true, ui.unlock, () => step(dir));
      }
      const name = el('div', 'ok-d-name', board);
      name.style.top = '128px';
      fitText(name, nameOf(d, 1), 54, 436);
      const say = el('div', 'ok-d-say', board);
      say.style.top = '188px';
      fitText(say, t(`rival.${r.id}.line`), 28, 452);
      // the ladder: beaten ones in gold, the ones to come behind a lock
      const meds: HTMLElement[] = [];
      RIVALS.forEach((_, i) => {
        const won = (save.wins[i] ?? 0) > 0;
        const can = rivalOpen(save, i);
        const m = el('div', `ok-d-med${won ? ' won' : can ? '' : ' no'}${i === d.rival ? ' on' : ''}`, board);
        m.style.cssText = `left:${CX - 28 - 39 + (i - 2) * 112}px;top:242px`;
        m.innerHTML = svgIcon(won ? 'star' : !can ? 'lock' : i === RIVALS.length - 1 ? 'crown' : 'swords', 40);
        m.dataset.testid = `duel-rival-${i}`;
        pressable(m, () => i !== d.rival, ui.unlock, () => {
          ui.audio.play('tap');
          go({ kind: 'rival', rival: i }, i > d.rival ? 1 : -1);
        });
        meds.push(m);
      });
      if (!soft) popIn(meds, 240, 60);
      const tray = el('div', 'ok-d-tray', board);
      tray.style.top = '344px';
      tray.dataset.testid = 'duel-prize';
      if (!open) {
        tray.innerHTML = svgIcon('lock', 30);
        el('span', 'dim', tray).textContent = t('duel.locked', { r: t(`rival.${RIVALS[d.rival - 1]!.id}`) });
      } else {
        const paid = duelPaidLeft(ui.game.save.data, todayKey()) > 0;
        el('span', 'dim', tray).textContent = wins > 0 ? t('duel.wins', { n: wins }) : t('duel.prize');
        if (paid) {
          el('i', 'ok-d-coin', tray);
          el('span', 'pay', tray).textContent = `+${r.coins}`;
        } else if (wins > 0) el('span', 'dim', tray).textContent = t('duel.paidOut');
        if (wins <= 0) knock(iconCanvas(tray, 72, 58, (g) => drawChestIcon(g, 'wood', 36, 31, 0.76)), 3000, 1000);
      }
    }
    const start = button(board, 332, H - 74, t('duel.start'), ui.unlock, () => {
      if (turning || !ui.game.beginDuel()) return;
      ui.audio.playPreset(SFX.drum);
      leaveLobby();
    }, { width: 600, height: 108, fontSize: 60 });
    start.el.dataset.testid = 'duel-start';
    start.setEnabled(open);
    if (open) shineLoop(start.el, 3800, 1200);
    if (!soft) board.animate([{ transform: 'translateY(620px)' }, { transform: 'translateY(-10px)', offset: 0.75 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }

  function leaveLobby(): void {
    const l = lobby;
    lobby = null;
    if (!l) return;
    l.style.pointerEvents = 'none';
    for (const e of Array.from(l.querySelectorAll<HTMLElement>('[data-ui]'))) {
      e.removeAttribute('data-ui');
      e.style.pointerEvents = 'none';
    }
    if (calmMotion()) l.remove();
    else l.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(120px)' }], { duration: 200, easing: EASE.cubicIn, fill: 'forwards' }).onfinish = () => l.remove();
  }

  // ---------------------------------------------------------------- versus

  function buildVersus(w: World): void {
    const d = w.duel!;
    const root = el('div', 'ok-group', layers.menu);
    versus = root;
    const calm = calmMotion();
    // the rope the two halves meet at
    const rope = el('div', 'ok-rule', root);
    rope.style.cssText = 'position:absolute;left:-60px;width:840px;top:633px';
    const strips = ([1, 0] as const).map((s) => {
      const v = el('div', `ok-d-vs s${s}`, root);
      const name = nameOf(d, s);
      const size = name.length > 11 ? 62 : 74;
      const slant = s === 1 ? 'polygon(0 0,100% 0,calc(100% - 46px) 100%,0 100%)' : 'polygon(46px 0,100% 0,100% 100%,0 100%)';
      v.style.cssText = `${s === 1 ? `left:-60px;top:${640 - 182}px;padding:0 96px 6px 92px` : `right:-60px;top:${640 + 7 + 24}px;padding:0 92px 6px 96px`};clip-path:${slant}`;
      fitText(el('span', '', v), name, size, 470);
      for (const at of ['top:10px', 'bottom:10px']) el('i', '', v).style.cssText = at;
      return v;
    });
    const seal = el('div', 'ok-d-seal', root);
    seal.textContent = t('duel.vs');
    if (calm) return;
    strips.forEach((v, i) => v.animate([{ transform: `translateX(${i === 0 ? -640 : 640}px)` }, { transform: `translateX(${i === 0 ? 16 : -16}px)`, offset: 0.7 }, { transform: 'none' }], { duration: 360, easing: 'ease-out' }));
    rope.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 260, easing: EASE.cubicOut });
    seal.animate([{ transform: 'scale(3.2) rotate(-24deg)', opacity: 0 }, { transform: 'scale(.9) rotate(-5deg)', opacity: 1, offset: 0.72 }, { transform: 'rotate(-8deg)', opacity: 1 }], { delay: 300, duration: 280, easing: EASE.cubicIn, fill: 'both' });
    window.setTimeout(() => {
      if (versus !== root) return;
      ui.audio.playPreset(SFX.slam);
      sparkle(root, CX, 640, { n: 14, reach: 230, ring: 170, colors: [PALETTE.gold, PALETTE.white, 0xd8343f, 0x3f74e8] });
    }, 520);
  }

  function leaveVersus(): void {
    const v = versus;
    versus = null;
    if (!v) return;
    if (calmMotion()) {
      v.remove();
      return;
    }
    v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).onfinish = () => v.remove();
  }

  // ---------------------------------------------------------------- the match

  function buildHud(w: World): void {
    const d = w.duel!;
    const root = el('div', 'ok-group', layers.hud);
    hud = root;
    glows = [0, 1].map((s) => el('div', `ok-d-glow s${s}`, root));
    plates = ([0, 1] as const).map((s) => {
      const box = el('div', 'ok-group', root);
      const x = s === 0 ? 16 : 420;
      const tab = el('div', `ok-d-tab s${s}`, box);
      tab.style.left = `${x + 16}px`;
      fitText(el('b', '', tab), nameOf(d, s), 34, 142);
      const pips = Array.from({ length: DUEL.wins }, () => el('i', 'ok-d-pip', tab));
      ropes(box, x, 284, 36, 500);
      const plate = el('div', `ok-d-plate s${s}`, box);
      plate.style.left = `${x}px`;
      const slot = el('div', 'slot', plate);
      const lost = el('i', 'lost', slot);
      const hp = el('i', 'hp', slot);
      if (!calmMotion()) hang(box, s * 70, 200);
      return { root: plate, tab, hp, lost, pips, wins: 0 };
    });
    const c = el('div', 'ok-d-clock', root);
    const ring = el('i', '', c);
    const face = el('b', '', c);
    if (!calmMotion()) hang(c, 40, 200);
    clock = { root: c, ring, face, text: '' };
  }

  function dropTurn(): void {
    const e = turnEl;
    turnEl = null;
    turnLeft = 0;
    if (!e) return;
    if (calmMotion()) {
      e.remove();
      return;
    }
    const s = e.dataset.side === '1' ? 1 : -1;
    e.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${s * 460}px)`, opacity: 0.4 }], { duration: 200, easing: EASE.cubicIn, fill: 'forwards' }).onfinish = () => e.remove();
  }

  /** The hand-over: a pennon in the side's colour, from its side of the screen. */
  function sayTurn(d: DuelState, side: Side, golden: boolean): void {
    dropTurn();
    if (!hud) return;
    const mine = human(d, side);
    const text = golden ? t('duel.golden') : d.kind === 'two' ? t('duel.turn', { n: nameOf(d, side) }) : mine ? t('duel.yourTurn') : t('duel.turn', { n: nameOf(d, side) });
    const box = el('div', 'ok-group', hud);
    box.dataset.side = String(side);
    box.dataset.testid = 'duel-turn';
    const p = el('div', `ok-d-turn s${side}${golden ? ' gold' : ''}`, box);
    fitText(el('span', '', p), text, 52, 470);
    for (const at of ['top:9px', 'bottom:9px']) el('i', '', p).style.cssText = at;
    // one line under it: what the golden arrow does, a hurt arm, or (once) how to shoot
    const line = golden ? (d.kind === 'two' ? `${t('duel.turn', { n: nameOf(d, side) })}. ${t('duel.goldenSub')}` : t('duel.goldenSub')) : mine && d.shaky[side] ? t('duel.sway') : mine && !coached ? t('title.drag') : '';
    if (mine) coached = true;
    if (line) {
      const l = el('div', 'ok-d-line', box);
      fitText(l, line, 28, 600);
      l.style.cssText += side === 0 ? ';left:22px' : ';right:22px';
    }
    turnEl = box;
    turnLeft = golden ? 2 : line ? 2.2 : 1.25;
    if (!calmMotion()) box.animate([{ transform: `translateX(${side === 0 ? -520 : 520}px)` }, { transform: `translateX(${side === 0 ? 14 : -14}px)`, offset: 0.72 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    ui.audio.playPreset(golden ? SFX.ready : SFX.thock, { volume: golden ? 1 : 0.6, pitch: side === 0 ? 0 : 4 });
  }

  function syncHud(w: World): void {
    const d = w.duel!;
    if (!hud || !clock) return;
    const live = w.phase === 'play' && (d.stage === 'turn' || d.stage === 'aim');
    ([0, 1] as const).forEach((s) => {
      const p = plates[s]!;
      const a = s === 0 ? w.player : w.enemies[0]!;
      const width = `${((100 * Math.max(0, a.hp)) / a.maxHp).toFixed(1)}%`;
      if (p.hp.style.width !== width) {
        p.hp.style.width = p.lost.style.width = width;
        if (a.hp < a.maxHp) pop(p.root, 1.06, 300);
      }
      while (p.wins < d.wins[s]) {
        const pip = p.pips[p.wins++]!;
        pip.innerHTML = targetSvg(38);
        pop(pip, 1.7, 520);
      }
      // the side that shoots is lit, the other waits in the shade
      const f = live && s !== d.side ? 'brightness(.72) saturate(.8)' : '';
      if (p.root.style.filter !== f) p.root.style.filter = p.tab.style.filter = f;
      const g = live && s === d.side && d.kind === 'two' ? '1' : '0';
      if (glows[s]!.style.opacity !== g) glows[s]!.style.opacity = g;
    });
    const timed = live && human(d, d.side);
    const k = timed ? d.clock / DUEL.clock : 1;
    const hot = timed && d.clock <= 5;
    const col = d.golden ? css(PALETTE.gold) : hot ? '#ff5a4e' : d.side === 0 ? '#e5485a' : '#5b8cf4';
    clock.ring.style.background = `conic-gradient(${col} ${(k * 360).toFixed(0)}deg,#1c0e06 0)`;
    clock.root.classList.toggle('hot', hot);
    const text = timed ? String(Math.ceil(d.clock - 1e-6)) : '';
    if (text !== clock.text || (!text && !clock.face.firstChild)) {
      clock.text = text;
      if (text) clock.face.textContent = text;
      else clock.face.innerHTML = svgIcon('swords', 40);
      if (hot && text) {
        pop(clock.root, 1.14, 260);
        ui.audio.playPreset(SFX.tick, { volume: 0.8 });
      }
    }
  }

  // ---------------------------------------------------------------- the result

  function finish(w: World, out: DuelOutcome): void {
    const d = w.duel!;
    result?.remove();
    dropTurn();
    const root = el('div', 'ok-group', layers.result);
    result = root;
    root.dataset.testid = 'duel-result';
    const two = out.kind === 'two';
    const won = two || out.winner === 0;
    const view = ui.view?.() ?? { top: 0, bottom: 1280 };
    const extra = out.coins > 0 || out.first;
    const H = 318 + (extra ? 80 : 0);
    // the buttons under the board, the board under the winner
    const by = Math.min(1440, view.bottom) - 24;
    const y = by - 262 - H;
    const rig = el('div', 'ok-group', root);
    const board = el('div', 'ok-d-board ok-oak', rig);
    board.style.cssText = `top:${y}px;height:${H}px`;
    board.dataset.ui = '1';
    const head = el('div', `ok-cloth ok-d-head${out.winner === 0 ? ' red' : ''}`, board);
    fitText(el('span', '', head), two ? t('duel.winner', { n: nameOf(d, out.winner) }) : t(won ? 'duel.win' : 'duel.lose'), 58, 560);
    unfurl(head, 200, 260);
    for (const s of [0, 1] as const) {
      const who = el('div', 'ok-d-who', board);
      who.style.cssText = `${s === 0 ? 'left:32px' : 'right:32px'};background:${s === 0 ? RED_CLOTH_BG : CLOTH_BG}`;
      fitText(el('span', '', who), nameOf(d, s), 34, 158);
    }
    const sc = el('div', 'ok-d-score', board);
    sc.dataset.testid = 'duel-score';
    el('b', out.winner === 0 ? '' : 'no', sc).textContent = String(out.wins[0]);
    el('i', '', sc);
    el('b', out.winner === 1 ? '' : 'no', sc).textContent = String(out.wins[1]);
    const row = (at: number, a: string, label: string, b: string): HTMLElement => {
      const r = el('div', 'ok-d-row', board);
      r.style.top = `${at}px`;
      el('b', '', r).textContent = a;
      el('span', '', r).textContent = label;
      el('b', '', r).textContent = b;
      return r;
    };
    const rows = [row(186, `${d.landed[0]}/${d.loosed[0]}`, t('duel.hits'), `${d.landed[1]}/${d.loosed[1]}`), row(244, String(d.heads[0]), t('duel.heads'), String(d.heads[1]))];
    if (extra) {
      const tray = el('div', 'ok-d-tray', board);
      tray.style.top = '308px';
      tray.dataset.testid = 'duel-reward';
      if (out.coins > 0) {
        el('i', 'ok-d-coin', tray);
        const pay = el('span', 'pay', tray);
        pay.textContent = `+${out.coins}`;
        window.setTimeout(() => {
          if (!pay.isConnected) return;
          countTo(pay, 0, out.coins, 500, (n) => `+${Math.round(n)}`);
          ui.audio.playPreset(SFX.loot);
        }, 620);
      }
      if (out.first) {
        knock(iconCanvas(tray, 72, 58, (g) => drawChestIcon(g, 'wood', 36, 31, 0.76)), 2600, 900);
        el('span', '', tray).textContent = `+1`;
      }
      if (out.opened >= 0) {
        const n = el('span', '', tray);
        fitText(n, t('duel.opened', { r: t(`rival.${RIVALS[out.opened]!.id}`) }), 28, 340);
      }
      rows.push(tray);
    }
    const again = (): void => hooks.open(two ? { kind: 'two' } : { kind: 'rival', rival: out.rival });
    const pick = (rival: number) => (): void => hooks.open({ kind: 'rival', rival, lobby: true });
    const next = out.opened >= 0;
    const main = button(root, CX, by - 184, t(next ? 'duel.next' : 'duel.rematch'), ui.unlock, tap(next ? pick(out.opened) : again), { width: 660, height: 112, fontSize: 54 });
    main.el.dataset.testid = next ? 'duel-next-rival' : 'duel-rematch';
    const left = button(root, CX - 168, by - 56, t(two || !next ? 'duel.pick' : 'duel.rematch'), ui.unlock, tap(two || !next ? pick(nextRival(ui.game.save.data.arsenal.duel)) : again), { width: 324, height: 96, fontSize: 40, variant: 'secondary' });
    left.el.dataset.testid = 'duel-second';
    const right = button(root, CX + 168, by - 56, t('duel.menu'), ui.unlock, tap(hooks.home), { width: 324, height: 96, fontSize: 40, variant: 'secondary' });
    right.el.dataset.testid = 'duel-menu';
    if (won) shineLoop(main.el, 3600, 1500);
    ui.audio.play(won ? 'win' : 'lose');
    if (calmMotion()) return;
    rig.animate([{ transform: 'translateY(760px)' }, { transform: 'translateY(-12px)', offset: 0.72 }, { transform: 'none' }], { duration: 440, easing: 'ease-out' });
    rows.forEach((r, i) => r.animate([{ transform: 'translateX(-26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: 420 + i * 80, duration: 240, easing: EASE.cubicOut, fill: 'backwards' }));
    [main, left, right].forEach((b, i) => b.el.animate([{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: 320 + i * 60, duration: 260, easing: EASE.backOut, fill: 'backwards' }));
    if (won) {
      sunburst(board, 332, 122, 420, PALETTE.gold, 2400, sc);
      confetti(root, CX, y - 120, 620, 34);
    }
  }

  return {
    get resultShown() {
      return result !== null;
    },
    arena,
    reset(w) {
      drop();
      const d = w.duel;
      if (d?.kind !== 'arena' || d.stage !== 'lobby') arena.leaveLobby();
      arena.reset(w);
      if (!d) return;
      if (d.kind === 'two') coached = false;
      if (d.stage === 'lobby') buildLobby(w);
    },
    event(w, e) {
      const d = w.duel;
      if (!d) return;
      if (d.arena) return arena.event(w, e);
      switch (e.t) {
        case 'duelRound':
          leaveVersus();
          if (!hud) buildHud(w);
          ui.audio.playPreset(SFX.drum);
          voice.banner({ low: true, text: t('duel.round', { n: e.round + 1 }), sub: t('duel.first', { g: t(`ground.${e.ground}`), n: nameOf(d, e.first) }) });
          break;
        case 'duelTurn':
          voice.clear();
          // (the golden arrow is announced once, by its first turn)
          sayTurn(d, e.side, e.golden && d.goldenShots === 0);
          break;
        case 'duelLate': {
          const a = e.side === 0 ? w.player : w.enemies[0]!;
          const p = hooks.point(a.anchorX, a.anchorY - 210);
          hooks.float(Math.max(170, Math.min(550, p.x)), p.y, t('duel.late'), { size: 46, color: PALETTE.danger });
          ui.audio.playPreset(SFX.cancel);
          break;
        }
        case 'duelNear': {
          const p = hooks.point(e.x, e.y - 70);
          hooks.float(Math.max(150, Math.min(570, p.x)), p.y, t('duel.near'), { size: 46, color: PALETTE.cream });
          ui.audio.playPreset(SFX.whistle, { volume: 0.7, pitch: 5 });
          break;
        }
        case 'duelDown': {
          dropTurn();
          const you = d.kind === 'rival' && e.winner === 0;
          voice.banner({ low: true, text: you ? t('duel.roundYou') : t('duel.roundTo', { n: nameOf(d, e.winner) }), sub: e.cause === 'points' ? t(w.player.hp === w.enemies[0]?.hp ? 'duel.even' : 'duel.points') : null, red: e.winner === 0 });
          ui.audio.play('win', { volume: 0.5 });
          break;
        }
        default:
          break;
      }
    },
    update(w, real) {
      arena.update(w, real);
      const d = w.duel;
      if (!d || d.arena) return;
      if (d.stage === 'intro' && !versus) {
        leaveLobby();
        buildVersus(w);
      } else if (d.stage !== 'intro' && versus) leaveVersus();
      if (turnLeft > 0) {
        turnLeft -= real;
        // it hangs until its time is up or the string is drawn
        const a = d.side === 0 ? w.player : w.enemies[0]!;
        if (turnLeft <= 0 || (d.stage === 'aim' && a.draw > 0.3) || d.stage === 'fly') dropTurn();
      }
      // clouds close over the change of ground
      if (d.stage === 'down' && d.winner < 0) {
        if (!swept && d.t >= DUEL.down - 0.2) {
          swept = true;
          cloudSweep(layers.hud, d.round % 2 ? -1 : 1, () => undefined);
        }
      } else swept = false;
      syncHud(w);
    },
    finish,
  };
}
