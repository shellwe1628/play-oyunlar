// The store posters of Fossil Odds (store/tools/poster.mjs). The fossils, pickaxes and assistant are
// the game's own drawings lit as carved stone (heroes.mjs); every screen is a real capture and
// every number is one the game shows.
import { art, glow, phone, rand, rays, shade, svg, title, W } from '../tools/lib/poster.mjs';

const INK = '#1a0d06';
const GOLD = '#ffc94d';
const BONE = '#fff3dc';
const T = (lines, o) => title(lines, { ink: INK, color: BONE, max: 330, stroke: 20, depth: 20, ...o });

/** A wall of rock: beds of the layer's colours, lit as rough stone. bands: [[colour, height], …] */
function rock(H, bands, o = {}) {
  const r = rand(o.seed ?? 3);
  let y = -120;
  let s = '';
  let sky = '';
  for (const [c, h] of bands) {
    const pts = [];
    for (let x = -80; x <= W + 80; x += 110) pts.push(`${x} ${(y + (r() - 0.5) * 56).toFixed(0)}`);
    s += `<path d="M${pts.join('L')}L${W + 80} ${H + 200}L-80 ${H + 200}Z" fill="${c}"/><path d="M${pts.join('L')}" fill="none" stroke="#000" stroke-width="16" opacity=".28"/>`;
    if (o.sky && c === bands[1][0]) sky = `<path d="M${pts.join('L')}L${W + 80} -200L-80 -200Z" fill="url(#sky)"/>`;
    y += h;
  }
  const id = `rk${o.seed ?? 3}`;
  return svg(
    H,
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${o.sky?.[0]}"/><stop offset="1" stop-color="${o.sky?.[1]}"/></linearGradient><filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".0045 .0075" numOctaves="6" seed="${o.seed ?? 3}" result="n"/>
<feDiffuseLighting in="n" surfaceScale="${o.rough ?? 34}" diffuseConstant="1.25" lighting-color="#fff4e2" result="d"><feDistantLight azimuth="235" elevation="50"/></feDiffuseLighting><feComposite in="SourceGraphic" in2="d" operator="arithmetic" k1="1.15"/></filter></defs>
<g filter="url(#${id})"><rect x="-80" y="-80" width="${W + 160}" height="${H + 160}" fill="${bands[0][0]}"/>${s}</g>${sky}`,
  );
}

/** cracks running out from a point; `light` shines through them */
function cracks(H, x, y, R, light, seed = 4, n = 9) {
  const r = rand(seed);
  let d = '';
  const run = (px, py, a, len, w) => {
    let q = [];
    let cx = px;
    let cy = py;
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 0.8;
      cx += (Math.cos(a) * len) / steps;
      cy += (Math.sin(a) * len) / steps;
      q.push([cx, cy, w * (1 - (i + 1) / steps)]);
      if (w > 14 && i === 2) run(cx, cy, a + (r() < 0.5 ? 0.8 : -0.8), len * 0.45, w * 0.5);
    }
    const side = (k) => q.map(([ax, ay, aw]) => `${(ax - Math.sin(a) * aw * k).toFixed(0)} ${(ay + Math.cos(a) * aw * k).toFixed(0)}`);
    d += `M${px - Math.sin(a) * w} ${py + Math.cos(a) * w}L${side(1).join('L')}L${side(-1).reverse().join('L')}L${px + Math.sin(a) * w} ${py - Math.cos(a) * w}Z`;
  };
  for (let i = 0; i < n; i++) run(x, y, (i / n) * Math.PI * 2 + r() * 0.4, R * (0.7 + r() * 0.6), 34);
  return svg(H, `<path d="${d}" fill="#120804" stroke="#120804" stroke-width="10" stroke-linejoin="round"/>${light ? `<path d="${d}" fill="${light}" style="filter:drop-shadow(0 0 16px ${light}) drop-shadow(0 0 44px ${light})"/>` : ''}`);
}

/** rock chips thrown from a point */
function chips(H, x, y, R, colors, o = {}) {
  const r = rand(o.seed ?? 6);
  let s = '';
  for (let i = 0; i < (o.n ?? 26); i++) {
    const a = r() * Math.PI * 2;
    const d = R * (0.5 + r() * 0.75);
    const k = 16 + r() * r() * (o.size ?? 84);
    const cx = x + Math.cos(a) * d;
    const cy = y + Math.sin(a) * d;
    const m = 5 + Math.floor(r() * 2);
    const p = Array.from({ length: m }, (_, j) => [cx + Math.cos((j / m) * 6.283 + a) * k * (0.7 + r() * 0.5), cy + Math.sin((j / m) * 6.283 + a) * k * (0.6 + r() * 0.5)]);
    const c = colors[i % colors.length];
    const str = (q) => q.map((v) => v.map((n) => n.toFixed(0)).join(' ')).join('L');
    s += `<path d="M${str(p)}Z" fill="${c}"/><path d="M${str(p.slice(0, 3))}L${cx.toFixed(0)} ${cy.toFixed(0)}Z" fill="#000" opacity=".3"/><path d="M${str(p.slice(3))}L${cx.toFixed(0)} ${cy.toFixed(0)}Z" fill="#fff" opacity=".28"/>`;
  }
  return svg(H, s, 'filter:drop-shadow(0 16px 12px rgba(0,0,0,.45))');
}
/** the hole a find comes out of */
const pit = (H, x, y, r, lit) => svg(H, `<path d="${burstPath(x, y, r)}" fill="#1a0c06"/><path d="${burstPath(x, y, r * 0.93)}" fill="${lit}" opacity=".35"/>`, 'filter:drop-shadow(0 0 24px rgba(0,0,0,.6))');
const burstPath = (x, y, R) => {
  const r = rand(17);
  return Array.from({ length: 22 }, (_, i) => `${i ? 'L' : 'M'}${(x + Math.cos((i / 22) * 6.283) * R * (0.88 + r() * 0.2)).toFixed(0)} ${(y + Math.sin((i / 22) * 6.283) * R * (0.88 + r() * 0.2)).toFixed(0)}`).join('') + 'Z';
};

/** the hall's arch: a ring of cut stones round a dark bay, and the plinth at `floor` */
function vault(H, floor) {
  const [cx, r, spring] = [660, 610, floor - 900];
  const n = 15;
  let s = '';
  // the bay shows the layers the bones came from
  const beds = ['#35424a', '#444a34', '#5e4224', '#582e20', '#3e2a40', '#253a42', '#1f2b3a'];
  s = `<defs><clipPath id="bay"><path d="M${cx - r} ${H + 50}V${spring}A${r} ${r} 0 0 1 ${cx + r} ${spring}V${H + 50}Z"/></clipPath></defs><g clip-path="url(#bay)">${beds
    .map((c, i) => {
      const y = spring - r + i * 235;
      return `<path d="M0 ${y}C330 ${y - 70} 520 ${y + 80} 800 ${y + 10}S1180 ${y - 60} 1320 ${y + 20}V${H + 60}H0Z" fill="${c}"/>`;
    })
    .join('')}</g><path d="M${cx - r} ${H + 50}V${spring}A${r} ${r} 0 0 1 ${cx + r} ${spring}V${H + 50}" fill="none" stroke="#0c0502" stroke-width="70" opacity=".5" style="filter:blur(24px)"/>`;
  const stone = (pts, c) => `<path d="M${pts.map((p) => p.map((v) => v.toFixed(0)).join(' ')).join('L')}Z" fill="${c}" stroke="#1a0d06" stroke-width="12" stroke-linejoin="round"/>`;
  for (let i = 0; i < n; i++) {
    const [a, b] = [Math.PI * (1 + i / n), Math.PI * (1 + (i + 1) / n)];
    const at = (an, d) => [cx + Math.cos(an) * d, spring + Math.sin(an) * d];
    s += stone([at(a, r), at(b, r), at(b, r + 150), at(a, r + 150)], ['#8f6a44', '#7d5936', '#9a7550'][i % 3]);
  }
  for (let y = spring, i = 0; y < H; y += 170, i++) for (const x of [cx - r - 150, cx + r]) s += stone([[x, y], [x + 150, y], [x + 150, y + 170], [x, y + 170]], ['#7d5936', '#8f6a44'][i % 2]);
  return `${s}<rect x="-40" y="${floor}" width="1400" height="${H - floor + 60}" fill="#5b3b20"/><rect x="-40" y="${floor}" width="1400" height="46" fill="#a57a4c"/><path d="M-40 ${floor + 46}H1360" stroke="#1a0d06" stroke-width="12"/>`;
}

const L = {
  topsoil: ['#a9713f', '#965f33', '#bc8350', '#86512a'],
  iceage: ['#b4cdd8', '#94b2c1'], cretaceous: ['#d6804a', '#bd6a38'], deepsea: ['#4b86a6', '#3b718f'], coalswamp: ['#5b7346', '#4a6038'], amberforest: ['#e09a3c', '#bf7624'], saltcaves: ['#f2e4e0', '#d2b8bd'],
  geode: ['#8662b0', '#6f4f98'], magma: ['#a84422', '#53261f'], firstseas: ['#2f8a88', '#1e6060'], trench: ['#2f4f86', '#1c3358'], crater: ['#6f6680', '#494360'], rift: ['#7e46b8', '#402a74'],
};

/** Play's feature graphic, 1320 × 645 units */
export const feature = ({ H, t, hero }) => `${rock(H, [[L.topsoil[2], 260], [L.topsoil[0], 220], [L.topsoil[3], 400]], { seed: 3 })}
${cracks(H, 960, 330, 760, null, 4, 10)}
${pit(H, 960, 330, 290, '#ffb84a')}
${rays({ x: 960, y: 330, color: '#ffe09a', alpha: 0.5, n: 16, r: 900, blend: 'screen' })}
${art(hero('ember'), { x: 1010, y: 210, w: 400, rot: 14, shadow: [0, 16, 14, 'rgba(0,0,0,.6)'] })}
${art(hero('crown'), { x: 610, y: -20, w: 640, rot: -7, glow: [34, 'rgba(255,200,90,.9)'], shadow: [0, 20, 16, 'rgba(0,0,0,.7)'] })}
${chips(H, 1100, 180, 230, [L.topsoil[0], L.topsoil[2], '#6b4324'], { seed: 6, n: 22, size: 46 })}
${art(hero('pick'), { x: 910, y: -30, w: 440, rot: -22, shadow: [0, 20, 16, 'rgba(0,0,0,.65)'] })}
${T(t(['FOSİL', ['ŞANSI', GOLD]], ['FOSSIL', ['ODDS', GOLD]]), { x: 50, y: 90, w: 560, h: 450, max: 230, rot: -4, stroke: 18, depth: 18 })}`;

export const posters = {
  // 1: one more blow
  dig: ({ H, tall, t, hero }) => {
    const y = tall ? 1720 : 1410;
    return `${rock(H, [[L.topsoil[2], 700], [L.topsoil[0], 620], [L.topsoil[1], 560], [L.topsoil[3], 900]], { seed: 3 })}
${glow({ x: 640, y, r: 1250, color: 'rgba(255,214,130,.65)', blend: 'soft-light' })}
${cracks(H, 640, y, 1180, null, 4, 10)}
${pit(H, 640, y, tall ? 610 : 560, '#ffb84a')}
${rays({ x: 640, y, color: '#ffe09a', alpha: 0.5, n: 16, r: 1300, blend: 'screen' })}
${art(hero('crown'), { x: tall ? -40 : 10, y: y - (tall ? 720 : 660), w: tall ? 1340 : 1240, rot: -7, glow: [60, 'rgba(255,200,90,.9)'], shadow: [0, 40, 30, 'rgba(0,0,0,.7)'] })}
${chips(H, 1010, y - 420, 420, [L.topsoil[0], L.topsoil[2], '#6b4324'], { seed: 6, n: 30, size: 100 })}
${art(hero('pick'), { x: tall ? 610 : 640, y: y - (tall ? 700 : 640), w: 980, rot: -22, shadow: [0, 44, 30, 'rgba(0,0,0,.65)'] })}
${shade('top', 800, 'rgba(40,18,6,.7)')}
${T([t('KAZ, KIR,', 'DIG IT UP,'), [t('NADİRİ BUL!', 'FIND THE RARE!'), GOLD]], { x: 60, y: tall ? 170 : 90, w: 1200, h: 620, rot: -2 })}`;
  },

  // 2: a finished giant of the hall comes alive
  giants: ({ H, tall, t, hero }) => {
    const w = tall ? 2700 : 2280;
    const x = tall ? -80 : -50;
    const y = tall ? 740 : 560;
    const at = (gx, gy) => [x + ((gx + 410) / 806) * w, y + ((gy + 530) / 806) * w];
    const [ex, ey] = at(-220, -444);
    const floor = at(0, 0)[1];
    const v = tall ? 420 : 360;
    const beam = (x0, x1, x2, x3, a) => `<path d="M${x0} -80L${x1} -80L${x2} ${floor}L${x3} ${floor}Z" fill="#ffce7a" opacity="${a}"/>`;
    return `${rock(H, [['#5a3c24', 900], ['#4c311d', 800], ['#3f2817', 1400]], { seed: 61, rough: 30 })}
${svg(H, vault(H, floor), 'filter:url(#rk61)')}
${glow({ x: 640, y: y + 700, r: 1250, color: 'rgba(255,140,40,.38)' })}
${svg(H, beam(360, 560, 700, -260, 0.2) + beam(560, 760, 1180, 420, 0.24) + beam(780, 960, 1720, 1000, 0.18), 'filter:blur(26px);mix-blend-mode:screen')}
${svg(H, `<ellipse cx="860" cy="${floor + 16}" rx="980" ry="70" fill="#0c0502" opacity=".8"/>`, 'filter:blur(26px)')}
${art(hero('rex'), { x, y, w, glow: [34, 'rgba(255,190,90,.6)'], shadow: [26, 40, 26, 'rgba(10,3,0,.8)'] })}
${glow({ x: ex, y: ey, r: 260, color: 'rgba(255,130,10,1)' })}${glow({ x: ex, y: ey, r: 84, color: '#fff2b0' })}
${art(hero('visitor'), { x: 150, y: floor - v * 1.55, w: v, shadow: [0, 26, 18, 'rgba(0,0,0,.7)'] })}
${glow({ x: 150 + v * 0.18, y: floor - v * 0.5, r: 300, color: 'rgba(255,190,90,.7)' })}
${shade('top', 900, 'rgba(24,10,3,.85)')}
${T([t('KEMİKLERİ BUL,', 'FIND THE BONES,'), [t('DEVİ CANLANDIR!', 'WAKE THE GIANT!'), GOLD]], { x: 60, y: tall ? 170 : 80, w: 1200, h: tall ? 600 : 500, rot: -3 })}`;
  },

  // 3: the find of the run, with its true odds
  grand: ({ H, tall, t, hero, raw }) => {
    const y = tall ? 1450 : 1180;
    return `${rock(H, [['#6b1f16', 900], ['#53180f', 700], ['#3c110b', 900]], { seed: 8 })}
${glow({ x: 660, y, r: 1300, color: 'rgba(255,130,30,.85)' })}
${rays({ x: 660, y, color: '#ffc23a', alpha: 0.85, n: 20, blend: 'screen' })}
${chips(H, 660, y, 720, ['#8a3a24', '#ff9a3c', '#53261f'], { seed: 12, n: 34, size: 90 })}
${art(hero('ember'), { x: tall ? -90 : 0, y: y - (tall ? 750 : 660), w: tall ? 1500 : 1320, rot: 12, glow: [80, 'rgba(255,190,60,.95)'], shadow: [0, 50, 40, 'rgba(0,0,0,.7)'] })}
${phone(raw('grand'), { x: 100, b: tall ? 170 : 90, w: 1120, part: [18, 792, 684, 236], rot: -3, r: 44, edge: 10, frame: INK, rim: GOLD })}
${shade('top', 800, 'rgba(40,6,2,.8)')}
${T([[t('15.000’DE', '1 IN'), BONE], [t('BİR!', '15,000!'), GOLD]], { x: 80, y: tall ? 130 : 60, w: 1160, h: tall ? 700 : 560, rot: -3, max: 420, stroke: 26, depth: 26 })}`;
  },

  // 4: hold and drill
  fever: ({ H, tall, t, hero, raw }) => {
    const y = tall ? 1500 : 1230;
    return `${rock(H, [['#8a3a24', 700], ['#6b2a1c', 700], ['#4a1a12', 1200]], { seed: 21 })}
${cracks(H, 700, y, 1500, '#ff9a2a', 9, 12)}
${glow({ x: 700, y, r: 1100, color: 'rgba(255,120,20,.75)' })}
${phone(raw('fever'), { x: 250, y: tall ? 800 : 640, w: 900, part: [25, 280, 670, 745], rot: 5, r: 60, frame: INK, rim: '#ff9a2a' })}
${chips(H, 700, y + 300, 640, ['#ffb03b', '#8a3a24', '#53261f'], { seed: 31, n: 22, size: 80 })}
${art(hero('helperup'), { x: tall ? -420 : -390, b: tall ? -260 : -330, w: tall ? 1560 : 1400, glow: [40, 'rgba(255,150,50,.7)'], shadow: [0, 40, 30, 'rgba(0,0,0,.65)'] })}
${shade('top', 760, 'rgba(50,10,2,.8)')}
${T([[t('ATEŞ MODU!', 'FEVER TIME!'), '#ff9a2a'], [t('BASILI TUT, DEL', 'HOLD TO DRILL'), BONE, 170]], { x: 60, y: tall ? 150 : 80, w: 1200, h: 560, rot: -3, stroke: 24 })}`;
  },

  // 5: the collection
  museum: ({ H, tall, t, hero }) => {
    const ids = ['gold', 'triloblue', 'horned', 'geode', 'skullfire', 'jade', 'star', 'violet', 'claw', 'wolf', 'leaf', 'angler', 'amberskull', 'greenswirl', 'tooth', 'trilo', 'prism', 'fernblue', 'paw', 'bluestar'];
    const cols = ['geode', 'magma', 'deepsea', 'amberforest', 'firstseas', 'rift', 'cretaceous', 'coalswamp', 'trench', 'crater'];
    const w = 360;
    const y0 = tall ? 730 : 560;
    const cell = ids
      .map((id, i) => {
        const x = -72 + (i % 4) * (w + 20);
        const y = y0 + Math.floor(i / 4) * (w + 24) + (i % 2 ? 40 : 0);
        const c = L[cols[(i * 3) % cols.length]];
        return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${w}px;border-radius:44px;background:radial-gradient(circle at 50% 40%,${c[0]},${c[1]} 78%);box-shadow:inset 0 10px 0 rgba(255,255,255,.22),inset 0 -16px 0 rgba(0,0,0,.28),0 0 0 9px ${INK},0 20px 0 ${INK},0 40px 40px rgba(0,0,0,.5)"></div>${art(hero(id), { x: x - 20, y: y - 26, w: w + 40, rot: ((i * 37) % 17) - 8, shadow: [0, 16, 12, 'rgba(0,0,0,.55)'] })}`;
      })
      .join('');
    return `${rock(H, [['#3d4a63', 800], ['#2d3850', 900], ['#222b40', 1200]], { seed: 14 })}
${cell}
${shade('top', 700, 'rgba(18,22,40,.75)')}
${T([[t('156 FOSİL', '156 FOSSILS'), GOLD], [t('HEPSİNİ TOPLA', 'COLLECT THEM ALL'), BONE, 170]], { x: 60, y: tall ? 150 : 70, w: 1200, h: 560, stroke: 24 })}`;
  },

  // 6: thirteen layers, all the way down
  map: ({ H, tall, t, hero }) => {
    const list = [
      ['topsoil', 'bone'], ['iceage', 'triloblue'], ['cretaceous', 'gold'], ['deepsea', 'tooth'], ['coalswamp', 'greenswirl'], ['amberforest', 'leaf'], ['saltcaves', 'claw'],
      ['geode', 'violet'], ['magma', 'ember'], ['firstseas', 'trilo'], ['trench', 'wolf'], ['crater', 'kingrift'], ['rift', 'prism'],
    ];
    const top = tall ? 760 : 600;
    const h = (H - top) / 13;
    const side = [70, 960, 300, 860, 90, 980, 250, 900, 60, 930, 240, 880, 420];
    return `${rock(H, [['#7cc0e0', top + 100], ...list.map(([l]) => [L[l][0], h])], { seed: 26, rough: 26, sky: ['#1f8fd6', '#ffe3b0'] })}
${svg(H, `<rect x="560" y="${top - 40}" width="200" height="${H}" fill="#140904" opacity=".82"/>` + Array.from({ length: 26 }, (_, i) => `<rect x="574" y="${top + 20 + i * 92}" width="172" height="20" rx="6" fill="#8a5a30" stroke="${INK}" stroke-width="5"/>`).join('') + `<rect x="548" y="${top - 60}" width="26" height="${H}" fill="#a86c38" stroke="${INK}" stroke-width="6"/><rect x="746" y="${top - 60}" width="26" height="${H}" fill="#a86c38" stroke="${INK}" stroke-width="6"/>`)}
${list.map(([, id], i) => art(hero(id), { x: side[i] - (tall ? 20 : 0), y: top + i * h - (tall ? 60 : 50), w: tall ? 310 : 260, rot: ((i * 53) % 40) - 20, glow: [18, 'rgba(255,240,190,.75)'], shadow: [0, 14, 10, 'rgba(0,0,0,.6)'] })).join('')}
${art(hero('helper'), { x: 180, y: top + h * 4.4, w: 900, glow: [26, 'rgba(255,220,130,.9)'] })}
${shade('bottom', 700, 'rgba(20,4,50,.65)')}
${T([[t('13 KATMAN', '13 LAYERS'), GOLD], [t('DERİNE İN!', 'GO DEEPER!'), BONE]], { x: 60, y: tall ? 150 : 70, w: 1200, h: tall ? 600 : 500, rot: -2, stroke: 24 })}`;
  },

  // 7: the boss block
  boss: ({ H, tall, t, hero, raw }) => {
    const y = tall ? 1660 : 1370;
    return `${rock(H, [['#2f8a88', 800], ['#257573', 700], ['#1a5454', 1200]], { seed: 45 })}
${cracks(H, 660, y, 1300, '#5affea', 13, 11)}
${phone(raw('boss'), { x: 190, y: tall ? 770 : 600, w: 940, part: [40, 280, 640, 460], rot: 4, r: 56, frame: INK, rim: '#5affea' })}
${glow({ x: 660, y: y + 200, r: 1000, color: 'rgba(60,240,220,.6)' })}
${art(hero('skullsea'), { x: tall ? -60 : 40, b: tall ? -170 : -250, w: tall ? 1440 : 1240, rot: 5, glow: [70, 'rgba(90,255,234,.85)'], shadow: [0, 40, 30, 'rgba(0,0,0,.7)'] })}
${art(hero('pickgold'), { x: tall ? 640 : 660, y: y - 330, w: 820, rot: -16, shadow: [0, 40, 26, 'rgba(0,0,0,.65)'] })}
${shade('top', 760, 'rgba(2,40,44,.8)')}
${T([[t('PATRON BLOĞU', 'BOSS BLOCKS'), BONE], [t('PARÇALA!', 'SMASH THEM!'), GOLD]], { x: 60, y: tall ? 150 : 70, w: 1200, h: tall ? 590 : 500, rot: -3, stroke: 24 })}`;
  },

  // 8: the skill tree
  skills: ({ H, tall, t, hero, raw }) => `${rock(H, [['#6b4a9c', 800], ['#523780', 700], ['#3a2560', 1200]], { seed: 52 })}
${rays({ x: 700, y: H * 0.5, color: '#c9a4ff', alpha: 0.5, n: 18, blend: 'screen' })}
${phone(raw('skills'), { x: 70, y: tall ? 800 : 640, w: 850, part: [0, 130, 720, 990], rot: -5, r: 60, frame: INK, rim: GOLD })}
${art(hero('helper'), { x: tall ? 250 : 330, b: tall ? -290 : -270, w: tall ? 1500 : 1330, flip: true, glow: [40, 'rgba(201,164,255,.8)'], shadow: [0, 40, 30, 'rgba(0,0,0,.65)'] })}
${shade('top', 760, 'rgba(30,12,66,.8)')}
${T([t('EKİBİNİ', 'POWER UP'), [t('GÜÇLENDİR!', 'YOUR CREW!'), GOLD]], { x: 60, y: tall ? 150 : 92, w: 1200, h: tall ? 600 : 540, rot: -3 })}`,
};
