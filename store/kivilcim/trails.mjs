// Sparks on their trails at poster size. The game's trails are made for a 30 px ribbon in motion;
// blown up their steps show, so here the same skins (src/sim/skins.ts: colours, styles, shapes)
// are drawn as smooth vectors. spark({ trail, shape, pts, r }) returns SVG; pts run head first.
import { rand } from '../tools/lib/poster.mjs';

const INK = '#16052e';
const SKIN = {
  // [head, middle, tail]
  flame: ['#fff2a8', '#ffb01f', '#ff4a12'], lava: ['#ffe14d', '#ff8a2a', '#ff3d2e'], sky: ['#d6f4ff', '#6fc4ff', '#2e9bff'], mint: ['#b8fff0', '#5af5c8', '#18e6a5'],
  candy: ['#ffd1f0', '#ff86d2', '#ff3fae'], lime: ['#f4ffb0', '#c0ff62', '#8cff2e'], aurora: ['#8dffcf', '#6fc0ff', '#8a5bff'], galaxy: ['#f0d8ff', '#a884ff', '#5b3dff'],
  prism: ['#ffffff', '#ffe066', '#ff5ad1'], supernova: ['#fff8e0', '#ffb23a', '#ff6a00'], champion: ['#fff3b0', '#ffd23f', '#ffb000'], neon: ['#ffffff', '#8dffee', '#2effe0'],
};
const RAINBOW = ['#ff3b4e', '#ff9a2e', '#ffe23d', '#3dea6a', '#35b8ff', '#9b5bff'];

/** points every ~`step` px along a polyline, with the distance flown so far (0…1) */
function walk(pts, step) {
  const out = [];
  const len = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const all = len.reduce((a, b) => a + b, 0);
  let done = 0;
  for (let i = 0; i < len.length; i++) {
    const n = Math.max(1, Math.round(len[i] / step));
    for (let k = i ? 1 : 0; k <= n; k++) out.push([pts[i][0] + ((pts[i + 1][0] - pts[i][0]) * k) / n, pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * k) / n, (done + (len[i] * k) / n) / all]);
    done += len[i];
  }
  return out;
}
/** a filled band round the walked path: half width by distance, each side roughened */
function band(w, half, rough = 0, r = () => 0.5) {
  const side = (s) =>
    w.map(([x, y, t], i) => {
      const a = w[Math.max(0, i - 2)];
      const b = w[Math.min(w.length - 1, i + 2)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const h = half(t) * (1 + (r() - 0.35) * rough) * s;
      return `${(x - ((b[1] - a[1]) / l) * h).toFixed(1)} ${(y + ((b[0] - a[0]) / l) * h).toFixed(1)}`;
    });
  return `M${side(1).join('L')}L${side(-1).reverse().join('L')}Z`;
}

const star = (n, R, k, rot = -Math.PI / 2) => Array.from({ length: n * 2 }, (_, i) => `${(Math.cos(rot + (i * Math.PI) / n) * R * (i % 2 ? k : 1)).toFixed(1)} ${(Math.sin(rot + (i * Math.PI) / n) * R * (i % 2 ? k : 1)).toFixed(1)}`).join('L');
const HEADS = {
  star: (R) => `M${star(5, R * 1.12, 0.5)}Z`,
  diamond: (R) => `M0 ${-R}L${R} 0L0 ${R}L${-R} 0Z`,
  hex: (R) => `M${star(3, R, 1)}Z`,
  dart: (R) => `M0 ${-R * 1.1}L${R * 0.85} ${R * 0.8}L0 ${R * 0.4}L${-R * 0.85} ${R * 0.8}Z`,
  orb: (R) => `M${-R} 0A${R} ${R} 0 1 1 ${R} 0A${R} ${R} 0 1 1 ${-R} 0Z`,
};
HEADS.ring = HEADS.orb;

let uid = 0;
export function spark({ trail, shape = 'orb', pts, r: R = 110, turn = 0, seed = 5, width }) {
  const [c0, c1, c2] = SKIN[trail];
  const id = `t${++uid}`;
  const r = rand(seed);
  const W = width ?? R * 0.62;
  const w = walk(pts, 26);
  const [hx, hy] = pts[0];
  const [ex, ey] = pts.at(-1);
  const taper = (k) => (t) => W * k * (1 - t * 0.55);
  const grad = `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${hx}" y1="${hy}" x2="${ex}" y2="${ey}"><stop offset="0" stop-color="${c0}"/><stop offset=".3" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient><radialGradient id="${id}h" cx=".35" cy=".28" r=".85"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="${c0 === '#ffffff' ? '#fff6c8' : c0}"/><stop offset="1" stop-color="${c1}"/></radialGradient>`;
  const fill = `url(#${id})`;
  let s = `<path d="${band(w, taper(1.9))}" fill="${c2}" opacity=".55" style="filter:blur(${W * 0.7}px)"/>`;
  const core = `<path d="${band(w, (t) => W * 0.26 * (1 - t))}" fill="#fff" opacity=".95" style="filter:blur(3px)"/>`;
  const ribbon = `<path d="${band(w, taper(1.16))}" fill="${INK}" stroke-linejoin="round"/><path d="${band(w, taper(1))}" fill="${fill}"/>`;
  const specks = (n, spread, draw) => {
    for (let i = 0; i < n; i++) {
      const [x, y, t] = w[Math.floor((i / n) * w.length * 0.96 + r() * 3) % w.length];
      const a = r() * 6.283;
      const d = W * spread * (0.3 + r() * 0.9);
      s += draw(x + Math.cos(a) * d, y + Math.sin(a) * d, (0.35 + r() * 0.8) * (1 - t * 0.5), i);
    }
  };
  const twinkle = (x, y, k, c = '#fff') => `<path d="M${star(4, W * 0.62 * k, 0.16)}Z" transform="translate(${x} ${y})" fill="${c}"/>`;
  if (trail === 'flame' || trail === 'lava' || trail === 'supernova') {
    // tongues: ragged bands, each hotter and thinner
    const coarse = walk(pts, W * 0.42);
    s += `<path d="${band(coarse, taper(1.35), 0.95, r)}" fill="${c2}"/><path d="${band(coarse, taper(0.98), 0.8, r)}" fill="${c1}"/><path d="${band(coarse, taper(0.58), 0.6, r)}" fill="${c0}"/>${core}`;
    specks(trail === 'lava' ? 16 : 30, 2, (x, y, k) => `<rect x="${-W * 0.15 * k}" y="${-W * 0.15 * k}" width="${W * 0.3 * k}" height="${W * 0.3 * k}" transform="translate(${x} ${y}) rotate(45)" fill="${k > 0.7 ? '#fff2a8' : c1}"/>`);
  } else if (trail === 'prism') {
    // six bands inside each other
    s += `<path d="${band(w, () => W * 1.34)}" fill="${INK}"/>`;
    RAINBOW.forEach((c, i) => (s += `<path d="${band(w, () => W * (1.22 - i * 0.19))}" fill="${c}"/>`));
    s += core;
    specks(16, 1.8, (x, y, q) => twinkle(x, y, q));
  } else if (trail === 'candy') {
    for (const [x, y, t] of walk(pts, W * 1.5).reverse()) s += `<circle cx="${x}" cy="${y}" r="${W * 0.92 * (1 - t * 0.5)}" fill="${INK}"/><circle cx="${x}" cy="${y}" r="${W * 0.76 * (1 - t * 0.5)}" fill="${t < 0.25 ? c0 : t < 0.6 ? c1 : c2}"/><circle cx="${x - W * 0.24}" cy="${y - W * 0.26}" r="${W * 0.18 * (1 - t * 0.5)}" fill="#fff"/>`;
  } else if (trail === 'aurora') {
    s += `<path d="${band(w, taper(1.7))}" fill="${fill}" opacity=".5"/>${ribbon}<path d="${band(w, (t) => W * (0.5 + 0.25 * Math.sin(t * 40)))}" fill="#eafff6" opacity=".75"/>`;
  } else if (trail === 'galaxy') {
    s += ribbon + core;
    specks(26, 1.9, (x, y, q, i) => (i % 3 ? `<circle cx="${x}" cy="${y}" r="${W * 0.14 * q}" fill="${c0}"/>` : twinkle(x, y, q)));
  } else {
    s += ribbon + core;
    specks(14, 1.7, (x, y, q) => twinkle(x, y, q, c0));
  }
  const d = HEADS[shape](R);
  const ring = trail === 'supernova' ? `<circle r="${R * 1.5}" fill="none" stroke="${c1}" stroke-width="${R * 0.09}"/><circle r="${R * 1.75}" fill="none" stroke="${c2}" stroke-width="${R * 0.04}"/>` : '';
  const hole = shape === 'ring' ? `<circle r="${R * 0.42}" fill="${INK}"/><circle r="${R * 0.2}" fill="#fff"/>` : `<ellipse cx="${-R * 0.26}" cy="${-R * 0.22}" rx="${R * 0.17}" ry="${R * 0.11}" transform="rotate(-35)" fill="#fff" opacity=".95"/>`;
  s += `<circle cx="${hx}" cy="${hy}" r="${R * 1.7}" fill="${c0}" opacity=".6" style="filter:blur(${R * 0.5}px)"/><g transform="translate(${hx} ${hy})">${ring}<g transform="rotate(${turn})" stroke-linejoin="round"><path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="${R * 0.42}"/><path d="${d}" fill="url(#${id}h)" stroke="#fff" stroke-width="${R * 0.07}"/>${hole}</g></g>`;
  return `<defs>${grad}</defs>${s}`;
}
