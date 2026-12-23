// The store posters of Sparkrise (store/tools/poster.mjs). The eye and the pick-ups are the game's
// own drawings (heroes.mjs), the sparks its skins redrawn large (trails.mjs), the shafts are drawn like the game's, in its world colours
// (src/textures.ts PALETTES); every screen is a real capture.
import { art, glow, phone, rand, rays, shade, svg, tag, title, W } from '../tools/lib/poster.mjs';
import { spark } from './trails.mjs';

/** a flown path: the head, then the level steps of each climb before it, newest first */
const CLIMB = { x: 850, y: 1230, legs: [560, -560, 560, -560] };
const NIGHT = { x: 330, y: 1800, legs: [-520, 520, -520] };

const INK = '#16052e';
const GOLD = '#ffd257';
const CREAM = '#fff3e0';
const T = (lines, o) => title(lines, { ink: INK, color: CREAM, max: 360, stroke: 24, depth: 20, ...o });

/**
 * A shaft along a path of centre points, as the game draws it: hatched night outside, the world's
 * two colours inside with its waves, a hot edge. c: { top, bottom, wall, deep, edge }.
 */
function shaft(H, pts, w, c, seed = 3) {
  const h = w / 2;
  const left = pts.map(([x, y]) => `${x - h} ${y}`);
  const right = pts.map(([x, y]) => `${x + h} ${y}`);
  const id = `s${seed}`;
  const body = `M${left.join('L')}L${[...right].reverse().join('L')}Z`;
  let waves = '';
  for (let y = -100; y < H + 200; y += 150) {
    const p = Array.from({ length: 23 }, (_, i) => `${-60 + i * 66} ${(y + Math.sin(i * 1.15 + y) * 30).toFixed(0)}`);
    waves += `<path d="M${p.join('L')}" fill="none" stroke="#fff" stroke-width="7" opacity=".26" stroke-linejoin="round"/>`;
  }
  const r = rand(seed);
  const dust = Array.from({ length: 46 }, () => `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(3 + r() * 9).toFixed(1)}" fill="#fff" opacity="${(0.25 + r() * 0.5).toFixed(2)}"/>`).join('');
  const edge = (p) => `<path d="M${p.join('L')}" fill="none" stroke="${c.edge}" stroke-width="22" stroke-linejoin="round" style="filter:drop-shadow(0 0 22px ${c.edge}) drop-shadow(0 0 60px ${c.edge})"/><path d="M${p.join('L')}" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>`;
  return svg(
    H,
    `<defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.top}"/><stop offset="1" stop-color="${c.bottom}"/></linearGradient>
<pattern id="h${id}" width="74" height="74" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="74" height="74" fill="${c.deep}"/><rect width="30" height="74" fill="${c.wall}"/></pattern><clipPath id="c${id}"><path d="${body}"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="url(#h${id})"/><path d="${body}" fill="${c.deep}" transform="translate(0 46)" opacity=".7"/><g clip-path="url(#c${id})"><rect width="${W}" height="${H}" fill="url(#g${id})"/>${waves}${dust}</g>${edge(left)}${edge(right)}`,
  );
}

/** the centre line of a flown path: `before` more climbs above the head, then its legs down */
function centre({ x, y, legs }, ahead, dy) {
  const up = [];
  let [cx, cy] = [x, y + dy];
  for (const l of ahead) {
    cx += l;
    cy -= Math.abs(l);
    up.unshift([cx, cy]);
  }
  const down = [];
  [cx, cy] = [x, y + dy];
  for (const l of legs) {
    cx -= l;
    cy += Math.abs(l);
    down.push([cx, cy]);
  }
  return [...up, ...down];
}

/** the flown part of the path, head first */
const flown = (p, dy = 0) => centre(p, [], dy).reduce((a, q) => (a.push(q), a), [[p.x, p.y + dy]]);

/** a laser gate as in the game */
const laser = (x0, y0, x1, y1) =>
  `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="#ff3d5a" stroke-width="64" stroke-linecap="round" opacity=".4"/><path d="M${x0} ${y0}L${x1} ${y1}" stroke="${INK}" stroke-width="46" stroke-linecap="round"/><path d="M${x0} ${y0}L${x1} ${y1}" stroke="#ff3d5a" stroke-width="32" stroke-linecap="round"/><path d="M${x0} ${y0}L${x1} ${y1}" stroke="#fff" stroke-width="9" stroke-linecap="round"/><circle cx="${x0}" cy="${y0}" r="26" fill="${INK}" stroke="#ff3d5a" stroke-width="9"/><circle cx="${x1}" cy="${y1}" r="26" fill="${INK}" stroke="#ff3d5a" stroke-width="9"/>`;

const PINK = { top: '#ff2d95', bottom: '#ffa53b', wall: '#3a0a5e', deep: '#16032b', edge: '#3ff6ff' };
const NAVY = { top: '#0b3a9c', bottom: '#00c2c7', wall: '#0c2470', deep: '#040a28', edge: '#fff35c' };

/** curling arms round a point */
function swirl(H, x, y, colors) {
  let s = '';
  const n = 14;
  for (let k = 0; k < n; k++) {
    const side = (o) => Array.from({ length: 34 }, (_, i) => {
      const t = i / 33;
      const a = ((k + o) / n) * Math.PI * 2 + t * 3.1;
      const r = 40 + t ** 1.35 * 2300;
      return `${(x + Math.cos(a) * r).toFixed(0)} ${(y + Math.sin(a) * r).toFixed(0)}`;
    });
    s += `<path d="M${side(0).join('L')}L${side(0.55).reverse().join('L')}Z" fill="${colors[k % colors.length]}"/>`;
  }
  return svg(H, s);
}

/** Play's feature graphic, 1320 × 645 units */
export const feature = ({ H, t, hero }) => `${shaft(H, [[1290, -200], [920, 170], [1290, 540], [960, 870]], 400, PINK, 3)}
${svg(H, spark({ trail: 'flame', shape: 'star', pts: [[985, 235], [1290, 540], [960, 870]], r: 104, turn: -12, width: 54 }))}
${art(hero('gem'), { x: 1080, y: 10, w: 130, rot: 12, glow: [24, '#5ff9ff'] })}
${T([[t('KIVILCIM', 'SPARKRISE'), GOLD]], { x: 44, y: 185, w: 800, h: 360, max: 260, rot: -6, stroke: 22, depth: 18 })}`;

export const posters = {
  // 1: one finger
  climb: ({ H, tall, t, hero }) => {
    const dy = tall ? 0 : -230;
    const path = centre(CLIMB, [150, -640, 640], dy);
    return `${shaft(H, path, 620, PINK, 3)}
${glow({ x: CLIMB.x, y: CLIMB.y + dy, r: 620, color: 'rgba(255,240,170,.85)' })}
${art(hero('gem'), { x: 950, y: 850 + dy, w: 230, rot: 12, glow: [40, '#5ff9ff'] })}
${svg(H, (tall ? laser(650, 700, 910, 700) : '') + spark({ trail: 'flame', shape: 'star', pts: flown(CLIMB, dy), r: 165, turn: 12, width: 88 }))}
${shade('top', 900, 'rgba(24,3,50,.85)')}
${T([t('BAS: SAĞA', 'HOLD: RIGHT'), [t('BIRAK: SOLA', 'LET GO: LEFT'), GOLD]], { x: 60, y: tall ? 170 : 80, w: 1200, h: 600, rot: -4 })}`;
  },

  // 2: the finale's eye
  boss: ({ H, tall, t, hero, raw }) => {
    const y = tall ? 1230 : 1010;
    return `${svg(H, `<rect width="${W}" height="${H}" fill="#5a0838"/>`)}
${rays({ x: 760, y, color: '#ff4f9a', alpha: 0.95, n: 18 })}
${glow({ x: 760, y, r: 1100, color: 'rgba(160,255,60,.4)' })}
${phone(raw('boss'), { x: 70, y: tall ? 1080 : 860, w: 860, part: [0, 130, 720, 1150], rot: -7, r: 64, edge: 18, frame: INK, rim: '#9dff3a' })}
${art(hero('eyePink'), { x: tall ? 180 : 230, y: y - (tall ? 560 : 540), w: tall ? 1260 : 1160, rot: 8, glow: [60, 'rgba(157,255,58,.9)'], shadow: [0, 50, 40, 'rgba(20,0,30,.75)'] })}
${shade('top', 800, 'rgba(50,2,40,.8)')}
${T([t('GÖZÜNÜ', 'STARE IT'), [t('KIRPMA!', 'DOWN!'), '#b8ff4a']], { x: 70, y: tall ? 150 : 104, w: 1180, h: tall ? 600 : 500, rot: -4 })}`;
  },

  // 3: twenty-four trails
  trail: ({ H, tall, t }) => {
    const ox = 660;
    const oy = H + (tall ? 420 : 380);
    const fan = [
      ['lava', 'orb', -25, 0.3], ['aurora', 'hex', 25, 0.3], ['candy', 'dart', -17.5, 0.62], ['galaxy', 'diamond', 17.5, 0.62], ['sky', 'ring', -9.5, 0.9], ['supernova', 'orb', 9.5, 0.9], ['prism', 'star', 0, 1.0],
    ].map(([trail, shape, deg, k], i) => {
      const a = (deg * Math.PI) / 180;
      const len = (tall ? 2230 : 1830) * (0.62 + 0.38 * k) * (i === 6 ? 1.04 : 0.93);
      const at = (d) => [ox + Math.sin(a) * d, oy - Math.cos(a) * d];
      return spark({ trail, shape, pts: [at(len), at(120)], r: i === 6 ? 190 : 122, turn: deg, width: i === 6 ? 92 : 62, seed: 5 + i });
    });
    return `${svg(H, `<defs><radialGradient id="n" cx=".5" cy="1" r="1.1"><stop offset="0" stop-color="#8a2ad0"/><stop offset=".5" stop-color="#3b0f7a"/><stop offset="1" stop-color="#12032e"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#n)"/>`)}
${rays({ x: ox, y: oy, color: '#b45aff', alpha: 0.35, n: 24, r: 3400 })}
${svg(H, fan.join(''))}
${shade('top', 620, 'rgba(18,3,46,.85)')}
${T([[t('24 İZ', '24 TRAILS'), GOLD, 470], [t('SENİNKİ HANGİSİ?', 'WHICH IS YOURS?'), CREAM, 170]], { x: 60, y: tall ? 130 : 96, w: 1200, h: tall ? 640 : 490, rot: -4 })}`;
  },

  // 4: lights out
  dark: ({ H, tall, t, raw }) => {
    const dy = tall ? 0 : -300;
    return `${shaft(H, centre(NIGHT, [560, -700], dy), 640, NAVY, 7)}
${svg(H, `<defs><radialGradient id="d" gradientUnits="userSpaceOnUse" cx="${NIGHT.x + 60}" cy="${NIGHT.y + dy}" r="1150"><stop offset="0" stop-color="#02061c" stop-opacity="0"/><stop offset=".42" stop-color="#02061c" stop-opacity=".12"/><stop offset="1" stop-color="#02061c" stop-opacity=".93"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#d)"/>`)}
${glow({ x: NIGHT.x, y: NIGHT.y + dy, r: 560, color: 'rgba(255,240,170,.8)' })}
${phone(raw('dark'), { x: 560, y: tall ? 760 : 580, w: 640, part: [30, 170, 660, 900], rot: 6, r: 56, edge: 16, frame: '#050a24', rim: '#fff35c' })}
${svg(H, spark({ trail: 'champion', shape: 'star', pts: flown(NIGHT, dy), r: 170, turn: -14, width: 78 }))}
${T([t('IŞIKLAR', 'LIGHTS OUT,'), [t('SÖNÜYOR!', 'FLY ON!'), '#fff35c']], { x: 60, y: tall ? 160 : 92, w: 1200, h: tall ? 620 : 500, rot: -4 })}`;
  },

  // 5: the vortex turns the view
  vortex: ({ H, tall, t, raw }) => {
    const y = tall ? 1640 : 1350;
    return `${svg(H, `<rect width="${W}" height="${H}" fill="#2a1fb0"/>`)}${swirl(H, 660, y, ['#12c7d6', '#1b6fe0', '#0fa3d1', '#3a2bd9'])}
${glow({ x: 660, y, r: 1000, color: 'rgba(180,255,255,.7)' })}
${phone(raw('vortex'), { x: 250, y: y - (tall ? 800 : 730), w: 820, part: [0, 150, 720, 1130], rot: 17, r: 64, edge: 18, frame: INK, rim: '#ff5fa8' })}
${svg(H, spark({ trail: 'prism', shape: 'diamond', pts: flown({ x: 620, y: y + 420, legs: [440, -440, 440] }), r: 160, turn: 8, width: 74 }))}
${shade('top', 760, 'rgba(6,20,90,.8)')}
${T([t('DÜNYA', 'THE WORLD'), [t('DÖNÜYOR!', 'SPINS!'), '#ff8ac4']], { x: 60, y: tall ? 150 : 96, w: 1200, h: tall ? 640 : 500, rot: -5 })}`;
  },

  // 6: the pick-ups
  powers: ({ H, tall, t, hero, raw }) => {
    const k = tall ? 1 : 0.84;
    const y0 = tall ? 800 : 590;
    const items = [
      ['shield', t('Kalkan', 'Shield'), 40, 0, '#3ff6ff', '#0b5f9e', -8],
      ['magnet', t('Mıknatıs', 'Magnet'), 60, 640, '#ff5a8a', '#8a1240', 6],
      ['slow', t('Yavaş zaman', 'Slow time'), 40, 1280, '#ffd257', '#8a4a08', -6],
    ];
    const orb = 560 * k;
    return `${svg(H, `<defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff3d8b"/><stop offset="1" stop-color="#ff9a3d"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#p)"/>`)}
${rays({ x: 660, y: H * 0.58, color: '#ffe07a', alpha: 0.6, n: 20 })}
${phone(raw('powers'), { x: 560, y: y0 + 40, w: 760, part: [0, 0, 720, 1280], rot: 7, r: 64, edge: 18, frame: INK, rim: GOLD })}
${items
  .map(([id, name, x, y, c, d, rot]) => {
    const Y = y0 + y * k;
    return `<div style="position:absolute;left:${x}px;top:${Y}px;width:${orb}px;height:${orb}px;border-radius:50%;background:radial-gradient(circle at 36% 28%,#fff 0,${c} 26%,${d} 88%);box-shadow:inset 0 -26px 40px rgba(0,0,0,.35),inset 0 0 0 16px rgba(255,255,255,.35),0 0 0 16px ${INK},0 36px 50px rgba(40,0,40,.55),0 0 90px ${c}"></div>
${art(hero(id), { x: x + orb * 0.14, y: Y + orb * 0.12, w: orb * 0.72, rot, shadow: [0, 14, 8, 'rgba(0,0,0,.45)'] })}${tag(name, { x: x + orb * 0.24, y: Y + orb * 0.86, bg: CREAM, color: INK, ink: INK, size: 64, rot: rot / 2 })}`;
  })
  .join('')}
${shade('top', 620, 'rgba(120,8,70,.75)')}
${T([t('GÜÇLERİ', 'GRAB THE'), [t('KAP!', 'POWER!'), GOLD]], { x: 60, y: tall ? 130 : 88, w: 1200, h: tall ? 600 : 470, rot: -4 })}`;
  },

  // 7: five worlds
  levels: ({ H, tall, t, hero, raw }) => {
    const worlds = [['#ff2d95', '#ffa53b'], ['#00b4ff', '#6dff8a'], ['#8a3bff', '#ff6ad5'], ['#ff5a1f', '#ffd93d'], ['#00d9c0', '#2a7bff']];
    const h = (H + 700) / 5;
    const bands = worlds
      .map(([a, b], i) => {
        const y = -100 + i * h;
        return `<defs><linearGradient id="w${i}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path d="M-20 ${y + 260}L${W + 20} ${y - 260}V${y + h - 260}L-20 ${y + h + 260}Z" fill="url(#w${i})"/><path d="M-20 ${y + 260}L${W + 20} ${y - 260}" stroke="${INK}" stroke-width="34"/><path d="M-20 ${y + 260}L${W + 20} ${y - 260}" stroke="#fff" stroke-width="9"/>`;
      })
      .join('');
    return `${svg(H, bands)}
${phone(raw('levels'), { x: 210, y: tall ? 860 : 660, w: 900, part: [0, 110, 720, 1160], rot: -6, r: 64, edge: 18, frame: INK, rim: GOLD })}
${art(hero('star'), { x: -120, y: tall ? 1960 : 1590, w: 620, rot: -16, glow: [40, '#fff0a0'] })}
${art(hero('star'), { x: 880, y: tall ? 700 : 520, w: 480, rot: 18, glow: [40, '#fff0a0'] })}
${art(hero('gem'), { x: 860, y: tall ? 2090 : 1700, w: 520, rot: 14, glow: [40, '#aefcff'] })}
${shade('top', 760, 'rgba(70,4,80,.8)')}
${T([t('5 DÜNYA', '5 WORLDS'), [t('50 BÖLÜM', '50 LEVELS'), GOLD]], { x: 60, y: tall ? 130 : 92, w: 1200, h: tall ? 640 : 510, rot: -4 })}`;
  },

  // 8: the shop
  shop: ({ H, tall, t, hero, raw }) => `${svg(H, `<defs><radialGradient id="q" cx=".6" cy=".55" r=".9"><stop offset="0" stop-color="#ff7a1f"/><stop offset=".5" stop-color="#b01a4a"/><stop offset="1" stop-color="#2a0838"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#q)"/>`)}
${rays({ x: 760, y: H * 0.55, color: '#ffc23a', alpha: 0.45, n: 20 })}
${phone(raw('shop'), { x: 370, y: tall ? 790 : 610, w: 860, part: [0, 110, 720, 1170], rot: 6, r: 64, edge: 18, frame: INK, rim: GOLD })}
${svg(H, spark({ trail: 'aurora', shape: 'hex', pts: [[190, tall ? 1010 : 830], [-400, tall ? 1600 : 1420]], r: 105, width: 54 }) + spark({ trail: 'candy', shape: 'dart', pts: [[250, tall ? 1530 : 1290], [-400, tall ? 2180 : 1940]], r: 120, turn: 45, width: 60 }) + spark({ trail: 'supernova', shape: 'star', pts: [[370, tall ? 2280 : 1880], [-480, tall ? 3130 : 2730]], r: 190, turn: 10, width: 92 }))}
${art(hero('gem'), { x: 860, y: tall ? 2230 : 1800, w: 420, rot: 16, glow: [36, '#5ff9ff'] })}
${shade('top', 760, 'rgba(42,8,56,.8)')}
${T([t('TARZINI', 'SHOW YOUR'), [t('KONUŞTUR!', 'STYLE!'), GOLD]], { x: 60, y: tall ? 150 : 96, w: 1200, h: tall ? 600 : 490, rot: -4 })}`,
};
