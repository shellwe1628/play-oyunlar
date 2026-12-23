// The poster kit: every store screenshot is a full-bleed poster of the game, not a framed phone.
// A game's store/<slug>/posters.mjs lays each one out with these pieces, in a space 1320 wide and
// `H` tall (2868 for the App Store, 2347 for Play's 9:16), once per language:
//   title()  chunky lettering, every line fitted to the same width
//   art()    a cut-out from store/<slug>/.heroes (heroes.mjs) or any picture
//   phone()  the real capture as a tilted, cropped screen
//   rays(), burst(), glow(), dots(), shade()  light and print marks behind the art
// Everything is placed with { x, y } or { x, b } (b = distance of its foot from the bottom edge).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { heroDir, rawDir } from './paths.mjs';
import { fileUrl, lookFont, renderHtml } from './render.mjs';

export const W = 1320;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const px = (n) => `${Math.round(n * 10) / 10}px`;

const place = (o) => `position:absolute;left:${px(o.x ?? 0)};${o.b !== undefined ? `bottom:${px(o.b)}` : `top:${px(o.y ?? 0)}`};`;
const turn = (o) => (o.rot || o.flip ? `transform:rotate(${o.rot ?? 0}deg)${o.flip ? ' scaleX(-1)' : ''};` : '');

/** One picture. `glow`: a coloured light round its outline; `cut`: a sticker edge. */
export function art(src, o) {
  const f = [];
  if (o.cut) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.push(`drop-shadow(${a * o.cut[0]}px ${b * o.cut[0]}px 0 ${o.cut[1]})`);
  if (o.glow) f.push(`drop-shadow(0 0 ${o.glow[0]}px ${o.glow[1]})`);
  if (o.shadow !== false) f.push(`drop-shadow(${(o.shadow ?? [0, 26, 30, 'rgba(0,0,0,.42)']).map((v) => (typeof v === 'number' ? `${v}px` : v)).join(' ')})`);
  if (o.filter) f.push(o.filter);
  return `<img src="${fileUrl(src)}" style="${place(o)}width:${px(o.w)};${turn(o)}opacity:${o.alpha ?? 1};${f.length ? `filter:${f.join(' ')};` : ''}${o.css ?? ''}">`;
}

/** A picture that fills the poster. */
export const cover = (src, css = '') => `<img src="${fileUrl(src)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;${css}">`;

/**
 * Lettering. lines: strings, or [string, colour]; every line is sized to fill `w` (up to `max` px).
 * `depth` px of solid extrusion under the letters, `stroke` px of ink round them.
 */
export function title(lines, o) {
  const depth = o.depth ?? 16;
  const ink = o.ink;
  const ex = Array.from({ length: Math.ceil(depth / 2) }, (_, i) => `0 ${(i + 1) * 2}px 0 ${o.side ?? ink}`).join(',');
  const body = lines
    .map((l) => {
      const [t, c, max] = Array.isArray(l) ? l : [l];
      return `<div class="ln" data-w="${o.w}" data-max="${max ?? o.max ?? 420}"><span style="color:${c ?? o.color ?? '#fff'}">${esc(t)}</span></div>`;
    })
    .join('');
  return `<div class="ttl" data-h="${o.h ?? 0}" style="${place(o)}width:${px(o.w)};${turn(o)}text-align:${o.align ?? 'center'};-webkit-text-stroke:${o.stroke ?? 22}px ${ink};text-shadow:${ex},0 ${depth + 14}px 26px rgba(0,0,0,.45);${o.css ?? ''}">${body}</div>`;
}

/** The real screen: a capture (or the part [x, y, w, h] of its 720×1280), cropped and tilted. */
export function phone(src, o) {
  const [cx, cy, cw, ch] = o.part ?? [0, 0, 720, 1280];
  const k = o.w / cw;
  const r = o.r ?? 76;
  return `<div style="${place(o)}width:${px(o.w)};height:${px(ch * k)};${turn(o)}border-radius:${r}px;background:url('${fileUrl(src)}') ${px(-cx * k)} ${px(-cy * k)}/${px(720 * k)} ${px(1280 * k)} no-repeat;
box-shadow:0 0 0 ${o.edge ?? 14}px ${o.frame ?? '#120b1c'},0 0 0 ${(o.edge ?? 14) + 5}px ${o.rim ?? 'rgba(255,255,255,.35)'},0 50px 90px rgba(0,0,0,.55);${o.css ?? ''}"></div>`;
}

/** Light beams from a point, every other sector coloured. */
export function rays(o) {
  const n = o.n ?? 18;
  const a = 360 / n;
  const R = o.r ?? 2600;
  const fade = o.fade ?? 0.75;
  return `<div style="position:absolute;left:${px(o.x - R)};top:${px(o.y - R)};width:${px(R * 2)};height:${px(R * 2)};opacity:${o.alpha ?? 0.4};transform:rotate(${o.rot ?? 0}deg);mix-blend-mode:${o.blend ?? 'normal'};
background:repeating-conic-gradient(${o.color} 0 ${a / 2}deg,transparent ${a / 2 + 0.15}deg ${a - 0.15}deg,${o.color} ${a}deg);
-webkit-mask:radial-gradient(circle,#000 0,rgba(0,0,0,.85) ${fade * 22}%,transparent ${fade * 70}%);mask:radial-gradient(circle,#000 0,rgba(0,0,0,.85) ${fade * 22}%,transparent ${fade * 70}%)"></div>`;
}

export const glow = (o) => `<div style="position:absolute;left:${px(o.x - o.r)};top:${px(o.y - o.r)};width:${px(o.r * 2)};height:${px(o.r * 2)};border-radius:50%;background:radial-gradient(circle,${o.color} 0,transparent 68%);opacity:${o.alpha ?? 1};mix-blend-mode:${o.blend ?? 'screen'}"></div>`;

/** A shade over an edge, so lettering and feet sit on the scene: from 'top' or 'bottom'. */
export const shade = (side, h, color) => `<div style="position:absolute;left:0;right:0;${side}:0;height:${px(h)};background:linear-gradient(to ${side === 'top' ? 'bottom' : 'top'},${color},transparent)"></div>`;

export const svg = (H, body, css = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0;overflow:visible;${css}">${body}</svg>`;

/** Comic burst: a spiked star. */
export function burst(o) {
  const n = o.n ?? 14;
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n + (o.rot ?? 0);
    const r = i % 2 ? o.r * (o.inner ?? 0.62) : o.r * (1 - 0.16 * ((i * 7) % 3) * 0.5);
    d += `${i ? 'L' : 'M'}${(o.x + Math.cos(a) * r).toFixed(1)} ${(o.y + Math.sin(a) * r).toFixed(1)}`;
  }
  return `<path d="${d}Z" fill="${o.fill}" stroke="${o.stroke ?? 'none'}" stroke-width="${o.sw ?? 0}" stroke-linejoin="round" opacity="${o.alpha ?? 1}"/>`;
}

/** A flat pill label. */
export const tag = (text, o) => `<div style="${place(o)}${turn(o)}padding:${o.pad ?? '14px 34px 18px'};border-radius:${o.r ?? 26}px;background:${o.bg};color:${o.color};font-size:${o.size ?? 54}px;line-height:1.05;white-space:nowrap;box-shadow:0 0 0 ${o.edge ?? 7}px ${o.ink},0 16px 0 ${o.ink};${o.css ?? ''}">${esc(text)}</div>`;

export function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIT = `<script>
window.__fit = () => {
  for (const T of document.querySelectorAll('.ttl')) {
    const lines = [...T.querySelectorAll('.ln')];
    const set = (k) => { for (const l of lines) {
      const s = l.firstChild; s.style.fontSize = '200px';
      const w = s.getBoundingClientRect ? s.offsetWidth : 1;
      l.style.fontSize = s.style.fontSize = Math.min(Number(l.dataset.max), 200 * (Number(l.dataset.w) - 24) / w) * k + 'px';
    } };
    set(1);
    const h = Number(T.dataset.h);
    if (h && T.offsetHeight > h) set(h / T.offsetHeight);
  }
};
</script>`;

/** What a poster gets: the size, the language and its sources. */
export function context(slug, cfg, locale, H) {
  const lang = locale === 'tr-TR' ? 'tr' : 'en';
  return {
    W,
    H,
    lang,
    look: cfg.look,
    /** tall enough for the App Store's phones, or Play's 9:16 */
    tall: H > 2600,
    t: (tr, en) => (lang === 'tr' ? tr : en),
    hero: (id) => {
      const p = join(heroDir(slug), `${id}.png`);
      if (!existsSync(p)) throw new Error(`missing cut-out ${p}: run node store/tools/heroes.mjs ${slug}`);
      return p;
    },
    raw: (id) => {
      const i = cfg.shots.findIndex((s) => s.id === id);
      const p = join(rawDir(slug, locale), `${String(i + 1).padStart(2, '0')}-${id}.png`);
      if (i < 0 || !existsSync(p)) throw new Error(`missing capture ${p}: run node store/tools/capture.mjs ${slug}`);
      return p;
    },
  };
}

/** Render one poster body at an exact size. */
export function renderPoster(look, body, { width, height, out }) {
  const k = width / W;
  const font = lookFont(look);
  return renderHtml(`<div style="position:absolute;left:0;top:0;width:${W}px;height:${height / k}px;overflow:hidden;transform:scale(${k});transform-origin:0 0;${font.css}">${body}</div>${FIT}`, {
    width,
    height,
    out,
    alpha: false,
    css: `${font.faces}
.ttl{paint-order:stroke fill;-webkit-text-stroke-linejoin:round;font-family:inherit;z-index:1}
.ln{white-space:nowrap;line-height:${look.leading ?? 0.94};paint-order:stroke fill}
.ln span{display:inline-block;paint-order:stroke fill;letter-spacing:${look.tracking ?? '0'}}`,
  });
}
