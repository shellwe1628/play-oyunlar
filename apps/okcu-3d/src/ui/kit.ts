/**
 * The bigger pieces the menus are built from (materials: theme.ts, motion: juice.ts): a section
 * heading on a rope, a segmented switch, a scrolling list, hanging ropes, an arrow and a target face.
 */
import { calmMotion, EASE, el, fitText, pressable, textWidth } from './dom';
import { unfurl } from './juice';
import { CARVED, CREAM, GOLD_TEXT, GOLD_BG, goldShadow, ON_GOLD, SLOT_BG, SLOT_SHADOW } from './theme';

const STYLE = `
.ok-k-head{position:absolute;display:flex;align-items:center;gap:16px;height:44px}
.ok-k-head>b{font-weight:inherit;font-size:36px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-k-head>.ok-rule{flex:1;min-width:20px;transform-origin:0 50%}
.ok-k-head>.note{font-size:24px;line-height:1;color:${GOLD_TEXT};white-space:nowrap;${CARVED}}
.ok-k-seg{position:absolute;display:flex;border-radius:16px;padding:6px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};pointer-events:auto;touch-action:none}
.ok-k-seg>i{position:absolute;left:6px;top:4px;bottom:9px;border-radius:12px;background:${GOLD_BG};box-shadow:${goldShadow(5)};transition:transform .22s cubic-bezier(.3,1.25,.5,1)}
.ok-k-seg>div{position:relative;flex:1;min-width:0;height:100%;padding-bottom:5px;display:flex;align-items:center;justify-content:center;white-space:nowrap;color:#d9c7a4;cursor:pointer;touch-action:none;transition:color .15s;${CARVED}}
.ok-k-seg>div.on{color:${ON_GOLD};text-shadow:0 1px 0 rgba(255,248,210,.75)}
.ok-k-seg>div.down{transform:translateY(2px)}
.ok-k-scroll{position:absolute;overflow-y:auto;overflow-x:hidden;pointer-events:auto;touch-action:pan-y;overscroll-behavior:contain;scrollbar-width:none;-webkit-mask-image:linear-gradient(180deg,transparent 0,#000 18px,#000 calc(100% - 46px),transparent 100%);mask-image:linear-gradient(180deg,transparent 0,#000 18px,#000 calc(100% - 46px),transparent 100%)}
.ok-k-scroll::-webkit-scrollbar{display:none}
.ok-k-scroll *{touch-action:pan-y!important}
.ok-calm .ok-k-seg>i{transition:none}
`;

let styled = false;
export function injectKit(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

/** A section heading: carved letters, then a rope to the right edge (and a short note at its end). */
export function heading(parent: HTMLElement, x: number, y: number, w: number, text: string, note = ''): { el: HTMLElement; note: HTMLElement } {
  const h = el('div', 'ok-k-head', parent);
  h.style.cssText = `left:${x}px;top:${y}px;width:${w}px`;
  fitText(el('b', '', h), text, 36, w * 0.62);
  const rope = el('div', 'ok-rule', h);
  if (!calmMotion()) rope.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 300, easing: EASE.cubicOut });
  const n = el('span', 'note', h);
  n.textContent = note;
  return { el: h, note: n };
}

export interface Segments<K extends string> {
  el: HTMLElement;
  set(k: K): void;
}

/** One choice out of a few, side by side in a slot: a gilded face slides under the chosen one. */
export function segments<K extends string>(parent: HTMLElement, x: number, y: number, w: number, h: number, items: readonly { id: K; label: string; testid?: string }[], on: K, unlock: () => void, pick: (k: K) => void): Segments<K> {
  const s = el('div', 'ok-k-seg', parent);
  s.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  const cell = (w - 12) / items.length;
  const face = el('i', '', s);
  face.style.width = `${cell}px`;
  const cells = items.map((it) => {
    const c = el('div', '', s);
    if (it.testid) c.dataset.testid = it.testid;
    fitText(c, it.label, 30, cell - 22);
    pressable(c, () => !c.classList.contains('on'), unlock, () => pick(it.id));
    return c;
  });
  const set = (k: K): void => {
    const at = Math.max(0, items.findIndex((it) => it.id === k));
    face.style.transform = `translateX(${at * cell}px)`;
    cells.forEach((c, i) => c.classList.toggle('on', i === at));
  };
  set(on);
  return { el: s, set };
}

/** A list taller than its window: drag or wheel; its ends fade out. */
export function scroller(parent: HTMLElement, x: number, y: number, w: number, h: number): HTMLElement {
  const s = el('div', 'ok-k-scroll', parent);
  s.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  s.dataset.ui = '1';
  return s;
}

/** The two ropes a board hangs from: they come down from above to its top edge. */
export function ropes(parent: HTMLElement, x: number, w: number, bottom: number, length: number): void {
  for (const at of [x + w * 0.14, x + w * 0.86]) el('div', 'ok-rope', parent).style.cssText = `left:${at - 7}px;top:${bottom - length}px;height:${length}px`;
}

/** A screen's headline on a stitched cloth, centred on (360, y), laid over the ropes behind it. */
export function clothTitle(parent: HTMLElement, y: number, text: string, color: string = CREAM): HTMLElement {
  const size = 54;
  const w = Math.min(664, Math.round(textWidth(text, size)) + 72);
  const e = el('div', 'ok-cloth', parent);
  e.style.cssText = `position:absolute;left:${360 - w / 2}px;top:${y - 46}px;width:${w}px;height:92px;z-index:1;border-radius:5px;display:flex;align-items:center;justify-content:center;white-space:nowrap;line-height:1;padding-bottom:4px;${CARVED};color:${color}`;
  fitText(el('span', '', e), text, size, w - 56);
  unfurl(e, 60, 260);
  return e;
}

/** An arrow stuck in something, tip at the origin, coming from the lower right by `deg`. */
export function arrowSvg(len: number, feather = '#cf2b3a'): string {
  const e = len - 4;
  return `<svg width="${len}" height="26" viewBox="0 0 ${len} 26" style="display:block;overflow:visible" aria-hidden="true"><path d="M2 15.500H${e}" stroke="#1c1026" stroke-width="7" stroke-linecap="round" opacity=".35" transform="translate(3 5)"/><path d="M0 13H${e}" stroke="#4a2a10" stroke-width="7" stroke-linecap="round"/><path d="M1 12H${e}" stroke="#d9a45c" stroke-width="3.4" stroke-linecap="round"/><path d="M${e - 34} 13 L${e - 24} 2 H${e + 2} L${e - 6} 13 L${e + 2} 24 H${e - 24}z" fill="${feather}" stroke="#1c1026" stroke-width="2" stroke-linejoin="round"/><path d="M${e - 32} 12.5 L${e - 23} 3.5 H${e - 1}" fill="none" stroke="#fff" stroke-width="1.6" opacity=".45"/></svg>`;
}

/** A straw target face, `size` px wide: painted rings, a worn gold, the straw edge. */
export function targetSvg(size: number): string {
  const ring = (r: number, c: string): string => `<circle cx="50" cy="50" r="${r}" fill="${c}"/>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block" aria-hidden="true"><defs><radialGradient id="okt" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#1c0a20" stop-opacity=".42"/></radialGradient></defs><circle cx="50" cy="52.5" r="47" fill="#2b160a"/>${ring(48, '#b98a4c')}<circle cx="50" cy="50" r="46" fill="none" stroke="#6a4022" stroke-width="3.5" stroke-dasharray="5 3"/>${ring(42.5, '#f7ecd0')}${ring(34.5, '#c82a39')}${ring(26.5, '#f7ecd0')}${ring(18.5, '#c82a39')}${ring(10.5, '#f6b732')}<circle cx="50" cy="50" r="42.5" fill="none" stroke="#1c1026" stroke-width="1.5" opacity=".55"/><circle cx="50" cy="50" r="48" fill="url(#okt)"/></svg>`;
}
