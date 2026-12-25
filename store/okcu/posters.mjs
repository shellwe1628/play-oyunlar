// The store posters of Noodle Archers (store/tools/poster.mjs). Every figure, weapon, island and
// sky is the game's own model (heroes.mjs); every screen is a real capture (listing.config.mjs).
import { art, burst, cover, glow, phone, rand, rays, shade, svg, tag, title } from '../tools/lib/poster.mjs';

const INK = '#1b0f33';
const GOLD = '#ffc93c';
const CREAM = '#fff6e0';
const RED = '#ff5a4a';

/** the game's dotted aim line: from (x0, y0), bending down by `drop` */
function dotted(H, x0, y0, vx, vy, drop, n, r0 = 24) {
  let s = '';
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const r = r0 * (1 - 0.55 * t);
    s += `<circle cx="${x0 + vx * t}" cy="${y0 + vy * t + drop * t * t}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="${r * 0.32}" opacity="${1 - 0.5 * t}"/>`;
  }
  return svg(H, s);
}

/** speed streaks fanning out from a point */
function streaks(H, x, y, o) {
  const r = rand(o.seed ?? 5);
  let s = '';
  for (let i = 0; i < (o.n ?? 40); i++) {
    const a = (i / (o.n ?? 40)) * Math.PI * 2 + r() * 0.12;
    const r0 = o.from + r() * 160;
    const len = 300 + r() * 900;
    const w = 0.004 + r() * 0.012;
    const p = (ang, d) => `${(x + Math.cos(ang) * d).toFixed(0)} ${(y + Math.sin(ang) * d).toFixed(0)}`;
    s += `<path d="M${p(a, r0)} L${p(a - w, r0 + len)} L${p(a + w, r0 + len)}Z" fill="${o.color ?? '#fff'}" opacity="${(0.35 + r() * 0.5) * (o.alpha ?? 1)}"/>`;
  }
  return svg(H, s);
}

/** a firework shell bursting: petals of sparks in two colours */
function firework(x, y, R, a, b, seed) {
  const r = rand(seed);
  let s = `<circle cx="${x}" cy="${y}" r="${R * 0.2}" fill="#fff"/><circle cx="${x}" cy="${y}" r="${R * 0.42}" fill="${a}" opacity=".45"/>`;
  for (let k = 0; k < 2; k++) {
    const n = k ? 14 : 20;
    for (let i = 0; i < n; i++) {
      const an = ((i + k * 0.5) / n) * Math.PI * 2 + r() * 0.08;
      const d1 = R * (k ? 0.62 : 1) * (0.86 + r() * 0.2);
      const d0 = d1 * 0.42;
      const c = Math.cos(an);
      const q = Math.sin(an);
      s += `<path d="M${x + c * d0} ${y + q * d0} L${x + c * d1} ${y + q * d1 + R * 0.05}" stroke="${k ? b : a}" stroke-width="${R * 0.035}" stroke-linecap="round"/><circle cx="${x + c * d1}" cy="${y + q * d1 + R * 0.05}" r="${R * 0.045}" fill="#fff7d8"/>`;
    }
  }
  return s;
}

const T = (lines, o) => title(lines, { ink: INK, max: 400, ...o });

/** Play's feature graphic, 1320 × 645 units */
export const feature = ({ H, t, hero }) => `${cover(hero('meadow'), 'object-position:50% 47%;filter:saturate(1.15)')}
${glow({ x: 960, y: 330, r: 620, color: 'rgba(255,250,210,.75)' })}
${art(hero('foeA'), { x: 900, y: -20, w: 480, rot: -6 })}
${art(hero('aim'), { x: 500, b: -390, w: 860 })}
${dotted(H, 985, 170, 90, 0, -10, 3, 14)}
${title(t(['SALLANAN', ['OKÇULAR', GOLD]], ['NOODLE', ['ARCHERS', GOLD]]), { x: 50, y: 110, w: 590, h: 420, ink: INK, max: 220, rot: -4, stroke: 18, depth: 16 })}`;

export const posters = {
  // 1: pull, let go: one archer, one arrow, everyone flying
  aim: ({ H, tall, t, hero }) => {
    return `${cover(hero('meadow'))}
${shade('top', 900, 'rgba(12,60,150,.55)')}
${art(hero('isle'), { x: 880, b: tall ? 560 : 430, w: 620, rot: 4, shadow: false })}
${art(hero('foeA'), { x: 560, y: tall ? 830 : 640, w: 860, rot: -8 })}
${art(hero('foeB'), { x: 905, y: tall ? 1560 : 1280, w: 470, rot: 14 })}
${dotted(H, tall ? 640 : 560, tall ? 1440 : 1190, 300, -330, 60, 6)}
${art(hero('aim'), { x: -260, b: -330, w: tall ? 1640 : 1440 })}
${T([t('NİŞAN AL,', 'TAKE AIM,'), [t('DÜŞÜR!', 'DROP ’EM!'), GOLD]], { x: 70, y: tall ? 150 : 84, w: 1180, h: tall ? 760 : 610, rot: -3 })}`;
  },

  // 2: the duel: red against blue, two thumbs on one phone
  duel: ({ H, tall, t, hero }) => {
    const [l, r] = tall ? [1960, 1640] : [1580, 1290];
    const half = (id, clip, tint) => `<div style="position:absolute;inset:0;clip-path:polygon(${clip})">${cover(hero(id), 'filter:saturate(1.15)')}<div style="position:absolute;inset:0;background:${tint}"></div>`;
    const cx = 660;
    const cy = (l + r) / 2;
    return `${half('crystal', `0 0,1320px 0,1320px ${r}px,0 ${l}px`, 'linear-gradient(200deg,rgba(30,90,255,.55),rgba(20,30,120,.6))')}
${rays({ x: 900, y: r - 420, color: '#8fc0ff', alpha: 0.6, n: 22 })}
${art(hero('blue'), { x: tall ? -190 : -40, y: tall ? 560 : 395, w: tall ? 2120 : 1800, glow: [40, 'rgba(160,205,255,.8)'] })}</div>
${half('dunes', `0 ${l}px,1320px ${r}px,1320px ${H}px,0 ${H}px`, 'linear-gradient(20deg,rgba(190,20,40,.62),rgba(255,90,50,.5))')}
${rays({ x: 420, y: l + 380, color: '#ffb09a', alpha: 0.6, n: 22 })}</div>
${svg(H, `<path d="M-40 ${l + 10}L1360 ${r - 10}" stroke="${INK}" stroke-width="46"/><path d="M-40 ${l + 10}L1360 ${r - 10}" stroke="${GOLD}" stroke-width="20"/>`)}
<div style="position:absolute;inset:0;clip-path:polygon(0 0,1320px 0,1320px ${H}px,0 ${H}px)">${art(hero('red'), { x: tall ? -470 : -400, y: tall ? 1560 : 1235, w: tall ? 2180 : 1850, glow: [40, 'rgba(255,200,170,.8)'] })}</div>
${svg(H, burst({ x: cx + 290, y: cy + 110, r: 235, inner: 0.78, n: 14, fill: INK }) + burst({ x: cx + 290, y: cy + 110, r: 205, inner: 0.78, n: 14, fill: GOLD }), 'filter:drop-shadow(0 20px 20px rgba(20,10,50,.5))')}
${T([['VS', '#fff']], { x: cx + 110, y: cy + 5, w: 360, h: 210, max: 200, rot: -8, stroke: 16, depth: 14 })}
${shade('top', 800, 'rgba(14,20,90,.8)')}
${T([[t('DÜELLO!', 'DUEL!'), GOLD], [t('TEK TELEFONDA İKİ KİŞİ', '2 PLAYERS, 1 PHONE'), '#fff', 130]], { x: 60, y: tall ? 130 : 64, w: 1200, h: tall ? 560 : 440, max: 330, rot: -3 })}`;
  },

  // 3: the headshot, from the wrong end
  headshot: ({ H, tall, t, hero, raw }) => {
    const cy = tall ? 1700 : 1400;
    const cx = 800;
    return `${cover(hero('snow'))}
${shade('top', 1000, 'rgba(20,60,150,.65)')}
${streaks(H, cx, cy, { from: 560, seed: 9 })}
${phone(raw('headshot'), { x: 50, y: tall ? 760 : 590, w: tall ? 860 : 800, part: [0, 150, 720, 1130], rot: -6, r: 64, frame: INK, rim: '#ffffff' })}
${svg(H, burst({ x: cx, y: cy, r: 600, inner: 0.7, n: 15, fill: '#fff' }) + burst({ x: cx, y: cy, r: 530, inner: 0.7, n: 15, fill: GOLD }) + burst({ x: cx, y: cy, r: 400, inner: 0.72, n: 15, fill: '#ff8a2a', rot: 0.1 }), 'filter:drop-shadow(0 20px 30px rgba(20,10,50,.45))')}
${art(hero('victim'), { x: tall ? 90 : 120, y: cy - (tall ? 710 : 660), w: tall ? 1380 : 1280, rot: 8, shadow: [0, 34, 34, 'rgba(60,20,0,.55)'] })}
${T([[t('KAFADAN!', 'HEADSHOT!'), CREAM]], { x: 40, y: tall ? 190 : 100, w: 1240, h: 420, rot: -5, max: 520, ink: '#7a1020', side: INK, stroke: 30, depth: 26 })}`;
  },

  // 4: every boss of the nine worlds
  bosses: ({ H, tall, t, hero }) => `${cover(hero('canyon'), 'filter:saturate(1.15) brightness(.8)')}
${rays({ x: 660, y: H * 0.5, color: '#ffb35a', alpha: 0.55, n: 22 })}
${shade('top', 1100, 'rgba(50,8,40,.85)')}
${shade('bottom', 700, 'rgba(50,8,40,.8)')}
${art(hero('bosses'), { x: tall ? -330 : -200, b: tall ? -40 : -130, w: tall ? 1980 : 1720, glow: [40, 'rgba(255,150,70,.75)'] })}
${T([[t('9 PATRON', '9 BOSSES'), GOLD], [t('SENİ BEKLİYOR', 'WANT A WORD'), '#fff', 190]], { x: 70, y: tall ? 140 : 70, w: 1180, h: tall ? 640 : 520, max: 400 })}`,

  // 5: the arsenal
  weapons: ({ H, tall, t, hero }) => {
    const k = tall ? 1 : 0.8;
    const y0 = tall ? 30 : -30;
    const items = [
      ['wBow', t('Yay', 'Bow'), 20, 640, 0, 470],
      ['wCrossbow', t('Arbalet', 'Crossbow'), 470, 600, 0, 440],
      ['wSpear', t('Mızrak', 'Spear'), 900, 690, 0, 450],
      ['wBoomerang', t('Bumerang', 'Boomerang'), -30, 1230, -8, 430],
      ['wSling', t('Sapan', 'Sling'), 935, 1290, 10, 400],
    ];
    const at = (y) => y0 + y * k;
    return `${cover(hero('castle'), 'filter:saturate(1.25)')}
${shade('top', 1200, 'rgba(24,44,170,.85)')}
${glow({ x: 660, y: H * 0.6, r: 900, color: 'rgba(255,255,255,.8)' })}
${items.map(([id, , x, y, rot, w]) => art(hero(id), { x: x + (id === 'wBoomerang' ? 60 : id === 'wSpear' ? -40 : 0), y: at(y), w: w * (tall ? 1 : 0.88), rot, cut: [7, '#fff'] })).join('')}
${art(hero('armed'), { x: tall ? -130 : -70, b: tall ? -470 : -560, w: tall ? 1620 : 1500 })}
${items.map(([, name, x, y, , w], i) => tag(name, { x: x + w * 0.24, y: at(y) + w * (tall ? 0.92 : 0.8), bg: i % 2 ? '#2f6bff' : RED, color: '#fff', ink: INK, size: 56, rot: i % 2 ? 3 : -4 })).join('')}
${tag(t('Fişek Atar', 'Firework Tube'), { x: tall ? 760 : 760, y: at(tall ? 2010 : 2110), bg: GOLD, color: INK, ink: INK, size: 62, rot: -5 })}
${T([[t('6 SİLAH', '6 WEAPONS'), GOLD]], { x: 90, y: tall ? 130 : 60, w: 1140, h: 460, max: 470, rot: -3, depth: 22 })}`;
  },

  // 6: the fork in the road
  route: ({ H, tall, t, hero, raw }) => `${cover(hero('jungle'))}
${shade('top', 900, 'rgba(4,60,50,.75)')}
${glow({ x: 780, y: H * 0.5, r: 900, color: 'rgba(255,244,170,.6)' })}
${phone(raw('route'), { x: 330, y: tall ? 800 : 640, w: 900, part: [30, 170, 660, 830], rot: 5, r: 60, frame: INK, rim: GOLD })}
${art(hero('scout'), { x: -330, b: tall ? -330 : -420, w: tall ? 1330 : 1150, glow: [30, 'rgba(255,240,170,.55)'] })}
${T([t('YOLUNU', 'PICK YOUR'), [t('SEÇ!', 'PATH!'), GOLD]], { x: 80, y: tall ? 140 : 76, w: 1160, h: tall ? 660 : 540, max: 360, rot: -3 })}`,

  // 7: the chest
  chest: ({ tall, t, hero, raw }) => {
    const w = 1990;
    const y = tall ? 90 : -120;
    return `<div style="position:absolute;inset:0;background:#142a72"></div>
<img src="${`file://${raw('chest')}`}" style="position:absolute;left:${660 - w / 2}px;top:${y}px;width:${w}px;-webkit-mask:linear-gradient(transparent 14%,#000 22%,#000 52%,transparent 60%)">
${glow({ x: 660, y: y + 1200, r: 820, color: 'rgba(255,190,60,.4)' })}
${art(hero('joy'), { x: tall ? -130 : -30, b: tall ? -390 : -440, w: tall ? 1640 : 1400, rot: 4, glow: [36, 'rgba(255,210,90,.7)'] })}
${shade('top', 760, '#0f1f5c')}
${T([t('SANDIĞI', 'CRACK IT'), [t('AÇ!', 'OPEN!'), GOLD]], { x: 90, y: tall ? 140 : 70, w: 1140, h: tall ? 700 : 540, max: 380, rot: 3 })}`;
  },

  // 8: fireworks over the lava
  firework: ({ H, tall, t, hero, raw }) => `${cover(hero('lava'), 'filter:saturate(1.2)')}
${shade('top', 800, 'rgba(40,4,30,.75)')}
${glow({ x: 900, y: tall ? 1200 : 980, r: 900, color: 'rgba(255,140,40,.7)' })}
${phone(raw('firework'), { x: 440, y: tall ? 760 : 600, w: 820, part: [0, 330, 720, 900], rot: 6, r: 64, edge: 18, frame: INK, rim: '#ffb03b' })}
${svg(H, firework(230, tall ? 1050 : 850, 260, '#6ff0ff', '#ffffff', 8) + firework(1010, tall ? 2010 : 1660, 400, '#ffd23f', '#ff5a3c', 12))}
${art(hero('foeC'), { x: 640, y: tall ? 1640 : 1320, w: 760, rot: -10, glow: [30, '#ffb03b'] })}
${art(hero('foeD'), { x: -10, y: tall ? 790 : 610, w: 520, rot: 10, glow: [26, '#6ff0ff'] })}
${art(hero('blaster'), { x: tall ? -430 : -400, b: tall ? -330 : -350, w: tall ? 1700 : 1480, glow: [34, 'rgba(255,130,40,.75)'] })}
${T([t('FİŞEKLE', 'BLAST THEM'), [t('UÇUR!', 'SKY HIGH!'), '#ff8a3a']], { x: 80, y: tall ? 130 : 70, w: 1160, h: tall ? 640 : 520, max: 360, rot: -3 })}`,
};
