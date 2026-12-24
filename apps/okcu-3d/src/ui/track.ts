/**
 * The HUD's stage track: under the "Chapter N · Stage S/7" line, one pip per stage of the chapter
 * (cleared ones gold, the current one lit and a size up, the rest dim), the elite's stage as a
 * diamond and the boss's as a crowned pip, and the danger rating (sim/chapters.ts `dangerOf`,
 * 1 … 5 bars) beside it. Endless laps use the same seven pips. A mode (Blitz, Boss Rush) has no track.
 */
import { PALETTE } from '@okcu/textures';
import { dangerOf, STAGES, stageOf } from '@sim/chapters';
import type { World } from '@sim/world';
import { el } from './dom';
import { css, rgba } from './gfx';

const INK = PALETTE.ink;
const STYLE = `
.ok-track{position:absolute;transform:translateX(-50%);display:flex;align-items:center;gap:8px;height:34px;padding:0 14px;border-radius:17px;background:${rgba(INK, 0.55)};pointer-events:none;white-space:nowrap}
.ok-track i{display:block;width:16px;height:16px;border-radius:50%;background:${rgba(0xffffff, 0.22)};box-shadow:inset 0 0 0 3px ${rgba(INK, 0.6)};flex:none}
.ok-track i.done{background:${css(PALETTE.gold)}}
.ok-track i.now{width:22px;height:22px;background:#fff;box-shadow:0 0 0 3px ${css(PALETTE.gold)},inset 0 0 0 3px ${rgba(INK, 0.4)}}
.ok-track i.elite{border-radius:3px;transform:rotate(45deg) scale(.92)}
.ok-track i.boss{width:22px;height:22px;background:${rgba(PALETTE.danger, 0.45)}}
.ok-track i.boss.now{background:${css(PALETTE.danger)};box-shadow:0 0 0 3px #fff}
.ok-track i.boss.done{background:${css(PALETTE.gold)}}
.ok-track .dg{display:flex;align-items:flex-end;gap:3px;margin-left:8px;height:20px}
.ok-track .dg b{display:block;width:6px;border-radius:2px;background:${rgba(0xffffff, 0.2)}}
.ok-track .dg b.on{background:${css(PALETTE.danger)}}
.ok-track .dl{font-size:16px;color:${css(PALETTE.cream)};margin-left:6px}
`;

export interface StageTrack {
  /** draw the track for this world (null or hidden: nothing) */
  sync(w: World | null, visible: boolean): void;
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
  root.style.top = `${y - 17}px`;
  const pips: HTMLElement[] = [];
  for (let i = 1; i <= STAGES; i++) pips.push(el('i', i === STAGES ? 'boss' : i === 4 ? 'elite' : '', root));
  el('span', 'dl', root).textContent = label;
  const dg = el('span', 'dg', root);
  const bars: HTMLElement[] = [];
  for (let i = 1; i <= 5; i++) {
    const b = el('b', '', dg);
    b.style.height = `${6 + i * 3}px`;
    bars.push(b);
  }
  let key = '';
  root.style.display = 'none';

  return {
    sync(w, visible) {
      const on = visible && w !== null && !w.mode;
      const next = on ? `${w.wave}|${w.difficulty}` : '';
      if (next === key) return;
      key = next;
      root.style.display = on ? '' : 'none';
      if (!on) return;
      const p = stageOf(w.wave);
      pips.forEach((pip, i) => {
        const s = i + 1;
        pip.classList.toggle('done', s < p.stage);
        pip.classList.toggle('now', s === p.stage);
      });
      const d = dangerOf(w.wave, w.difficulty);
      root.dataset.danger = String(d);
      bars.forEach((b, i) => b.classList.toggle('on', i < d));
    },
  };
}
