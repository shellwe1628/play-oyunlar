/**
 * DOM building blocks for the HUD: the logical 720 × 1280 layer that scales with the stage, stroked
 * text labels (drawn the way Phaser draws them: canvas text with a round-joined outline), the core's
 * chunky buttons, and a small real-time timer list.
 *
 * Everything is laid out in the 2D game's logical pixels; one CSS transform fits it to the stage.
 */
import './font/font.css';
import { PALETTE } from '@okcu/textures';
import { makeTextures } from './texture';
import { CREAM, CREAM_DIM, GOLD_TEXT, GREEN_BG, LEAF_TEXT, OAK_BG, PLANK_BG, boardShadow, CARVED, THEME_CSS } from './theme';
import { DEV_CALM, DEV_FX_OFF } from '../dev';
import { css, Gfx } from './gfx';

export const W = 720;
export const H = 1280;
/** Height of the main menu's bottom tab bar (shell.ts) above the safe bottom edge; the title's PLAY sits on it. */
export const TAB_BAR_H = 150;
/** The face of the whole build (font/font.css), with sturdy serif fallbacks. */
export const FACE = 'Grenze';
export const FONT = `"${FACE}", "Rockwell", "Georgia", "Times New Roman", serif`;

export const EASE = {
  backOut: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  cubicIn: 'cubic-bezier(0.32, 0, 0.67, 0)',
  cubicOut: 'cubic-bezier(0.33, 1, 0.68, 1)',
  quadOut: 'cubic-bezier(0.5, 1, 0.89, 1)',
  sine: 'cubic-bezier(0.37, 0, 0.63, 1)',
  elasticOut: 'cubic-bezier(0.2, 2.4, 0.4, 0.8)',
} as const;

const STYLE = `
.ok-gfx{position:absolute;inset:0;width:100%;height:100%;display:block}
.ok-layer{position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;font-family:${FONT};font-weight:800;color:${CREAM};line-height:1.2;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent}
.ok-layer *{box-sizing:border-box}
.ok-group{position:absolute;left:0;top:0;width:${W}px;height:${H}px}
.ok-anchor{position:absolute;width:0;height:0}
.ok-anchor>canvas{position:absolute;display:block}
.ok-scrim{position:absolute;left:-2000px;top:-2000px;width:${W + 4000}px;height:${H + 4000}px;background:rgba(12,14,48,.66);pointer-events:auto}
.ok-btn{position:absolute;pointer-events:auto;cursor:pointer;touch-action:none;display:flex;align-items:center;justify-content:center;text-align:center;white-space:nowrap;border-radius:16px;padding-bottom:2px}
.ok-ad{position:absolute;top:-17px;right:12px;height:36px;padding:0 14px 0 13px;border-radius:8px;background:${GREEN_BG};box-shadow:inset 0 1px 0 rgba(255,255,255,.4),0 3px 0 #133a1c,0 6px 8px rgba(8,6,30,.35);color:${CREAM};font-size:21px;line-height:1;display:flex;align-items:center;gap:7px;pointer-events:none;z-index:1;${CARVED}}
.ok-ad::before{content:'';width:0;height:0;border-left:12px solid ${CREAM};border-top:7px solid transparent;border-bottom:7px solid transparent}
.ok-round{position:absolute;pointer-events:auto;cursor:pointer;touch-action:none;border-radius:50%;background:${OAK_BG};box-shadow:${boardShadow(6)};transition:transform .11s cubic-bezier(.3,0,.2,1)}
.ok-round.down{transform:translateY(5px)}
.ok-round>canvas{position:absolute;inset:0;width:100%;height:100%}
.ok-panel{position:absolute;border-radius:20px;background:${PLANK_BG};box-shadow:${boardShadow(12)};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:26px 30px;text-align:center}
.ok-panel .cap{font-size:44px;color:${CREAM};${CARVED}}
.ok-panel .score{font-size:150px;line-height:1.05;${LEAF_TEXT}}
.ok-panel .best{font-size:38px;${CARVED}}
.ok-panel .line{font-size:32px;color:${CREAM_DIM};${CARVED}}
.ok-panel .line.gold{color:${GOLD_TEXT}}
.ok-panel .badge{font-size:32px;height:54px;line-height:54px;padding:0 26px;border-radius:8px;background:${GREEN_BG};color:${CREAM};${CARVED}}
.ok-fleck{position:absolute;pointer-events:none;will-change:transform,opacity}
`;

let styled = false;
export function injectStyle(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  makeTextures();
  s.textContent = THEME_CSS + STYLE;
  document.head.appendChild(s);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.appendChild(e);
  return e;
}

// ---------------------------------------------------------------------------- stroked labels

export interface LabelOpts {
  size?: number;
  color?: number;
  /** outline thickness in logical px (Phaser's stroke thickness), ink unless strokeColor */
  stroke?: number;
  strokeColor?: number;
  wrap?: number;
  align?: 'left' | 'center' | 'right';
  originX?: number;
  originY?: number;
  /** a solid drop of the whole text this far below (the title logo) */
  shadowY?: number;
  shadowColor?: number;
}

const live = new Set<Label>();
let res = 2;
const measurer = document.createElement('canvas').getContext('2d')!;

/** Backing-store pixels per logical px for every label (device pixel ratio × stage scale). */
export function setLabelRes(next: number): void {
  const r = Math.max(1, Math.min(4, Math.ceil(next * 4) / 4));
  if (r === res) return;
  res = r;
  for (const l of live) l.render();
}

/** The current backing-store resolution (for canvases that live in the logical layer). */
export function labelRes(): number {
  return res;
}

export function rerenderLabels(): void {
  for (const l of live) l.render(true);
}

function fontOf(size: number): string {
  return `800 ${size}px ${FONT}`;
}

export function textWidth(text: string, size: number): number {
  measurer.font = fontOf(size);
  return measurer.measureText(text).width;
}

function wrapLines(text: string, size: number, wrap: number | undefined): string[] {
  const out: string[] = [];
  measurer.font = fontOf(size);
  for (const para of text.split('\n')) {
    if (!wrap) {
      out.push(para);
      continue;
    }
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && measurer.measureText(next).width > wrap) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** Themed text with an outline, centred on its anchor by default (the 2D game's `label().setStroke()`). */
export class Label {
  /** zero-size anchor at the label's position: transforms on it pivot around the origin point */
  readonly el: HTMLDivElement;
  private readonly cv: HTMLCanvasElement;
  private readonly o: Required<Omit<LabelOpts, 'wrap'>> & { wrap: number | undefined };
  text = '';
  width = 0;
  height = 0;
  private drawn = '';
  private drawnRes = 0;
  private shown = true;
  private tf = '';

  constructor(parent: HTMLElement, x: number, y: number, text: string, opts: LabelOpts = {}) {
    this.o = {
      size: opts.size ?? 40,
      color: opts.color ?? PALETTE.cream,
      // a thin dark outline (half the 2D game's) under a soft shadow
      stroke: Math.round((opts.stroke ?? 0) * 0.5),
      strokeColor: opts.strokeColor ?? 0x1c1026,
      wrap: opts.wrap,
      align: opts.align ?? 'center',
      originX: opts.originX ?? 0.5,
      originY: opts.originY ?? 0.5,
      shadowY: opts.shadowY ?? 0,
      shadowColor: opts.shadowColor ?? PALETTE.inkSoft,
    };
    this.el = el('div', 'ok-anchor', parent);
    this.cv = el('canvas', '', this.el);
    this.setPos(x, y);
    live.add(this);
    this.setText(text);
  }

  setPos(x: number, y: number): this {
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
    return this;
  }

  setText(text: string): this {
    if (text === this.text && this.drawn === text) return this;
    this.text = text;
    this.render();
    return this;
  }

  setVisible(v: boolean): this {
    if (v !== this.shown) {
      this.shown = v;
      this.el.style.display = v ? '' : 'none';
    }
    return this;
  }

  /** scale (and optional rotation in degrees) around the origin point; cached so idle frames cost nothing */
  setScale(s: number, deg = 0): this {
    const tf = s === 1 && deg === 0 ? '' : `scale(${s.toFixed(3)})${deg ? ` rotate(${deg.toFixed(2)}deg)` : ''}`;
    if (tf !== this.tf) {
      this.tf = tf;
      this.el.style.transform = tf;
    }
    return this;
  }

  render(force = false): void {
    const o = this.o;
    if (!force && this.drawn === this.text && this.drawnRes === res && this.text !== '') return;
    this.drawn = this.text;
    this.drawnRes = res;
    const cv = this.cv;
    if (this.text === '') {
      cv.style.display = 'none';
      this.width = this.height = 0;
      return;
    }
    cv.style.display = 'block';
    const lines = wrapLines(this.text, o.size, o.wrap);
    measurer.font = fontOf(o.size);
    const m = measurer.measureText('Mg');
    const asc = m.fontBoundingBoxAscent || o.size;
    const desc = m.fontBoundingBoxDescent || o.size * 0.36;
    const lh = asc + desc;
    const widths = lines.map((l) => measurer.measureText(l).width);
    const tw = Math.max(1, ...widths);
    const pad = o.stroke / 2 + 2 + (o.stroke > 0 ? 6 : 0);
    const w = tw + pad * 2;
    const h = lines.length * lh + pad * 2;
    this.width = w;
    this.height = h;
    cv.width = Math.ceil(w * res);
    cv.height = Math.ceil((h + o.shadowY) * res);
    cv.style.width = `${cv.width / res}px`;
    cv.style.height = `${cv.height / res}px`;
    cv.style.left = `${-w * o.originX}px`;
    cv.style.top = `${-h * o.originY}px`;
    const c = cv.getContext('2d')!;
    c.setTransform(res, 0, 0, res, 0, 0);
    c.font = fontOf(o.size);
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const pass = (dy: number, stroke: string | null, fill: string | null): void => {
      lines.forEach((line, i) => {
        const lw = widths[i] ?? 0;
        const x = pad + (o.align === 'left' ? 0 : o.align === 'right' ? tw - lw : (tw - lw) / 2);
        const y = pad + i * lh + asc + dy;
        if (stroke && o.stroke > 0) {
          c.strokeStyle = stroke;
          c.lineWidth = o.stroke;
          c.strokeText(line, x, y);
        }
        if (fill) {
          c.fillStyle = fill;
          c.fillText(line, x, y);
        }
      });
    };
    if (o.shadowY > 0) pass(o.shadowY, css(o.shadowColor), css(o.shadowColor));
    if (o.stroke > 0) {
      c.shadowColor = 'rgba(5,6,20,.55)';
      c.shadowBlur = Math.max(4, o.size * 0.16);
      c.shadowOffsetY = Math.max(2, o.size * 0.06);
    }
    pass(0, css(o.strokeColor), null);
    c.shadowColor = 'transparent';
    pass(0, null, css(o.color));
  }

  destroy(): void {
    live.delete(this);
    this.el.remove();
  }
}

// ---------------------------------------------------------------------------- buttons

export interface ButtonHandle {
  el: HTMLElement;
  setEnabled(on: boolean): void;
  /** a new label, fitted to the face like the first one */
  setText(text: string): void;
  fire(): void;
}

/** How far (CSS px) a finger may wander off a face, or roll while the face itself is moving, and still press it. */
const SLOP = 14;

/**
 * A press: fires when the finger comes up on the face it went down on. The pointer is held by the
 * face, so a board still swinging in under the finger does not lose the tap; sliding clearly off
 * the face before letting go takes it back.
 */
export function pressable(e: HTMLElement, enabled: () => boolean, onDown: () => void, fire: () => void): void {
  e.dataset.ui = '1';
  let down: { id: number; x: number; y: number } | null = null;
  const cancel = (): void => {
    down = null;
    e.classList.remove('down');
  };
  e.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    if (!enabled()) return;
    down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    try {
      e.setPointerCapture(ev.pointerId);
    } catch {
      // (a pointer that is already gone: its cancel follows)
    }
    e.classList.add('down');
    onDown();
  });
  e.addEventListener('pointercancel', (ev) => {
    if (ev.pointerId === down?.id) cancel();
  });
  e.addEventListener('pointerup', (ev) => {
    ev.stopPropagation();
    if (ev.pointerId !== down?.id) return;
    const r = e.getBoundingClientRect();
    const on = ev.clientX > r.left - SLOP && ev.clientX < r.right + SLOP && ev.clientY > r.top - SLOP && ev.clientY < r.bottom + SLOP;
    const still = Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < SLOP;
    cancel();
    if (!on && !still) return;
    flecks(e);
    fire();
  });
}

/** What a pressed face throws: gold leaf off gold, splinters off wood (nothing off anything else). */
function flecks(e: HTMLElement): void {
  if (!e.classList.contains('ok-face') || calmMotion()) return;
  const host = e.closest<HTMLElement>('.ok-layer');
  if (!host) return;
  const gold = e.classList.contains('gold');
  const colors = gold ? ['#fff0b0', '#ffd75c', '#f3ae2b'] : e.classList.contains('green') ? ['#8fd08c', '#c79a62', '#5cae5e'] : ['#7f9bea', '#d2a468', '#8a5932'];
  const h = host.getBoundingClientRect();
  const r = e.getBoundingClientRect();
  const k = h.width / W || 1;
  const x = (r.left - h.left) / k;
  const y = (r.top - h.top) / k;
  const w = r.width / k;
  const tall = r.height / k;
  for (let i = 0; i < 8; i++) {
    const s = el('div', 'ok-fleck', host);
    const side = i % 2 ? 1 : -1;
    const px = x + w / 2 + side * (w / 2 - 6 - (i % 3) * w * 0.09);
    const dx = side * (26 + ((i * 37) % 44));
    const up = 26 + ((i * 29) % 38);
    s.style.cssText = `left:${px}px;top:${y + tall - 8}px;width:${gold ? 10 + (i % 3) * 3 : 16 + (i % 3) * 6}px;height:${gold ? 8 : 5}px;background:${colors[i % 3]};clip-path:${gold ? 'polygon(0 30%,45% 0,100% 40%,62% 100%)' : 'polygon(0 45%,70% 0,100% 55%,30% 100%)'}`;
    s.animate(
      [
        { transform: 'none', opacity: 1, easing: 'cubic-bezier(.2,.7,.4,1)' },
        { transform: `translate(${dx * 0.6}px,${-up}px) rotate(${side * 120}deg)`, opacity: 1, offset: 0.42, easing: 'cubic-bezier(.5,0,.9,.6)' },
        { transform: `translate(${dx}px,${34 + (i % 4) * 9}px) rotate(${side * 300}deg)`, opacity: 0 },
      ],
      { duration: 380 + (i % 4) * 45, fill: 'both' },
    ).onfinish = () => s.remove();
  }
}

export interface ButtonOpts {
  width?: number;
  height?: number;
  variant?: 'primary' | 'secondary';
  fontSize?: number;
  /**
   * Rewarded-ad button: this text (core.ad, "AD" / "REKLAM") in a "▶ AD" pill on the top-right
   * corner, like core's Phaser button `{ ad: true }`, so the player knows an ad plays.
   */
  ad?: string;
}

/** A thick button: gold leaf (primary), painted wood (secondary) or green paint (an ad). Centred on (x, y). */
export function button(parent: HTMLElement, x: number, y: number, text: string, onDown: () => void, onTap: () => void, opts: ButtonOpts = {}): ButtonHandle {
  const w = opts.width ?? 380;
  const h = Math.max(opts.height ?? 112, 88);
  const primary = (opts.variant ?? 'primary') === 'primary';
  const size = opts.fontSize ?? 44;
  const e = el('div', `ok-btn ok-face ${opts.ad ? 'green s' : primary ? 'gold p' : 's'}`, parent);
  e.style.cssText = `left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px`;
  const label = el('span', '', e);
  if (opts.ad) {
    const tag = el('div', 'ok-ad', e);
    tag.textContent = opts.ad;
  }
  const setText = (s: string): void => {
    const fit = Math.min(1, (w - 30) / Math.max(1, textWidth(s, size)));
    e.style.fontSize = `${size * fit}px`;
    label.textContent = s;
  };
  setText(text);
  let enabled = true;
  const fire = (): void => {
    if (!enabled) return;
    onTap();
  };
  pressable(e, () => enabled, onDown, fire);
  return {
    el: e,
    setEnabled(on) {
      enabled = on;
      e.classList.toggle('off', !on);
    },
    setText,
    fire,
  };
}

/** the carved glyphs on the round buttons */
const GLYPH = PALETTE.cream;

export type RoundIcon = 'sound-on' | 'sound-off' | 'pause' | 'home' | 'replay' | 'camera' | 'vibrate-on' | 'vibrate-off';

/** The core's round icon button (visual 96 px). Returns a setter for its glyph. */
export function roundButton(parent: HTMLElement, x: number, y: number, size: number, icon: RoundIcon, onDown: () => void, onTap: () => void): { el: HTMLElement; setIcon(icon: RoundIcon): void } {
  const e = el('div', 'ok-round', parent);
  e.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`;
  const cv = el('canvas', '', e);
  const px = 3;
  cv.width = cv.height = size * px;
  const g = new Gfx(cv.getContext('2d')!);
  const draw = (name: RoundIcon): void => {
    const c = g.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(px, 0, 0, px, (size * px) / 2, (size * px) / 2);
    // the core's speaker glyph (packages/core/src/ui/widgets.ts drawIcon)
    const s = size * 0.6;
    const u = s / 2;
    g.fillStyle(GLYPH, 1).lineStyle(s * 0.12, GLYPH, 1);
    // the core's other glyphs (pause, home, replay)
    if (name === 'pause') {
      g.fillRoundedRect(-u * 0.5, -u * 0.55, u * 0.32, u * 1.1, 4).fillRoundedRect(u * 0.18, -u * 0.55, u * 0.32, u * 1.1, 4);
      return;
    }
    if (name === 'home') {
      g.fillTriangle(-u * 0.6, -u * 0.02, u * 0.6, -u * 0.02, 0, -u * 0.6);
      g.fillRect(-u * 0.42, -u * 0.05, u * 0.84, u * 0.6);
      return;
    }
    if (name === 'replay') {
      g.beginPath().arc(0, 0, u * 0.45, -2.6, 2.2).strokePath();
      g.fillTriangle(-u * 0.62, -u * 0.5, -u * 0.12, -u * 0.42, -u * 0.5, -u * 0.05);
      return;
    }
    // a film camera (the play HUD's camera-angle button): body, lens hood, two reels
    if (name === 'camera') {
      g.fillRoundedRect(-u * 0.66, -u * 0.2, u * 0.9, u * 0.66, 5);
      g.fillTriangle(u * 0.2, u * 0.13, u * 0.68, -u * 0.2, u * 0.68, u * 0.46);
      g.fillCircle(-u * 0.44, -u * 0.38, u * 0.2).fillCircle(u * 0.0, -u * 0.42, u * 0.24);
      return;
    }
    // the core's phone with buzz marks (crossed out when off)
    if (name === 'vibrate-on' || name === 'vibrate-off') {
      g.lineStyle(s * 0.08, GLYPH, 1);
      g.strokeRoundedRect(-u * 0.24, -u * 0.48, u * 0.48, u * 0.96, u * 0.1);
      g.fillRect(-u * 0.08, u * 0.32, u * 0.16, u * 0.06);
      if (name === 'vibrate-on') {
        g.lineBetween(-u * 0.42, -u * 0.25, -u * 0.42, u * 0.25).lineBetween(u * 0.42, -u * 0.25, u * 0.42, u * 0.25);
        g.lineBetween(-u * 0.6, -u * 0.14, -u * 0.6, u * 0.14).lineBetween(u * 0.6, -u * 0.14, u * 0.6, u * 0.14);
      } else {
        g.lineStyle(s * 0.1, GLYPH, 1).lineBetween(-u * 0.55, -u * 0.55, u * 0.55, u * 0.55);
      }
      return;
    }
    g.fillRect(-u * 0.6, -u * 0.22, u * 0.3, u * 0.44);
    g.fillTriangle(-u * 0.32, -u * 0.22, -u * 0.32, u * 0.22, u * 0.05, -u * 0.55);
    g.fillTriangle(-u * 0.32, u * 0.22, u * 0.05, u * 0.55, u * 0.05, -u * 0.55);
    if (name === 'sound-on') {
      g.beginPath().arc(u * 0.1, 0, u * 0.32, -0.9, 0.9).strokePath();
      g.beginPath().arc(u * 0.1, 0, u * 0.55, -0.9, 0.9).strokePath();
    } else {
      g.lineBetween(u * 0.2, -u * 0.25, u * 0.65, u * 0.25).lineBetween(u * 0.2, u * 0.25, u * 0.65, -u * 0.25);
    }
  };
  draw(icon);
  pressable(
    e,
    () => true,
    onDown,
    onTap,
  );
  return { el: e, setIcon: draw };
}

// ---------------------------------------------------------------------------- canvases

/**
 * A canvas over a rectangle of the logical layer, drawn in logical px (the game's own drawing
 * functions run on it through Gfx). `begin()` clears it and follows the label resolution.
 */
export class Sketch {
  readonly cv: HTMLCanvasElement;
  readonly g: Gfx;
  private r = 0;

  constructor(
    parent: HTMLElement,
    readonly x: number,
    readonly y: number,
    readonly w: number,
    readonly h: number,
    cls = '',
  ) {
    this.cv = el('canvas', cls, parent);
    this.cv.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;pointer-events:none`;
    this.g = new Gfx(this.cv.getContext('2d')!);
  }

  begin(): Gfx {
    const r = Math.min(3, res);
    const c = this.g.ctx;
    if (r !== this.r) {
      this.r = r;
      this.cv.width = Math.max(1, Math.ceil(this.w * r));
      this.cv.height = Math.max(1, Math.ceil(this.h * r));
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(r, 0, 0, r, -this.x * r, -this.y * r);
    return this.g;
  }
}

// ---------------------------------------------------------------------------- timers

/** Delayed calls on real time (the 2D game's `time.delayedCall`), dropped when the run is replaced. */
export class Timers {
  private list: { at: number; fn: () => void }[] = [];
  private now = 0;

  after(seconds: number, fn: () => void): void {
    this.list.push({ at: this.now + seconds, fn });
  }

  update(real: number): void {
    this.now += real;
    if (this.list.length === 0) return;
    const due = this.list.filter((t) => t.at <= this.now);
    if (due.length === 0) return;
    this.list = this.list.filter((t) => t.at > this.now);
    for (const t of due) t.fn();
  }

  clear(): void {
    this.list = [];
  }
}

// ---------------------------------------------------------------------------- small shared helpers

/** A crisp canvas of w × h logical px; `draw` gets a Gfx in those px. */
export function iconCanvas(parent: HTMLElement, w: number, h: number, draw: (g: Gfx) => void, cls = ''): HTMLCanvasElement {
  const cv = el('canvas', cls, parent);
  const r = Math.min(3, Math.max(1, labelRes()));
  cv.width = Math.ceil(w * r);
  cv.height = Math.ceil(h * r);
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  cv.style.flex = 'none';
  const g = new Gfx(cv.getContext('2d')!);
  g.ctx.setTransform(r, 0, 0, r, 0, 0);
  draw(g);
  return cv;
}

/** Fit a DOM text to `max` px by shrinking its font from `size`. */
export function fitText(e: HTMLElement, text: string, size: number, max: number): void {
  e.textContent = text;
  e.style.fontSize = `${(size * Math.min(1, max / Math.max(1, textWidth(text, size)))).toFixed(1)}px`;
}

/** Two 0xRRGGBB colours blended, k = 0 … 1. */
export function mix(a: number, b: number, k: number): number {
  const m = (s: number) => Math.round(((a >> s) & 0xff) + (((b >> s) & 0xff) - ((a >> s) & 0xff)) * k);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

/**
 * Reduced motion for the menus: the system's prefers-reduced-motion (web builds: also ?calm=1, the
 * stage's switch, or ?fx=0). Loops (pulses, glows, wobbles) stay still and tab switches cut instead of sliding.
 */
export function calmMotion(): boolean {
  return (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) || DEV_CALM || DEV_FX_OFF;
}
