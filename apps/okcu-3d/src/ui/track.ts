/**
 * The HUD's wave board: a small oak plate hanging under the top edge with the "Chapter N, stage S"
 * line, the seven stages of the chapter as holes along a rope (cleared ones hold a gold stud, the
 * current one a target, the elite's is a diamond, the boss's a crown) and the danger rating
 * (sim/chapters.ts `dangerOf`, 1 … 5 bars). A stage chosen on the adventure map shows its stop's
 * emblem in its hole (`routeMarks`). Endless laps use the same seven; a mode (Blitz, Boss Rush)
 * has the line alone.
 */
import { dangerOf, STAGES, stageOf } from '@sim/chapters';
import { routeMarks, type StopId } from '@sim/routes';
import type { World } from '@sim/world';
import { el, fitText } from './dom';
import { svgIcon, type IconName } from './icons';
import { boardShadow, CARVED, CREAM, CREAM_DIM, GOLD_BG, OAK_BG, ON_GOLD, TARGET_RED } from './theme';

/** The emblem of each stop on the adventure map (the track's holes, the map's boards). */
export const STOP_ICON: Record<StopId, IconName> = { fight: 'swords', elite: 'crown', chest: 'chest', rest: 'fire' };

const STYLE = `
.ok-track{position:absolute;width:0;height:0;pointer-events:none}
.ok-track>.pl{position:absolute;left:-131px;top:0;width:262px;height:72px;border-radius:12px;background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-track.bare>.pl{left:-110px;width:220px;height:46px}
.ok-track>.pl::before,.ok-track>.pl::after{content:'';position:absolute;top:-24px;height:30px;width:14px;background:var(--rope-y) repeat-y center bottom;z-index:-1}
/* it hangs from the health bar's beam */
.ok-track>.pl::before{left:26px}.ok-track>.pl::after{right:26px}
.ok-track .ln{position:absolute;left:0;right:0;top:8px;height:28px;text-align:center;line-height:27px;white-space:nowrap;color:${CREAM};${CARVED}}
.ok-track .st{position:absolute;left:14px;top:41px;height:22px;display:flex;align-items:center;gap:5px}
.ok-track .st i{position:relative;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#22120a;box-shadow:inset 0 2px 3px rgba(0,0,0,.7),0 1px 0 rgba(255,226,178,.3);color:${CREAM_DIM};flex:none}
.ok-track .st i.elite{border-radius:4px;transform:rotate(45deg) scale(.86)}
.ok-track .st i.elite>svg{transform:rotate(-45deg)}
.ok-track .st i.done{background:${GOLD_BG};color:${ON_GOLD};box-shadow:inset 0 1px 0 #fff6cf,0 2px 0 #7c450a}
.ok-track .st i.now{background:radial-gradient(circle,#f6b732 0 26%,${TARGET_RED} 28% 48%,#f7ecd0 50% 68%,${TARGET_RED} 70%);box-shadow:0 0 0 2px #1c0e06,0 2px 0 2px #1c0e06;width:24px;height:24px;margin:0 -1px}
.ok-track .st i.now.mark{background:${TARGET_RED};color:#fff}
.ok-track .st i.now.elite{width:20px;height:20px}
.ok-track .dg{position:absolute;right:14px;top:40px;display:flex;align-items:flex-end;gap:3px;height:22px}
.ok-track .dg b{display:block;width:7px;border-radius:2px;background:#22120a;box-shadow:0 1px 0 rgba(255,226,178,.25)}
.ok-track .dg b.on{background:linear-gradient(180deg,#ff7a63,${TARGET_RED})}
`;

export interface StageTrack {
  /** the board for this world: its line, the stage holes and the danger; `visible` false: away */
  sync(w: World, line: string, visible: boolean): void;
}

export function createStageTrack(parent: HTMLElement, x: number, y: number, label: string): StageTrack {
  if (!document.getElementById('ok-track-style')) {
    const s = document.createElement('style');
    s.id = 'ok-track-style';
    s.textContent = STYLE;
    document.head.appendChild(s);
  }
  const root = el('div', 'ok-track', parent);
  root.dataset.testid = 'stage-track';
  root.style.left = `${x}px`;
  root.style.top = `${y}px`;
  const plate = el('div', 'pl', root);
  const text = el('div', 'ln', plate);
  const holes = el('div', 'st', plate);
  const pips: HTMLElement[] = [];
  const base = (i: number): string => (i === STAGES ? 'boss' : i === 4 ? 'elite' : '');
  for (let i = 1; i <= STAGES; i++) pips.push(el('i', base(i), holes));
  const dg = el('span', 'dg', plate);
  dg.setAttribute('aria-label', label);
  const bars: HTMLElement[] = [];
  for (let i = 1; i <= 5; i++) {
    const b = el('b', '', dg);
    b.style.height = `${7 + i * 3}px`;
    bars.push(b);
  }
  let key = 'x';

  return {
    sync(w, line, visible) {
      const on = visible && line !== '';
      const marks = on && !w.mode ? routeMarks(w.route, stageOf(w.wave).chapter) : [];
      const next = on ? `${line}|${w.wave}|${w.difficulty}|${marks.join()}` : '';
      if (next === key) return;
      key = next;
      root.style.display = on ? '' : 'none';
      if (!on) return;
      const bare = w.mode !== null;
      root.classList.toggle('bare', bare);
      holes.style.display = dg.style.display = bare ? 'none' : '';
      fitText(text, line, 27, bare ? 200 : 236);
      if (bare) return;
      const p = stageOf(w.wave);
      pips.forEach((pip, i) => {
        const s = i + 1;
        const stop = marks[i] ?? null;
        const icon: IconName | null = stop && stop !== 'fight' ? STOP_ICON[stop] : s === STAGES ? 'crown' : null;
        pip.className = `${base(s)}${s < p.stage ? ' done' : s === p.stage ? ' now' : ''}${icon && s <= p.stage ? ' mark' : ''}`;
        pip.dataset.stop = stop ?? '';
        const want = icon && !(s === STAGES && s < p.stage) ? svgIcon(icon, 15) : '';
        if (pip.innerHTML !== want) pip.innerHTML = want;
      });
      const d = dangerOf(w.wave, w.difficulty);
      root.dataset.danger = String(d);
      bars.forEach((b, i) => b.classList.toggle('on', i < d));
    },
  };
}
