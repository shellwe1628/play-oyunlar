/**
 * The announcer: every headline of a run speaks in ONE lane of the upper sky, one at a time, so two
 * texts never print over each other. The HUD (banners, tips) and the fx module (combat praise) only
 * ask; the lane decides when.
 *
 * - praise: a word an arrow draws across the sky (a double, a streak, the last blow). Several at
 *           once: the biggest first, the next after a short beat, the rest are dropped as stale.
 * - banner: a cloth banner unrolls (wave, chapter, boss, "wave cleared") with an optional wooden
 *           line under it. It waits for a praise just begun, and replaces an older banner.
 * - note:   a quiet one-line tip; it waits until the lane is free and gives way to anything.
 *
 * `busy` tells the HUD to put its wave board away while a banner stands in its place.
 */
import { PALETTE } from '@okcu/textures';
import { calmMotion, EASE, el, Label, textWidth } from './dom';
import { sway } from './juice';
import { arrowSvg } from './kit';
import { CARVED, CLOTH_BG, CREAM, HEM, RED_CLOTH_BG, WALNUT_BG } from './theme';

export interface Banner {
  text: string;
  sub?: string | null;
  /** red cloth: a boss or an elite */
  red?: boolean;
  /** a little lower (a duel) */
  low?: boolean;
}

/** The lane's centre line, logical px: under the wave board, over the islands. */
const LANE = 272;
/** a duel hangs its pause button under the plates: its banners clear it */
const LANE_LOW = 304;
/** seconds a praise holds the lane when another waits, and when none does */
const BEAT = 0.44;
const PRAISE = 0.95;

const STYLE = `
.ok-v-cloth{position:absolute;display:flex;align-items:center;justify-content:center;white-space:nowrap;color:${CREAM};background:${CLOTH_BG};box-shadow:inset 0 2px 0 rgba(200,214,255,.25),inset 0 -3px 0 rgba(4,6,34,.4),0 10px 18px rgba(6,8,36,.42);${HEM};${CARVED};will-change:transform}
.ok-v-cloth.red{background:${RED_CLOTH_BG}}
.ok-v-tail{position:absolute;width:64px;background:linear-gradient(180deg,rgba(0,0,20,.35),rgba(0,0,20,.35)),${CLOTH_BG};will-change:transform}
.ok-v-tail.red{background:linear-gradient(180deg,rgba(30,0,8,.35),rgba(30,0,8,.35)),${RED_CLOTH_BG}}
.ok-v-tail.l{clip-path:polygon(0 0,100% 0,100% 100%,0 100%,38% 50%)}
.ok-v-tail.r{clip-path:polygon(0 0,100% 0,62% 50%,100% 100%,0 100%)}
.ok-v-sub{position:absolute;transform-origin:50% -30px;max-width:640px;padding:9px 24px 11px;border-radius:10px;background:${WALNUT_BG};box-shadow:inset 0 2px 0 rgba(255,226,178,.3),0 4px 0 #1c0e06,0 9px 14px rgba(8,6,30,.36);font-size:29px;line-height:1.18;text-align:center;color:${CREAM};${CARVED}}
`;

interface Praise {
  text: string;
  color: number;
  size: number;
  /** still worth saying until this time */
  until: number;
}

let host: HTMLElement | null = null;
let now = 0;
let praises: Praise[] = [];
let banner: Banner | null = null;
let notes: { text: string; until: number }[] = [];
let cur: { kind: 'praise' | 'banner' | 'note'; at: number; end: number; root: HTMLElement; label: Label | null } | null = null;

function drop(fade: boolean): void {
  const c = cur;
  cur = null;
  if (!c) return;
  const gone = (): void => {
    c.label?.destroy();
    c.root.remove();
  };
  if (!fade) {
    gone();
    return;
  }
  c.root.animate([{ transform: 'none', opacity: 1 }, { transform: calmMotion() ? 'none' : 'translateY(-34px)', opacity: 0 }], { duration: 170, easing: EASE.cubicIn, fill: 'forwards' }).onfinish = gone;
}

function lane(low = false): HTMLElement {
  const c = el('div', 'ok-anchor', host!);
  c.style.left = '360px';
  c.style.top = `${low ? LANE_LOW : LANE}px`;
  return c;
}

function sayPraise(p: Praise): void {
  drop(false);
  const root = lane();
  const size = Math.min(76, p.size);
  const label = new Label(root, 0, 0, p.text, { size, color: p.color, wrap: 660, stroke: 14 });
  cur = { kind: 'praise', at: now, end: now + PRAISE, root, label };
  if (calmMotion()) return;
  // the arrow crosses the sky and the word stands where it has passed
  const half = label.width / 2;
  label.el.animate(
    [
      { clipPath: `inset(-80px ${half}px -80px -${half}px)`, transform: 'scale(1.16)' },
      { clipPath: `inset(-80px -${half}px -80px -${half}px)`, transform: 'scale(1.05)', offset: 0.62 },
      { clipPath: `inset(-80px -${half}px -80px -${half}px)`, transform: 'none' },
    ],
    { duration: 300, easing: 'ease-out' },
  );
  const a = el('div', '', root);
  a.style.cssText = `position:absolute;left:0;top:${size * 0.52}px;will-change:transform,opacity`;
  a.innerHTML = arrowSvg(150);
  a.animate([{ transform: `translateX(${-half - 60}px) scaleX(-1)`, opacity: 1 }, { transform: `translateX(${half + 130}px) scaleX(-1)`, opacity: 1, offset: 0.8 }, { transform: `translateX(${half + 260}px) scaleX(-1)`, opacity: 0 }], { duration: 300, easing: 'linear', fill: 'both' }).onfinish = () => a.remove();
}

function sayBanner(b: Banner): void {
  drop(false);
  const root = lane(b.low);
  const red = b.red ? ' red' : '';
  const size = b.text.length > 18 ? 44 : b.text.length > 12 ? 54 : 64;
  const fit = Math.min(1, 530 / Math.max(1, textWidth(b.text, size)));
  const w = Math.round(Math.max(230, textWidth(b.text, size) * fit + 74));
  const h = 88;
  const tails = (['l', 'r'] as const).map((s) => {
    const x = el('div', `ok-v-tail ${s}${red}`, root);
    x.style.cssText = `left:${s === 'l' ? -w / 2 - 44 : w / 2 - 20}px;top:${-h / 2 + 14}px;height:${h}px`;
    return x;
  });
  // (the roll opens by a wrapper's transform, in step with the tails: the cloth itself sways)
  const roll = el('div', '', root);
  roll.style.cssText = 'position:absolute;left:0;top:0;will-change:transform';
  const cloth = el('div', `ok-v-cloth${red}`, roll);
  cloth.style.cssText = `left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;font-size:${(size * fit).toFixed(1)}px;padding-bottom:3px`;
  cloth.textContent = b.text;
  const calm = calmMotion();
  if (b.sub) {
    const s = el('div', 'ok-v-sub', root);
    s.textContent = b.sub;
    s.style.top = `${h / 2 + 13}px`;
    s.style.width = 'max-content';
    s.style.left = `${-Math.min(640, s.offsetWidth) / 2}px`;
    if (!calm) s.animate([{ transform: 'translateY(-30px) rotate(-1.5deg)', opacity: 0 }, { transform: 'translateY(4px) rotate(.6deg)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { delay: 170, duration: 260, easing: 'ease-out', fill: 'backwards' });
  }
  if (!calm) {
    roll.animate([{ transform: 'scaleX(.06)' }, { transform: `scaleX(${(1 + 16 / w).toFixed(3)})`, offset: 0.8 }, { transform: 'none' }], { duration: 270, easing: EASE.cubicOut });
    tails.forEach((x, i) => x.animate([{ transform: `translateX(${(i ? -1 : 1) * (w / 2 + 20)}px)` }, { transform: `translateX(${(i ? 1 : -1) * 8}px)`, offset: 0.8 }, { transform: 'none' }], { duration: 270, easing: EASE.cubicOut }));
    sway(cloth, 2600, 0.4);
  }
  cur = { kind: 'banner', at: now, end: now + (b.sub ? 2.5 : 1.3), root, label: null };
}

function sayNote(text: string): void {
  drop(false);
  const root = lane();
  const s = el('div', 'ok-v-sub', root);
  s.textContent = text;
  s.style.width = 'max-content';
  s.style.left = `${-Math.min(640, s.offsetWidth) / 2}px`;
  s.style.top = '-32px';
  if (!calmMotion()) s.animate([{ transform: 'translateY(-24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: EASE.cubicOut });
  cur = { kind: 'note', at: now, end: now + 2.6, root, label: null };
}

export const voice = {
  /** the HUD's float layer (hud.ts); nothing is said before it is there */
  mount(parent: HTMLElement): void {
    host = parent;
    if (document.getElementById('ok-voice-style')) return;
    const s = document.createElement('style');
    s.id = 'ok-voice-style';
    s.textContent = STYLE;
    document.head.appendChild(s);
  },
  /** a banner stands where the wave board is */
  get busy(): boolean {
    return cur?.kind === 'banner';
  },
  praise(text: string, color: number = PALETTE.gold, size = 64): void {
    praises.push({ text, color, size, until: now + 0.85 });
  },
  banner(b: Banner): void {
    banner = b;
  },
  note(text: string): void {
    notes.push({ text, until: now + 6 });
  },
  /** everything said or waiting goes (a card pick, the result, a new run) */
  clear(): void {
    drop(false);
    praises = [];
    notes = [];
    banner = null;
  },
  /** `real`: seconds since the last frame, slow motion not counted */
  update(real: number): void {
    if (!host) return;
    now += real;
    if (cur && now >= cur.end) drop(true);
    praises = praises.filter((p) => p.until > now);
    notes = notes.filter((n) => n.until > now);
    const age = cur ? now - cur.at : 9;
    if (banner && !(cur?.kind === 'praise' && age < BEAT)) {
      const b = banner;
      banner = null;
      sayBanner(b);
      return;
    }
    if (praises.length > 0 && (!cur || cur.kind === 'note' || (cur.kind === 'praise' && age >= BEAT) || (cur.kind === 'banner' && age > 0.9))) {
      const best = praises.reduce((a, b) => (b.size > a.size ? b : a));
      praises = praises.filter((p) => p !== best);
      sayPraise(best);
      return;
    }
    if (notes.length > 0 && !cur) sayNote(notes.shift()!.text);
  },
};
