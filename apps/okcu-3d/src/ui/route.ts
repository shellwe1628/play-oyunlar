/**
 * The adventure map (sim/routes.ts): after some stages the road forks, and a map comes down on its
 * ropes with three stops on it: an elite, a treasure or a rest, and always the plain fight. A tap
 * inks the road to that stop, the marker walks it, a wax seal is stamped, then the stage starts.
 *
 * It works on plain data, so it knows nothing of the world:
 *
 *   const route = createRoute(ui, parent, { pick: (i) => game.pickRoute(i), opened: () => … });
 *   route.sync({ stage: 3, stops: ['elite', 'rest', 'fight'] });  // every frame while the fork is open
 *   route.sync(null);                                             // else (picked, a new world)
 *
 * `stage` is the stage being chosen for (1 … 7), `stops` the offer in its own order; `pick` gets the
 * index into it. The numbers in the texts are the simulation's (`stopParams`).
 */
import { SFX } from '@okcu/sfx';
import { stopParams, type StopId } from '@sim/routes';
import { calmMotion, EASE, el, fitText, pressable } from './dom';
import { hang } from './juice';
import { svgIcon } from './icons';
import { clothTitle, injectKit, ropes, targetSvg } from './kit';
import type { Ui } from './screens';
import { BOARD_BG, boardShadow } from './theme';
import { STOP_ICON } from './track';

export interface RouteOffer {
  stage: number;
  stops: readonly StopId[];
}

export interface RouteHooks {
  pick: (index: number) => void;
  /** the map just came down (the HUD clears its texts) */
  opened: () => void;
}

export interface RouteScreen {
  readonly open: boolean;
  sync(o: RouteOffer | null): void;
  close(): void;
}

const X = 28;
const WIDTH = 664;
const TOP = 290;
const HEIGHT = 760;
/** the map sheet inside the board, and the three stops' columns on it */
const SHEET = { x: 26, y: 28, w: WIDTH - 52, h: HEIGHT - 56 };
const COL = SHEET.w / 3;
const START = { x: SHEET.w / 2, y: SHEET.h - 76 };
const INK = '#4a2510';
/** each stop's paint on the map: the seal's face behind its emblem */
const TINT: Record<StopId, string> = { fight: '#3a58b4', elite: '#c1303b', chest: '#d58716', rest: '#3d8c47' };

const STYLE = `
.ok-rt-board{position:absolute;left:${X}px;top:${TOP}px;width:${WIDTH}px;height:${HEIGHT}px;border-radius:18px;background:${BOARD_BG};box-shadow:${boardShadow(12)}}
.ok-rt-sheet{position:absolute;left:${SHEET.x}px;top:${SHEET.y}px;width:${SHEET.w}px;height:${SHEET.h}px;color:${INK};background:var(--grain),radial-gradient(ellipse at 50% 45%,#f6e7bf 40%,#e6cc92 78%,#c79f5f);clip-path:polygon(0 1%,9% 0,24% .8%,41% 0,63% .9%,82% 0,100% .7%,99.2% 18%,100% 39%,99.1% 61%,100% 83%,99.3% 100%,78% 99.2%,57% 100%,36% 99.1%,17% 100%,.8% 99.3%,0 78%,.9% 55%,0 31%)}
.ok-rt-sheet>svg{position:absolute;left:0;top:0;overflow:visible}
.ok-rt-next{position:absolute;left:0;right:0;top:34px;text-align:center;line-height:1;white-space:nowrap}
.ok-rt-stop{position:absolute;top:92px;width:${COL}px;height:${SHEET.h - 226}px;pointer-events:auto;cursor:pointer;touch-action:none;transition:transform .11s ease-out}
.ok-rt-stop.down{transform:translateY(5px)}
.ok-rt-em{position:absolute;left:50%;top:14px;width:148px;height:148px;margin-left:-74px;border-radius:50%;display:grid;place-items:center;color:#fff3d6;background:var(--grain),radial-gradient(circle at 36% 28%,rgba(255,255,255,.4),rgba(255,255,255,0) 55%),var(--c);box-shadow:inset 0 0 0 5px rgba(255,236,190,.55),inset 0 -8px 0 rgba(30,10,6,.28),0 0 0 6px #6a4022,0 0 0 9px #2b160a,0 10px 0 5px #2b160a,0 16px 14px rgba(60,30,8,.45)}
.ok-rt-em>svg{filter:drop-shadow(0 3px 0 rgba(30,10,6,.6))}
.ok-rt-nm{position:absolute;left:4px;right:4px;top:192px;text-align:center;line-height:1;white-space:nowrap}
.ok-rt-ds{position:absolute;left:9px;right:9px;top:242px;text-align:center;font-size:29px;line-height:1.12}
.ok-rt-me{position:absolute;left:${START.x - 38}px;top:${START.y - 38}px;filter:drop-shadow(0 6px 5px rgba(60,30,8,.5))}
.ok-rt-seal{position:absolute;left:50%;top:98px;margin-left:10px;width:92px;height:92px}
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

/** The road to column `i`: a bend out of the start, straight up between the texts, into the emblem. */
function road(i: number): string {
  const x = COL * (i + 0.5);
  return `M${START.x} ${START.y - 44}C${START.x} ${START.y - 110} ${x} ${START.y - 70} ${x} ${START.y - 132}`;
}

export function createRoute(ui: Ui, parent: HTMLElement, hooks: RouteHooks): RouteScreen {
  injectStyle();
  const t = ui.t;
  let root: HTMLElement | null = null;
  let picked = false;
  let timer = 0;

  function close(): void {
    window.clearTimeout(timer);
    root?.remove();
    root = null;
    picked = false;
  }

  function build(o: RouteOffer): void {
    const calm = calmMotion();
    const r = el('div', 'ok-group', parent);
    root = r;
    r.dataset.testid = 'route-map';
    const scrim = el('div', 'ok-scrim', r);
    scrim.dataset.ui = '1';
    const rig = el('div', 'ok-group', r);
    ropes(rig, X, WIDTH, TOP + 8, 1500);
    const board = el('div', 'ok-rt-board', rig);
    clothTitle(rig, 232, t('route.title'));
    const sheet = el('div', 'ok-rt-sheet', board);
    fitText(el('div', 'ok-rt-next', sheet), t('route.next', { n: o.stage }), 36, 500);
    const cols = o.stops.length;
    const svg = o.stops.map((_, i) => `<path d="${road(i)}" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 17" opacity=".6"/><path class="go" d="${road(i)}" pathLength="1" fill="none" stroke="#c1303b" stroke-width="9" stroke-linecap="round" stroke-dasharray="1" stroke-dashoffset="1" visibility="hidden"/>`).join('');
    sheet.insertAdjacentHTML('afterbegin', `<svg width="${SHEET.w}" height="${SHEET.h}" aria-hidden="true">${hills()}${svg}</svg>`);
    const me = el('div', 'ok-rt-me', sheet);
    me.innerHTML = targetSvg(76);
    const stops = o.stops.map((id, i) => {
      const s = el('div', 'ok-rt-stop', sheet);
      s.dataset.testid = `route-${id}`;
      s.style.left = `${(COL * (3 - cols)) / 2 + COL * i}px`;
      const em = el('div', 'ok-rt-em', s);
      em.style.setProperty('--c', TINT[id]);
      em.innerHTML = svgIcon(STOP_ICON[id], 86);
      fitText(el('div', 'ok-rt-nm', s), t(`route.${id}.name`), 44, COL - 12);
      const ds = el('div', 'ok-rt-ds', s);
      ds.textContent = t(`route.${id}.desc`, stopParams(id));
      pressable(s, () => !picked, ui.unlock, () => choose(i));
      return s;
    });
    if (!calm) {
      hang(rig, 0, 420);
      stops.forEach((s, i) => s.animate([{ transform: 'translateY(26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: 200 + i * 60, duration: 220, easing: EASE.cubicOut, fill: 'backwards' }));
    }
    ui.audio.playPreset(SFX.thock, { volume: 0.7 });

    const choose = (i: number): void => {
      if (picked || root !== r) return;
      picked = true;
      ui.audio.playPreset(SFX.pick);
      const seal = el('div', 'ok-seal ok-rt-seal', stops[i]);
      seal.innerHTML = svgIcon('check', 46);
      stops.forEach((s, n) => {
        if (n !== i) s.animate([{ opacity: 1 }, { opacity: 0.35 }], { duration: 160, fill: 'forwards' });
      });
      if (!calm) {
        const line = sheet.querySelectorAll<SVGPathElement>('path.go')[i]!;
        line.setAttribute('visibility', 'visible');
        line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 260, easing: EASE.cubicOut, fill: 'forwards' });
        const dx = COL * (i + 0.5) - START.x;
        me.animate([{ transform: 'none' }, { transform: `translate(${dx * 0.4}px,-76px) scale(.92)`, offset: 0.5 }, { transform: `translate(${dx}px,-150px) scale(.8)` }], { duration: 280, easing: EASE.cubicOut, fill: 'forwards' });
        seal.animate([{ transform: 'scale(2.6) rotate(-30deg)', opacity: 0 }, { transform: 'scale(.9) rotate(4deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { delay: 200, duration: 200, easing: 'ease-in', fill: 'backwards' });
        window.setTimeout(() => {
          if (root !== r) return;
          ui.audio.playPreset(SFX.slam, { volume: 0.7 });
          ui.stage.shake(0.14);
        }, 330);
        rig.animate([{ transform: 'none' }, { transform: 'translateY(-1500px)' }], { delay: 520, duration: 240, easing: EASE.cubicIn, fill: 'forwards' });
        scrim.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 560, duration: 200, fill: 'forwards' });
      }
      timer = window.setTimeout(() => {
        if (root !== r) return;
        close();
        hooks.pick(i);
      }, calm ? 120 : 760);
    };
  }

  return {
    get open() {
      return root !== null;
    },
    sync(o) {
      if (!o || o.stops.length === 0) {
        if (root) close();
        return;
      }
      if (root) return;
      hooks.opened();
      build(o);
    },
    close,
  };
}

/** Faint hills, a compass and waves drawn on the sheet. */
function hills(): string {
  const s = `fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".32"`;
  const y = SHEET.h - 60;
  return `<g ${s}><path d="M34 ${y}l34-52 22 30 18-24 32 46M52 ${y - 28}l16 8M${SHEET.w - 150} ${y}l30-44 20 26 22-34 38 52"/><circle cx="${SHEET.w - 60}" cy="${y - 118}" r="26"/><path d="M${SHEET.w - 60} ${y - 152}l8 34-8 34-8-34zM${SHEET.w - 94} ${y - 118}h68"/><path d="M30 ${y - 104}q12-12 24 0t24 0 24 0M42 ${y - 84}q12-12 24 0t24 0"/></g><path d="M20 64H${SHEET.w * 0.24}M${SHEET.w * 0.76} 64H${SHEET.w - 20}" ${s}/>`;
}
