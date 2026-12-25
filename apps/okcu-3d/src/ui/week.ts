/**
 * The weekly gift calendar's board (rules: sim/weekly.ts on core's weekly.ts): seven gifts in a row,
 * one per local day, the last a golden chest. A taken day has an arrow in its target, today's stands
 * out in gold leaf and pays on a tap (or with the button).
 *
 * Plain data in, one callback out:
 *
 *   const week = createWeek(ui, parent, { gifts: WEEK_GIFTS, view: () => weekView(save, today), claim });
 *   week.draw();   // again after a change of the save, or at midnight
 *
 * `claim` applies today's gift to the save and says whether it was given; the board stamps the day
 * and draws itself again.
 */
import { drawCoin } from '@okcu/scenes/icons';
import type { WeekGift, WeekView } from '@sim/weekly';
import { calmMotion, EASE, el, fitText, iconCanvas, pressable } from './dom';
import { num } from './fmt';
import { knock, shineLoop } from './juice';
import { arrowSvg, targetSvg } from './kit';
import type { Ui } from './screens';
import { drawChestIcon } from './shop';
import { BOARD_BG, boardShadow, CARVED, CREAM, CREAM_DIM, GOLD_BG, goldShadow, ON_GOLD, SLOT_BG, SLOT_SHADOW } from './theme';
import { drawShard } from './weapons';

export interface WeekHooks {
  gifts: readonly WeekGift[];
  view: () => WeekView;
  /** take today's gift; false when there was nothing to take. `cell` is where it lies (a coin flight's start). */
  claim: (cell: HTMLElement) => boolean;
}

export interface WeekBoard {
  el: HTMLElement;
  draw(): void;
}

const STYLE = `
.ok-wk{position:relative;flex:none;border-radius:14px;padding:14px 18px 20px;background:${BOARD_BG};box-shadow:${boardShadow(8)}}
.ok-wk-top{display:flex;align-items:center;justify-content:space-between;gap:14px;height:56px;padding:0 14px}
.ok-wk-top>b{font-weight:inherit;font-size:34px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-wk-top>span{font-size:25px;line-height:1.05;color:#f1dfba;text-align:right;${CARVED}}
.ok-wk-go{position:relative;height:54px;min-width:210px;padding:0 20px 3px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:30px;line-height:1;white-space:nowrap;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-wk-row{display:flex;gap:8px;margin-top:10px}
.ok-wk-d{position:relative;flex:1;min-width:0;height:128px;border-radius:9px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:8px 0 9px;font-size:23px;line-height:1;color:${CREAM_DIM};white-space:nowrap}
.ok-wk-d.big{flex:1.35}
.ok-wk-d>em{font-style:normal;font-size:25px;color:${CREAM}}
.ok-wk-d.today{background:${GOLD_BG};box-shadow:${goldShadow(6)};color:${ON_GOLD};pointer-events:auto;cursor:pointer;touch-action:none;transform:translateY(-4px)}
.ok-wk-d.today>em{color:${ON_GOLD}}
.ok-wk-d.next{box-shadow:${SLOT_SHADOW},0 0 0 3px #b98a4c}
.ok-wk-hit{position:relative;width:64px;height:64px}
.ok-wk-hit>i{position:absolute;left:34px;top:30px;transform-origin:0 50%;transform:translateY(-50%) rotate(42deg)}
`;

let styled = false;
function injectStyle(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

export function createWeek(ui: Ui, parent: HTMLElement, hooks: WeekHooks): WeekBoard {
  injectStyle();
  const t = ui.t;
  const board = el('div', 'ok-wk', parent);
  board.dataset.testid = 'week-board';

  function gift(host: HTMLElement, g: WeekGift): void {
    if (g.kind === 'chest') {
      knock(iconCanvas(host, 92, 64, (c) => drawChestIcon(c, g.chest, 46, 34, 0.95)), 4200, 1500);
      return;
    }
    if (g.kind === 'coins') iconCanvas(host, 56, 50, (c) => drawCoin(c.phaser, 28, 25, 20));
    else iconCanvas(host, 44, 50, (c) => drawShard(c, 22, 25, 1.5));
    el('em', '', host).textContent = num(g.n);
  }

  function take(cell: HTMLElement): void {
    if (!hooks.claim(cell)) return;
    draw();
    const now = board.querySelectorAll<HTMLElement>('.ok-wk-hit');
    const arrow = now[now.length - 1]?.querySelector<HTMLElement>('i');
    if (arrow && !calmMotion()) arrow.animate([{ transform: 'translateY(-50%) rotate(42deg) translateX(240px)', opacity: 0 }, { transform: 'translateY(-50%) rotate(42deg)', opacity: 1, offset: 0.45 }, { transform: 'translateY(-50%) rotate(49deg)', offset: 0.6 }, { transform: 'translateY(-50%) rotate(38deg)', offset: 0.78 }, { transform: 'translateY(-50%) rotate(42deg)' }], { duration: 420, easing: EASE.cubicOut });
  }

  function draw(): void {
    board.replaceChildren();
    const v = hooks.view();
    const top = el('div', 'ok-wk-top', board);
    fitText(el('b', '', top), t('week.title'), 34, 330);
    const row = el('div', 'ok-wk-row', board);
    let today: HTMLElement | null = null;
    hooks.gifts.forEach((g, i) => {
      const state = v.cells[i]!;
      const d = el('div', `ok-wk-d ${state}${g.kind === 'chest' ? ' big' : ''}`, row);
      d.dataset.testid = `week-day-${i + 1}`;
      d.dataset.state = state;
      fitText(el('span', '', d), t('week.day', { n: i + 1 }), 23, g.kind === 'chest' ? 100 : 76);
      if (state === 'taken') {
        const hit = el('div', 'ok-wk-hit', d);
        hit.innerHTML = targetSvg(64);
        el('i', '', hit).innerHTML = arrowSvg(58);
        el('span', '', d).textContent = ' ';
      } else {
        gift(d, g);
        if (g.kind === 'chest') el('span', '', d).textContent = ' ';
      }
      if (state === 'today') {
        today = d;
        pressable(d, () => hooks.view().open, ui.unlock, () => take(d));
      }
    });
    const cell = today as HTMLElement | null;
    if (cell) {
      const go = el('div', 'ok-face gold ok-wk-go', top);
      go.dataset.testid = 'week-claim';
      fitText(el('span', '', go), t('week.claim'), 30, 230);
      shineLoop(go, 3600, 1200);
      pressable(go, () => hooks.view().open, ui.unlock, () => take(cell));
    } else fitText(el('span', '', top), t('week.tomorrow'), 25, 290);
    board.title = t('week.note');
  }

  draw();
  return { el: board, draw };
}
