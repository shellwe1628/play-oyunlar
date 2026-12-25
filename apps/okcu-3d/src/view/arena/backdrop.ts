/**
 * The world behind the action, per theme: a gradient sky, sun or moon, stars, far ranges, near
 * hills with their trees / pines / cacti / lantern strings, a foreground rise, mist between the
 * layers, distant floating islands, drifting clouds and the ambient weather (pollen, snow, sand,
 * fireflies; the 2D game's worlds.ts in depth), and for the 2026-12 chapters a vine jungle with a
 * waterfall, a crystal cavern of glowing prisms and a clockwork keep with turning gears. The tenth
 * world, Sunset Canyon, is the modes' arena and exists only here (./themes.ts).
 *
 * Every layer is a group at its own depth, scaled so that it is authored in the gameplay plane's
 * logical px (like the 2D art) yet sits far behind it: the camera's sway, kick, zoom and shake
 * then give real parallax. The backdrop is unlit: shading is baked into vertex colours and the
 * whole of it draws with a handful of cheap materials. A theme change sinks the old world's
 * layers and raises the new one while sky, sun, clouds and lights blend.
 */
import * as THREE from 'three';
import { LOGICAL_H, LOGICAL_W, m, sx, sy } from '../../coords';
import { CALM, EYE_LIFT, HEMI_NAME, REST_DIST, SUN_NAME } from '../stage';
import { ARENA_THEMES as THEMES, type ArenaTheme as Theme } from './themes';
import { INK, LANTERN, PINK, baked, dotTexture, easeInOut, glowTexture, jitter, merge, mixHex, shadeHex, tintHex } from './util';

const W = LOGICAL_W;
const H = LOGICAL_H;
/** authored margins around the frame, px (parallax, kick, zoom and shake never show an edge) */
const X0 = -260;
const X1 = W + 260;
const BOTTOM = H + 320;
/** how far a world's layers sink when it leaves, plane metres */
const DROP = 19;

const backMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const mistMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });

interface Layer {
  group: THREE.Group;
  s: number;
  baseY: number;
  /** 0 nearest … 1 farthest: far layers move a beat later */
  order: number;
}

function makeLayer(parent: THREE.Object3D, Z: number): Layer {
  const s = (REST_DIST + Z) / REST_DIST;
  const group = new THREE.Group();
  group.scale.setScalar(s);
  const baseY = EYE_LIFT * (1 - s);
  group.position.set(0, baseY, -Z);
  parent.add(group);
  return { group, s, baseY, order: Math.min(1, Z / 300) };
}

// ---------------------------------------------------------------- geometry helpers (plane px in, metres out)

const flatC = (geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry => baked(geo, color, color, false);

/** A filled silhouette from a crest line down to the bottom, with a vertical colour ramp. */
function ridge(yAt: (x: number) => number, top: number, mid: number, bottom: number, band = 130, step = 24): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const cT = new THREE.Color(top);
  const cM = new THREE.Color(mid);
  const cB = new THREE.Color(bottom);
  const quad = (xa: number, ya0: number, ya1: number, xb: number, yb0: number, yb1: number, c0: THREE.Color, c1: THREE.Color): void => {
    pos.push(sx(xa), sy(ya0), 0, sx(xa), sy(ya1), 0, sx(xb), sy(yb0), 0, sx(xb), sy(yb0), 0, sx(xa), sy(ya1), 0, sx(xb), sy(yb1), 0);
    col.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c0.r, c0.g, c0.b, c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c1.r, c1.g, c1.b);
  };
  for (let x = X0; x < X1; x += step) {
    const ya = yAt(x);
    const yb = yAt(x + step);
    quad(x, ya, ya + band, x + step, yb, yb + band, cT, cM);
    quad(x, ya + band, BOTTOM, x + step, yb + band, BOTTOM, cM, cB);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A band of haze: clear at the top and bottom, `alpha` in the middle. */
function mist(yTop: number, yMid: number, yBot: number, color: number, alpha: number): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const xs = [sx(X0), sx(X1)];
  const ys = [sy(yTop), sy(yMid), sy(yBot)];
  const as = [0, alpha, 0];
  const pos: number[] = [];
  const col: number[] = [];
  for (let r = 0; r < 2; r++) {
    const v = [
      [0, r],
      [0, r + 1],
      [1, r],
      [1, r],
      [0, r + 1],
      [1, r + 1],
    ];
    for (const [xi, yi] of v) {
      pos.push(xs[xi!]!, ys[yi!]!, 0);
      col.push(c.r, c.g, c.b, as[yi!]!);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}

function blob(x: number, y: number, r: number, lit: number, shade: number, sqY = 1, z = 0): THREE.BufferGeometry {
  return baked(new THREE.SphereGeometry(m(r), 9, 7).scale(1, sqY, 0.7).translate(sx(x), sy(y), z), lit, shade, false);
}

/** A cone standing on (x, y): pines, peaks. */
function cone(x: number, y: number, r: number, h: number, sides: number, lit: number, shade: number, extra?: (out: THREE.Color, p: THREE.Vector3) => void, seed = 0): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.ConeGeometry(m(r), m(h), sides, extra ? 3 : 1);
  if (seed) g = jitter(g.translate(0, m(h) * 0.5, 0), 0.07, seed).translate(0, -m(h) * 0.5, 0);
  g.rotateY(0.4 + seed).scale(1, 1, 0.6).translate(sx(x), sy(y) + m(h) / 2, 0);
  return baked(g, lit, shade, true, extra ? (out, p) => extra(out, p) : undefined);
}

function box(x: number, y: number, w: number, h: number, d: number, lit: number, shade: number, z = 0): THREE.BufferGeometry {
  return baked(new THREE.BoxGeometry(m(w), m(h), m(d)).translate(sx(x), sy(y), z), lit, shade, true);
}

/** A thin bar between two px points (lantern strings). */
function bar(x0: number, y0: number, x1: number, y1: number, t: number, color: number): THREE.BufferGeometry {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const g = new THREE.BoxGeometry(m(len), m(t), m(t)).rotateZ(Math.atan2(-(y1 - y0), x1 - x0)).translate(sx((x0 + x1) / 2), sy((y0 + y1) / 2), 0);
  return flatC(g, color);
}

/** A small floating island far off, already hazed toward the sky. */
function farIsland(r: number, capLit: number, capShade: number, rockLit: number, rockShade: number, seed: number): THREE.BufferGeometry {
  const R = m(r);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(baked(new THREE.SphereGeometry(R, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.3, 0.7), capLit, capShade, false));
  parts.push(baked(new THREE.CylinderGeometry(R, R * 0.96, R * 0.16, 12).scale(1, 1, 0.7).translate(0, -R * 0.08, 0), capShade, shadeHex(capShade, 0.9), false));
  const rock = jitter(new THREE.ConeGeometry(R * 0.94, R * 1.5, 8, 2).rotateX(Math.PI), 0.1, seed).scale(1, 1, 0.7).translate(0, -R * 0.9, 0);
  parts.push(baked(rock, rockLit, rockShade, true));
  return merge(parts);
}

// ---------------------------------------------------------------- the four worlds

interface Bob {
  obj: THREE.Object3D;
  y: number;
  amp: number;
  speed: number;
  phase: number;
}

interface WorldSet {
  root: THREE.Group;
  layers: Layer[];
  bobs: Bob[];
  /** glow sprites that pulse (lanterns) */
  glows: THREE.Sprite[];
  /** 0 hidden … 1 fully risen */
  presence: number;
  animate: ((time: number) => void) | null;
}

function addMesh(layer: Layer, geo: THREE.BufferGeometry, mat: THREE.Material = backMat): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = true;
  layer.group.add(mesh);
  return mesh;
}

function addIslands(set: WorldSet, th: Theme, defs: [number, number, number, number][], capHex: number): void {
  defs.forEach(([x, y, r, Z], i) => {
    const haze = 0.3 + Math.min(0.35, Z / 700);
    const hz = (c: number): number => mixHex(c, th.skyBottom, haze);
    const layer = makeLayer(set.root, Z);
    set.layers.push(layer);
    const mesh = addMesh(layer, farIsland(r, hz(tintHex(capHex, 0.15)), hz(shadeHex(capHex, 0.85)), hz(th.under), hz(th.underDark), i + 3));
    mesh.position.set(sx(x), sy(y), 0);
    set.bobs.push({ obj: mesh, y: sy(y), amp: m(5 + i * 2), speed: 0.35 + i * 0.09, phase: i * 2.1 });
  });
}

function buildMeadow(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const far2 = makeLayer(set.root, 290);
  addMesh(far2, ridge((x) => H * 0.565 - Math.abs(Math.sin(x * 0.0045 + 0.8)) * 90 - Math.sin(x * 0.013) * 14, mixHex(th.far, sky, 0.55), mixHex(th.far, sky, 0.7), mixHex(th.far, sky, 0.8), 160));
  const far = makeLayer(set.root, 190);
  addMesh(far, ridge((x) => H * 0.6 - Math.abs(Math.sin(x * 0.006)) * 70 - Math.sin(x * 0.021) * 10, tintHex(th.far, 0.12), th.far, th.farShade, 110));
  addMesh(makeLayer(set.root, 150), mist(H * 0.56, H * 0.66, H * 0.8, sky, 0.5), mistMat);

  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.74 - Math.abs(Math.sin(x * 0.009 + 1)) * 52 - Math.sin(x * 0.021) * 10;
  const parts: THREE.BufferGeometry[] = [ridge(yNear, tintHex(th.near, 0.16), th.near, mixHex(th.nearShade, 0x3f8f76, 0.5), 90)];
  const crownLit = mixHex(th.nearShade, th.near, 0.55);
  const crownShade = shadeHex(th.nearShade, 0.86);
  for (let i = -2; i < 9; i++) {
    const x = 40 + i * 128 + (((i % 2) + 2) % 2) * 30;
    const y = yNear(x) + 10;
    const k = 1 + (((i * 7) % 5) + 5) % 5 * 0.09;
    parts.push(box(x, y - 8, 7 * k, 30 * k, 7, shadeHex(th.nearShade, 0.8), shadeHex(th.nearShade, 0.62)));
    parts.push(blob(x, y - 30 * k, 22 * k, crownLit, crownShade, 1.05));
    parts.push(blob(x - 13 * k, y - 20 * k, 14 * k, crownLit, crownShade));
    parts.push(blob(x + 14 * k, y - 22 * k, 13 * k, crownLit, crownShade));
  }
  addMesh(near, merge(parts));
  set.layers.push(far2, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.72, H * 0.82, H * 0.95, sky, 0.38), mistMat);

  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.9 - Math.abs(Math.sin(x * 0.0062 + 2.2)) * 46 - Math.sin(x * 0.017) * 9;
  const foreTop = mixHex(th.nearShade, 0x4f9a7c, 0.5);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(foreTop, 0.1), foreTop, shadeHex(foreTop, 0.72), 80)];
  const bushLit = mixHex(foreTop, th.near, 0.35);
  const bushShade = shadeHex(foreTop, 0.8);
  for (let i = 0; i < 7; i++) {
    const x = -90 + i * 150 + ((i * 53) % 40);
    const y = yFore(x) + 6;
    fp.push(blob(x, y - 9, 20, bushLit, bushShade, 0.8));
    fp.push(blob(x + 20, y - 5, 14, bushLit, bushShade, 0.8));
    fp.push(blob(x - 18, y - 4, 12, bushLit, bushShade, 0.8));
  }
  addMesh(fore, merge(fp));
  set.layers.push(fore);

  addIslands(set, th, [
    [110, 330, 44, 130],
    [262, 590, 26, 165],
    [640, 205, 32, 150],
  ], th.cap);

  // two far balloons drifting across and a flock of birds now and then
  const balloons: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const layer = makeLayer(set.root, 110 + i * 45);
    set.layers.push(layer);
    const a = new THREE.Color(mixHex(i === 0 ? PINK : 0xffd23f, sky, 0.35));
    const b = new THREE.Color(mixHex(0xfff3d6, sky, 0.3));
    const env = baked(new THREE.SphereGeometry(m(17), 12, 9).scale(1, 1.12, 1), 0xffffff, 0xc9c9d6, false, (out, p) => {
      const stripe = Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (Math.PI * 2)) * 8) % 2;
      out.multiply(stripe ? a : b);
    });
    const neck = baked(new THREE.ConeGeometry(m(13), m(16), 10).rotateX(Math.PI).translate(0, -m(20), 0), mixHex(i === 0 ? PINK : 0xffd23f, sky, 0.45), mixHex(shadeHex(PINK, 0.7), sky, 0.4), false);
    const basket = baked(new THREE.BoxGeometry(m(9), m(7), m(9)).translate(0, -m(33), 0), mixHex(0x9a6a3c, sky, 0.3), mixHex(0x6e4526, sky, 0.3), true);
    balloons.push(addMesh(layer, merge([env, neck, basket])));
  }
  const birdLayer = makeLayer(set.root, 100);
  set.layers.push(birdLayer);
  const birdGeo = new THREE.BufferGeometry();
  const birdPos = new Float32Array(4 * 2 * 9);
  birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPos, 3));
  const birds = new THREE.Mesh(birdGeo, new THREE.MeshBasicMaterial({ color: mixHex(th.nearShade, INK, 0.35), side: THREE.DoubleSide, toneMapped: false }));
  birds.frustumCulled = false;
  birdLayer.group.add(birds);

  set.animate = (t) => {
    for (let i = 0; i < 2; i++) {
      const x = ((t * (6 + i * 3) + i * 380 + 200) % (W + 240)) - 120;
      const y = 170 + i * 120 + Math.sin(t * 0.6 + i * 2) * 14;
      balloons[i]!.position.set(sx(x), sy(y), 0);
    }
    const k = (t % 26) / 26;
    birds.visible = k < 0.55;
    if (k < 0.55) {
      const bx = -90 + (k / 0.55) * (W + 220);
      for (let i = 0; i < 4; i++) {
        const x = bx - i * 26;
        const y = 250 + i * 9 + Math.sin(t * 2 + i) * 6;
        const f = Math.sin(t * 12 + i * 1.7) * 7;
        for (let s = 0; s < 2; s++) {
          const o = (i * 2 + s) * 9;
          const dir = s ? 1 : -1;
          birdPos[o] = sx(x);
          birdPos[o + 1] = sy(y);
          birdPos[o + 3] = sx(x + dir * 11);
          birdPos[o + 4] = sy(y - f);
          birdPos[o + 6] = sx(x + dir * 3);
          birdPos[o + 7] = sy(y + 4);
        }
      }
      birdGeo.getAttribute('position').needsUpdate = true;
    }
  };
}

function buildSnow(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const far2 = makeLayer(set.root, 300);
  const pale = mixHex(th.far, sky, 0.6);
  const p2: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const x = -200 + i * 165 + ((i * 37) % 50);
    const h = 300 + ((i * 71) % 150);
    p2.push(cone(x, H * 0.6, 200, h, 5, tintHex(pale, 0.25), pale, undefined, i + 11));
  }
  p2.push(ridge(() => H * 0.6 - 4, pale, pale, mixHex(pale, sky, 0.5), 200, 300));
  addMesh(far2, merge(p2));

  const far = makeLayer(set.root, 185);
  const parts: THREE.BufferGeometry[] = [];
  const peaks = [-150, 0, 120, 230, 360, 470, 600, 720, 870];
  const white = new THREE.Color(0xffffff);
  const whiteShade = new THREE.Color(0xd4e3f7);
  const shadeC = new THREE.Color(th.farShade);
  const col = new THREE.Color();
  peaks.forEach((px, i) => {
    const h = 240 + ((i * 53) % 120);
    const base = H * 0.62;
    const topY = sy(base - h);
    parts.push(
      cone(px, base, 172, h, 6, tintHex(th.far, 0.08), th.farShade, (out, p) => {
        // a jagged snow line: white above it, keeping the baked light and shade
        const down = (topY - p.y) / m(h);
        const line = 0.3 + 0.06 * Math.sin(p.x * 3.1 + i);
        if (down < line) {
          const lum = (out.r + out.g + out.b) / 3;
          const litK = THREE.MathUtils.clamp((lum - (shadeC.r + shadeC.g + shadeC.b) / 3) * 6, 0, 1);
          out.copy(col.copy(whiteShade).lerp(white, litK));
        }
      }, i + 1),
    );
  });
  parts.push(ridge(() => H * 0.62 - 3, th.far, mixHex(th.far, th.farShade, 0.5), mixHex(th.farShade, sky, 0.3), 150, 300));
  addMesh(far, merge(parts));
  addMesh(makeLayer(set.root, 140), mist(H * 0.55, H * 0.66, H * 0.8, sky, 0.6), mistMat);

  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.74 - Math.abs(Math.sin(x * 0.009 + 1)) * 52 - Math.sin(x * 0.021) * 10;
  const np: THREE.BufferGeometry[] = [ridge(yNear, 0xf4faff, mixHex(th.near, 0xdcecff, 0.35), th.nearShade, 46)];
  const pineLit = mixHex(th.nearShade, th.near, 0.45);
  const pineShade = shadeHex(th.nearShade, 0.82);
  for (let i = -3; i < 12; i++) {
    const x = 20 + i * 86;
    const y = yNear(x) + 14;
    const k = 1 + ((((i * 5) % 4) + 4) % 4) * 0.12;
    np.push(cone(x, y, 19 * k, 50 * k, 7, pineLit, pineShade));
    np.push(cone(x, y - 24 * k, 15 * k, 42 * k, 7, pineLit, pineShade));
    np.push(cone(x, y - 48 * k, 9.5 * k, 26 * k, 7, 0xffffff, 0xd4e3f7));
    np.push(box(x, y + 2, 5 * k, 10, 5, pineShade, shadeHex(pineShade, 0.8)));
  }
  addMesh(near, merge(np));
  set.layers.push(far2, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.72, H * 0.82, H * 0.95, sky, 0.45), mistMat);

  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.905 - Math.abs(Math.sin(x * 0.0058 + 0.4)) * 44 - Math.sin(x * 0.019) * 8;
  const fp: THREE.BufferGeometry[] = [ridge(yFore, 0xffffff, mixHex(0xdcecff, th.near, 0.3), mixHex(th.near, th.nearShade, 0.6), 60)];
  const fLit = mixHex(th.nearShade, th.near, 0.25);
  const fShade = shadeHex(th.nearShade, 0.7);
  for (let i = 0; i < 6; i++) {
    const x = -120 + i * 190 + ((i * 61) % 60);
    const y = yFore(x) + 16;
    const k = 1.5 + (i % 3) * 0.22;
    fp.push(cone(x, y, 19 * k, 50 * k, 7, fLit, fShade));
    fp.push(cone(x, y - 24 * k, 15 * k, 42 * k, 7, fLit, fShade));
    fp.push(cone(x, y - 48 * k, 9.5 * k, 26 * k, 7, 0xffffff, 0xd4e3f7));
  }
  addMesh(fore, merge(fp));
  set.layers.push(fore);

  addIslands(set, th, [
    [120, 300, 40, 130],
    [250, 600, 26, 165],
    [655, 190, 30, 150],
  ], 0xf4fbff);
}

function buildDesert(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const far2 = makeLayer(set.root, 310);
  const pale = mixHex(th.far, sky, 0.5);
  addMesh(far2, ridge((x) => H * 0.615 - Math.max(0, Math.sin(x * 0.011 + 2)) * 46 - Math.max(0, Math.sin(x * 0.0043)) * 60, tintHex(pale, 0.1), pale, mixHex(pale, sky, 0.4), 140));

  const far = makeLayer(set.root, 200);
  const parts: THREE.BufferGeometry[] = [];
  const mesas: [number, number, number][] = [
    [-250, 200, 230],
    [-20, 190, 250],
    [200, 140, 300],
    [420, 230, 220],
    [610, 170, 280],
    [830, 190, 240],
  ];
  const base = H * 0.64;
  const band = new THREE.Color(th.farShade);
  mesas.forEach(([x, w, h], i) => {
    const g = jitter(new THREE.CylinderGeometry(m(w / 2 - 24), m(w / 2), m(h), 9, 6), 0.035, i + 2).rotateY(i).scale(1, 1, 0.5).translate(sx(x + w / 2), sy(base) + m(h) / 2, 0);
    const y0 = sy(base);
    parts.push(
      baked(g, tintHex(th.far, 0.1), mixHex(th.farShade, 0x5a2d4a, 0.25), true, (out, p) => {
        // strata bands, as the 2D mesas
        const t = (p.y - y0) / m(h);
        if ((t > 0.5 && t < 0.56) || (t > 0.27 && t < 0.31) || (t > 0.78 && t < 0.81)) out.lerp(band, 0.7);
      }),
    );
  });
  parts.push(ridge(() => base - 3, th.far, mixHex(th.far, th.farShade, 0.4), th.farShade, 150, 300));
  addMesh(far, merge(parts));
  addMesh(makeLayer(set.root, 150), mist(H * 0.56, H * 0.67, H * 0.8, mixHex(sky, 0xffd0a0, 0.4), 0.5), mistMat);

  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.74 - Math.abs(Math.sin(x * 0.005 + 1)) * 34 - Math.sin(x * 0.021) * 10;
  const np: THREE.BufferGeometry[] = [ridge(yNear, tintHex(th.near, 0.3), th.near, th.nearShade, 70)];
  const cactLit = mixHex(th.nearShade, 0x7a8a4a, 0.45);
  const cactShade = mixHex(shadeHex(th.nearShade, 0.72), 0x4a5a3a, 0.4);
  const cactus = (x: number, y: number, k: number, lit: number, shade: number): void => {
    const cap = (cx: number, cy: number, r: number, len: number, horiz = false): THREE.BufferGeometry => {
      const g = new THREE.CapsuleGeometry(m(r * k), m(len * k), 3, 8);
      if (horiz) g.rotateZ(Math.PI / 2);
      return baked(g.translate(sx(x + cx * k), sy(y + cy * k), 0), lit, shade, false);
    };
    np.push(cap(0, -28, 7, 42));
    np.push(cap(-13, -22, 4.5, 10, true), cap(-21, -30, 5, 14));
    np.push(cap(12, -30, 4.5, 8, true), cap(21, -38, 5, 15));
  };
  for (let i = -1; i < 6; i++) {
    const x = 70 + i * 190;
    cactus(x, yNear(x) + 12, 1 + (((i % 3) + 3) % 3) * 0.14, cactLit, cactShade);
  }
  addMesh(near, merge(np));
  set.layers.push(far2, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.73, H * 0.83, H * 0.96, mixHex(sky, th.near, 0.3), 0.4), mistMat);

  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.905 - Math.abs(Math.sin(x * 0.0046 + 2.6)) * 40 - Math.sin(x * 0.015) * 8;
  const foreC = mixHex(th.nearShade, th.farShade, 0.45);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(th.nearShade, 0.25), foreC, shadeHex(foreC, 0.66), 70)];
  for (let i = 0; i < 6; i++) {
    const x = -100 + i * 170 + ((i * 47) % 50);
    const y = yFore(x) + 8;
    const g = jitter(new THREE.IcosahedronGeometry(m(16 + (i % 3) * 7), 0), 0.2, i + 4).scale(1.3, 0.8, 0.8).translate(sx(x), sy(y), 0);
    fp.push(baked(g, tintHex(foreC, 0.12), shadeHex(foreC, 0.7), true));
  }
  addMesh(fore, merge(fp));
  set.layers.push(fore);

  addIslands(set, th, [
    [105, 310, 42, 130],
    [255, 585, 26, 165],
    [650, 215, 30, 150],
  ], th.cap);
}

function buildNight(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const far2 = makeLayer(set.root, 290);
  addMesh(far2, ridge((x) => H * 0.565 - Math.abs(Math.sin(x * 0.0045 + 0.8)) * 90 - Math.sin(x * 0.013) * 14, mixHex(th.far, sky, 0.6), mixHex(th.far, sky, 0.5), mixHex(th.far, sky, 0.3), 170));
  const far = makeLayer(set.root, 190);
  addMesh(far, ridge((x) => H * 0.6 - Math.abs(Math.sin(x * 0.006)) * 70 - Math.sin(x * 0.021) * 10, tintHex(th.far, 0.12), th.far, th.farShade, 100));
  addMesh(makeLayer(set.root, 150), mist(H * 0.55, H * 0.66, H * 0.8, mixHex(sky, 0x7c86d8, 0.4), 0.34), mistMat);

  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.74 - Math.abs(Math.sin(x * 0.009 + 1)) * 52 - Math.sin(x * 0.021) * 10;
  const np: THREE.BufferGeometry[] = [ridge(yNear, tintHex(th.near, 0.14), th.near, th.nearShade, 80)];
  const LY = 868;
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: LANTERN, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 });
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const lamps: THREE.BufferGeometry[] = [];
  for (let i = -2; i < 6; i++) {
    const x0 = 60 + i * 200;
    np.push(box(x0, yNear(x0) - 31, 6, 78, 6, tintHex(th.nearShade, 0.12), th.nearShade));
    let px = x0;
    let py = LY;
    for (let k = 1; k <= 8; k++) {
      const u = k / 8;
      const x = x0 + 200 * u;
      const y = LY + Math.sin(u * Math.PI) * 34;
      np.push(bar(px, py, x, y, 2.4, INK));
      px = x;
      py = y;
      if (k % 2 === 0 && k < 8) {
        np.push(flatC(new THREE.BoxGeometry(m(16), m(19), m(12)).translate(sx(x), sy(y + 9.5), 0), INK));
        lamps.push(flatC(new THREE.BoxGeometry(m(12), m(14), m(13)).translate(sx(x), sy(y + 9.5), 0), k % 4 === 0 ? LANTERN : PINK));
        const s = new THREE.Sprite(glowMat);
        s.position.set(sx(x), sy(y + 10), 0.05);
        s.scale.setScalar(m(52));
        near.group.add(s);
        set.glows.push(s);
      }
    }
  }
  addMesh(near, merge(np));
  addMesh(near, merge(lamps), lampMat);
  set.layers.push(far2, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.73, H * 0.83, H * 0.96, mixHex(sky, th.near, 0.5), 0.36), mistMat);

  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.9 - Math.abs(Math.sin(x * 0.0062 + 2.2)) * 46 - Math.sin(x * 0.017) * 9;
  const foreC = mixHex(th.nearShade, 0x0c0f2a, 0.35);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(foreC, 0.12), foreC, shadeHex(foreC, 0.6), 80)];
  const windows: THREE.BufferGeometry[] = [];
  const tLit = tintHex(foreC, 0.03);
  const tShade = shadeHex(foreC, 0.7);
  for (let i = 0; i < 7; i++) {
    const x = -110 + i * 160 + ((i * 59) % 50);
    const y = yFore(x) + 8;
    if (i === 2 || i === 5) {
      // a cottage with lit windows
      fp.push(box(x, y - 16, 46, 34, 30, tLit, tShade));
      fp.push(baked(new THREE.ConeGeometry(m(36), m(24), 4).rotateY(Math.PI / 4).scale(1, 1, 0.7).translate(sx(x), sy(y - 45), 0), tintHex(foreC, 0.18), tShade, true));
      for (const dx of [-11, 11]) windows.push(flatC(new THREE.BoxGeometry(m(9), m(11), m(2)).translate(sx(x + dx), sy(y - 18), m(15.5)), LANTERN));
    } else {
      const k = 1.2 + (i % 3) * 0.2;
      fp.push(box(x, y - 8, 7 * k, 30 * k, 7, tShade, shadeHex(tShade, 0.8)));
      fp.push(blob(x, y - 34 * k, 24 * k, tLit, tShade, 1.1));
      fp.push(blob(x - 14 * k, y - 22 * k, 15 * k, tLit, tShade));
      fp.push(blob(x + 15 * k, y - 24 * k, 14 * k, tLit, tShade));
    }
  }
  addMesh(fore, merge(fp));
  addMesh(fore, merge(windows), lampMat);
  set.layers.push(fore);

  addIslands(set, th, [
    [110, 330, 44, 130],
    [262, 590, 26, 165],
    [640, 230, 32, 150],
  ], th.cap);

  set.animate = (t) => {
    for (let i = 0; i < set.glows.length; i++) set.glows[i]!.scale.setScalar(m(46 + Math.sin(t * 3 + i * 1.9) * 12));
  };
}

/** Chapter 5: a smoking volcano with a glowing crater far off, lava rivers down black slopes. */
function buildVolcano(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const LAVA = 0xff6a1e;
  const LAVA_HOT = 0xffc04a;
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: LAVA, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 });

  // far: the great cone with its crater, hazed toward the burning horizon
  const far2 = makeLayer(set.root, 300);
  const cx = W * 0.58;
  const crest = (x: number): number => {
    const d = Math.abs(x - cx);
    const cone = d < 70 ? H * 0.3 + Math.abs(Math.sin(x * 0.09)) * 8 : H * 0.3 + (d - 70) * 0.62;
    return Math.min(H * 0.6 - Math.abs(Math.sin(x * 0.011)) * 30, cone);
  };
  const pale = mixHex(th.far, sky, 0.35);
  const fp2: THREE.BufferGeometry[] = [ridge(crest, tintHex(pale, 0.1), pale, mixHex(pale, sky, 0.3), 160, 12)];
  // lava tongues down the cone (unlit, so they glow)
  for (const [dx, len] of [[-30, 120], [24, 170], [52, 90]] as const) {
    const x0 = cx + dx;
    let px = x0;
    let py = H * 0.3 + 4;
    for (let k = 1; k <= 6; k++) {
      const x = x0 + dx * k * 0.35 + Math.sin(k * 1.7 + dx) * 8;
      const y = H * 0.3 + (len * k) / 6;
      fp2.push(bar(px, py, x, y, 5 - k * 0.5, mixHex(LAVA, LAVA_HOT, 1 - k / 6)));
      px = x;
      py = y;
    }
  }
  addMesh(far2, merge(fp2));
  const crater = new THREE.Sprite(glowMat);
  crater.position.set(sx(cx), sy(H * 0.3), 0.1);
  crater.scale.setScalar(m(190));
  far2.group.add(crater);
  set.glows.push(crater);
  // a smoke column leaning with the wind (soft unlit puffs)
  const smoke: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const r = 34 + i * 12;
    smoke.push(blob(cx + i * 22 + Math.sin(i * 1.3) * 12, H * 0.27 - i * 46, r, mixHex(0x5a4048, sky, 0.12 + i * 0.03), mixHex(0x3a262c, sky, 0.1), 0.8));
  }
  const smokeLayer = makeLayer(set.root, 320);
  addMesh(smokeLayer, merge(smoke));
  set.layers.push(far2, smokeLayer);

  const far = makeLayer(set.root, 190);
  addMesh(far, ridge((x) => H * 0.61 - Math.abs(Math.sin(x * 0.007 + 0.4)) * 64 - Math.sin(x * 0.027) * 12, tintHex(th.far, 0.08), th.far, th.farShade, 110));
  addMesh(makeLayer(set.root, 150), mist(H * 0.55, H * 0.66, H * 0.8, mixHex(sky, 0xff9a5a, 0.3), 0.45), mistMat);

  // near: black jagged slopes with lava rivers and basalt spires
  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.74 - Math.abs(Math.sin(x * 0.011 + 1)) * 56 - Math.abs(Math.sin(x * 0.037)) * 14;
  const np: THREE.BufferGeometry[] = [ridge(yNear, tintHex(th.near, 0.14), th.near, th.nearShade, 80, 16)];
  for (let i = -2; i < 9; i++) {
    const x = 30 + i * 112 + ((i * 41) % 40);
    const y = yNear(x) + 8;
    const h = 60 + ((i * 37) % 4) * 22;
    np.push(cone(x, y, 16, h, 5, tintHex(th.nearShade, 0.12), shadeHex(th.nearShade, 0.7), undefined, i + 31));
  }
  const rivers: THREE.BufferGeometry[] = [];
  for (const x0 of [-60, 250, 560, 820]) {
    let px = x0;
    let py = yNear(x0) + 6;
    for (let k = 1; k <= 7; k++) {
      const x = x0 + Math.sin(k * 0.9 + x0) * 22 + k * 6;
      const y = yNear(x0) + 6 + k * 26;
      rivers.push(bar(px, py, x, y, 7 - k * 0.4, mixHex(LAVA_HOT, LAVA, k / 7)));
      px = x;
      py = y;
    }
  }
  addMesh(near, merge(np));
  addMesh(near, merge(rivers));
  set.layers.push(far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.73, H * 0.83, H * 0.96, mixHex(sky, LAVA, 0.25), 0.4), mistMat);

  // fore: a lava lake with a crust of black rock, glowing at its seams
  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.9 - Math.abs(Math.sin(x * 0.0062 + 2.2)) * 40 - Math.sin(x * 0.019) * 9;
  const foreC = mixHex(th.nearShade, 0x120a0c, 0.4);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(foreC, 0.16), foreC, shadeHex(foreC, 0.6), 70)];
  const lake: THREE.BufferGeometry[] = [ridge((x) => H * 0.955 + Math.sin(x * 0.02) * 4, LAVA_HOT, LAVA, mixHex(LAVA, 0x8a2010, 0.6), 40)];
  for (let i = 0; i < 6; i++) {
    const x = -100 + i * 170 + ((i * 47) % 50);
    const y = yFore(x) + 8;
    const g = jitter(new THREE.IcosahedronGeometry(m(15 + (i % 3) * 7), 0), 0.22, i + 9).scale(1.3, 0.8, 0.8).translate(sx(x), sy(y), 0);
    fp.push(baked(g, tintHex(foreC, 0.14), shadeHex(foreC, 0.6), true));
  }
  addMesh(fore, merge(lake));
  addMesh(fore, merge(fp));
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Sprite(glowMat);
    s.position.set(sx(-40 + i * 260), sy(H * 0.96), 0.2);
    s.scale.setScalar(m(240));
    fore.group.add(s);
    set.glows.push(s);
  }
  set.layers.push(fore);

  addIslands(set, th, [
    [105, 320, 40, 130],
    [262, 600, 24, 165],
    [655, 215, 30, 150],
  ], th.cap);

  set.animate = (t) => {
    // the crater breathes, the lava pools flicker
    set.glows[0]!.scale.setScalar(m(180 + Math.sin(t * 1.3) * 26 + Math.sin(t * 4.1) * 8));
    for (let i = 1; i < set.glows.length; i++) set.glows[i]!.scale.setScalar(m(220 + Math.sin(t * 2.2 + i * 1.7) * 30));
    glowMat.opacity = 0.62 + Math.sin(t * 3.3) * 0.08;
  };
}

/** Chapter 6: a white citadel on a sea of clouds at sunrise, banners on its spires. */
function buildSky(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const GOLD = 0xf2c75a;
  const puffRow = (layer: Layer, y: number, r: number, lit: number, shade: number, step: number, seed: number): void => {
    const parts: THREE.BufferGeometry[] = [];
    for (let x = X0, i = 0; x < X1; x += step, i++) {
      const k = 0.75 + (((i * 7 + seed) % 5) / 5) * 0.6;
      parts.push(blob(x, y - Math.sin(i * 1.7 + seed) * r * 0.25, r * k, lit, shade, 0.62));
    }
    parts.push(ridge(() => y + r * 0.2, lit, mixHex(lit, shade, 0.5), shade, 60, 300));
    addMesh(layer, merge(parts));
  };

  // far: the cloud sea at the horizon and the citadel standing out of it
  const far2 = makeLayer(set.root, 300);
  puffRow(far2, H * 0.6, 60, mixHex(th.far, sky, 0.3), mixHex(th.farShade, sky, 0.4), 70, 3);
  const castle = makeLayer(set.root, 230);
  const cp: THREE.BufferGeometry[] = [];
  const wallC = mixHex(0xf3eee2, sky, 0.3);
  const wallS = mixHex(0xc9c0ae, sky, 0.3);
  const roofC = mixHex(0x5a8fe8, sky, 0.3);
  const base = H * 0.585;
  cp.push(box(W * 0.5, base - 60, 360, 120, 40, wallC, wallS));
  for (const [x, w, h] of [[W * 0.5 - 200, 50, 260], [W * 0.5 - 90, 60, 330], [W * 0.5, 80, 420], [W * 0.5 + 100, 60, 300], [W * 0.5 + 210, 46, 230]] as const) {
    cp.push(baked(new THREE.CylinderGeometry(m(w / 2), m(w / 2 + 4), m(h), 10).translate(sx(x), sy(base) + m(h) / 2, 0), wallC, wallS, true));
    cp.push(cone(x, base - h, w / 2 + 8, w * 1.1, 10, roofC, shadeHex(roofC, 0.7)));
    cp.push(box(x, base - h - w * 1.1 - 10, 3, 24, 3, GOLD, shadeHex(GOLD, 0.7)));
  }
  addMesh(castle, merge(cp));
  addMesh(makeLayer(set.root, 200), mist(H * 0.5, H * 0.6, H * 0.72, sky, 0.55), mistMat);

  const far = makeLayer(set.root, 170);
  puffRow(far, H * 0.66, 50, 0xffffff, mixHex(th.farShade, sky, 0.2), 64, 7);
  // near and fore: billowing banks the islands float over
  const near = makeLayer(set.root, 80);
  puffRow(near, H * 0.78, 46, 0xffffff, th.nearShade, 58, 11);
  set.layers.push(far2, castle, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.76, H * 0.86, H * 0.98, sky, 0.35), mistMat);
  const fore = makeLayer(set.root, 30);
  puffRow(fore, H * 0.93, 54, 0xffffff, mixHex(th.nearShade, 0xb8c6e6, 0.4), 66, 17);
  set.layers.push(fore);

  // pennants on two far spires and a pair of drifting sky-boats (bobbing)
  addIslands(set, th, [
    [100, 300, 40, 130],
    [262, 590, 26, 165],
    [650, 230, 32, 150],
  ], 0xffffff);
  const sail = new THREE.Color(0xfff6e0);
  for (let i = 0; i < 2; i++) {
    const layer = makeLayer(set.root, 120 + i * 50);
    set.layers.push(layer);
    const hull = baked(new THREE.SphereGeometry(m(16), 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1.9, 0.75, 0.7), mixHex(0x9a6a3c, sky, 0.35), mixHex(0x6e4526, sky, 0.35), true);
    const mast = baked(new THREE.BoxGeometry(m(2), m(40), m(2)).translate(0, m(22), 0), mixHex(0x6e4526, sky, 0.4), mixHex(0x6e4526, sky, 0.4), true);
    const cloth = baked(new THREE.PlaneGeometry(m(26), m(28)).translate(m(13), m(26), 0), sail.getHex(), mixHex(0xd8c8a8, sky, 0.3), false);
    const mesh = addMesh(layer, merge([hull, mast, cloth]));
    const x = i === 0 ? 170 : 590;
    const y = i === 0 ? 420 : 260;
    mesh.position.set(sx(x), sy(y), 0);
    set.bobs.push({ obj: mesh, y: sy(y), amp: m(9), speed: 0.5 + i * 0.2, phase: i * 2 });
  }
}

/** Chapter 7: a steamy jungle: misty green hills, giant trees hung with vines, a waterfall far off, ferns in front. */
function buildJungle(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const far2 = makeLayer(set.root, 300);
  const yFar2 = (x: number): number => H * 0.56 - Math.abs(Math.sin(x * 0.006 + 0.4)) * 120 - Math.sin(x * 0.017) * 16;
  const f2: THREE.BufferGeometry[] = [ridge(yFar2, mixHex(th.far, sky, 0.5), mixHex(th.far, sky, 0.6), mixHex(th.far, sky, 0.75), 170)];
  // a waterfall down the far cliff: a pale ribbon and its spray
  const fx = W * 0.62;
  f2.push(flatC(new THREE.PlaneGeometry(m(26), m(220)).translate(sx(fx), sy(yFar2(fx) + 110), 0.02), mixHex(0xe8fff4, sky, 0.3)));
  f2.push(blob(fx, yFar2(fx) + 225, 40, mixHex(0xffffff, sky, 0.3), mixHex(0xd8f0e4, sky, 0.3), 0.5, 0.03));
  addMesh(far2, merge(f2));
  const far = makeLayer(set.root, 190);
  addMesh(far, ridge((x) => H * 0.61 - Math.abs(Math.sin(x * 0.008 + 1.3)) * 80 - Math.sin(x * 0.023) * 12, tintHex(th.far, 0.1), th.far, th.farShade, 110));
  addMesh(makeLayer(set.root, 150), mist(H * 0.52, H * 0.64, H * 0.8, mixHex(sky, 0xc8f0b0, 0.3), 0.6), mistMat);

  // near: giant trees, their crowns in layers, vines looping between them
  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.75 - Math.abs(Math.sin(x * 0.01 + 1)) * 44 - Math.sin(x * 0.025) * 10;
  const np: THREE.BufferGeometry[] = [ridge(yNear, tintHex(th.near, 0.14), th.near, th.nearShade, 80)];
  const bark = shadeHex(th.bodyDark, 0.9);
  const crownLit = mixHex(th.near, 0x7ad06a, 0.35);
  const crownShade = shadeHex(th.nearShade, 0.85);
  const tops: [number, number][] = [];
  for (let i = -2; i < 8; i++) {
    const x = 20 + i * 150 + ((i * 47) % 40);
    const y = yNear(x) + 8;
    const h = 210 + ((i * 31) % 3) * 50;
    np.push(baked(new THREE.CylinderGeometry(m(9), m(14), m(h), 7).translate(sx(x), sy(y) + m(h) / 2, 0), tintHex(bark, 0.15), shadeHex(bark, 0.7), true));
    for (let k = 0; k < 3; k++) {
      const r = 46 - k * 9;
      np.push(blob(x + (k - 1) * 30, y - h + k * 22, r, crownLit, crownShade, 0.7));
    }
    tops.push([x, y - h + 40]);
  }
  for (let i = 0; i + 1 < tops.length; i++) {
    const [x0, y0] = tops[i]!;
    const [x1, y1] = tops[i + 1]!;
    let px = x0;
    let py = y0;
    for (let k = 1; k <= 6; k++) {
      const u = k / 6;
      const x = x0 + (x1 - x0) * u;
      const y = y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * 60;
      np.push(bar(px, py, x, y, 3, shadeHex(th.nearShade, 0.7)));
      px = x;
      py = y;
    }
  }
  addMesh(near, merge(np));
  set.layers.push(far2, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.72, H * 0.82, H * 0.96, mixHex(sky, th.near, 0.4), 0.42), mistMat);

  // fore: ferns and broad leaves
  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.9 - Math.abs(Math.sin(x * 0.0062 + 2.2)) * 40 - Math.sin(x * 0.019) * 8;
  const foreC = mixHex(th.nearShade, 0x14301c, 0.3);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(foreC, 0.12), foreC, shadeHex(foreC, 0.6), 80)];
  const leafLit = mixHex(foreC, 0x5ab84e, 0.5);
  const leafShade = shadeHex(foreC, 0.8);
  for (let i = 0; i < 9; i++) {
    const x = -120 + i * 120 + ((i * 53) % 40);
    const y = yFore(x) + 6;
    for (let k = 0; k < 5; k++) {
      const a = (k - 2) * 0.42;
      const g = new THREE.SphereGeometry(m(30), 7, 4).scale(0.28, 1, 0.12).translate(0, m(28), 0).rotateZ(a).translate(sx(x), sy(y), 0);
      fp.push(baked(g, leafLit, leafShade, true));
    }
  }
  addMesh(fore, merge(fp));
  set.layers.push(fore);

  addIslands(set, th, [
    [105, 320, 42, 130],
    [262, 600, 26, 165],
    [648, 220, 32, 150],
  ], th.cap);

  // butterflies (bright specks) flitting over the canopy
  const flyLayer = makeLayer(set.root, 70);
  set.layers.push(flyLayer);
  const flyMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe066, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 });
  const flies: THREE.Sprite[] = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(flyMat);
    s.scale.setScalar(m(16));
    flyLayer.group.add(s);
    flies.push(s);
  }
  set.animate = (t) => {
    for (let i = 0; i < flies.length; i++) {
      const x = ((t * (12 + i * 3) + i * 170) % (W + 200)) - 100;
      const y = 430 + i * 38 + Math.sin(t * 2.3 + i) * 26;
      flies[i]!.position.set(sx(x), sy(y), 0.1);
      flies[i]!.scale.setScalar(m(12 + Math.abs(Math.sin(t * 9 + i)) * 8));
    }
  };
}

/** Chapter 8: a crystal cavern: stalactites from the dark, glowing prisms on the rock, a still pool below. */
function buildCrystal(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const CYAN = 0x8ff0ff;
  const PINKC = 0xd59cff;
  const gemMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glowCyan = new THREE.SpriteMaterial({ map: glowTexture(), color: CYAN, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
  const glowPink = new THREE.SpriteMaterial({ map: glowTexture(), color: PINKC, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 });
  const prism = (x: number, y: number, r: number, h: number, tilt: number, color: number, seed: number): THREE.BufferGeometry =>
    baked(jitter(new THREE.ConeGeometry(m(r), m(h), 5).translate(0, m(h) / 2, 0), 0.05, seed).rotateZ(tilt).translate(sx(x), sy(y), 0), tintHex(color, 0.25), shadeHex(color, 0.6), true);

  // far: the cavern's far wall with columns, hazed violet
  const far2 = makeLayer(set.root, 300);
  const f2: THREE.BufferGeometry[] = [ridge((x) => H * 0.58 - Math.abs(Math.sin(x * 0.009 + 0.3)) * 60 - Math.abs(Math.sin(x * 0.031)) * 24, mixHex(th.far, sky, 0.4), mixHex(th.far, sky, 0.5), mixHex(th.far, sky, 0.7), 160, 12)];
  for (let i = -2; i < 9; i++) {
    const x = 40 + i * 110 + ((i * 37) % 30);
    f2.push(baked(new THREE.CylinderGeometry(m(14), m(22), m(1400), 6).translate(sx(x), sy(H * 0.58 - 700), 0), mixHex(th.far, sky, 0.45), mixHex(th.farShade, sky, 0.4), true));
  }
  addMesh(far2, merge(f2));
  // stalactites hanging from the dark above (the view grows upward in the later chapters)
  const roof = makeLayer(set.root, 200);
  const rp: THREE.BufferGeometry[] = [];
  for (let i = -3; i < 14; i++) {
    const x = -60 + i * 70 + ((i * 29) % 30);
    const len = 120 + ((i * 53) % 5) * 60;
    rp.push(baked(jitter(new THREE.ConeGeometry(m(22 + (i % 3) * 6), m(len), 6).rotateX(Math.PI), 0.08, i + 5).translate(sx(x), sy(-420 + len / 2 + ((i * 41) % 60)), 0), mixHex(th.far, sky, 0.2), shadeHex(th.farShade, 0.8), true));
  }
  rp.push(box(W / 2, -560, 2200, 300, 60, shadeHex(th.farShade, 0.8), shadeHex(th.farShade, 0.6)));
  addMesh(roof, merge(rp));
  const far = makeLayer(set.root, 180);
  const yFar = (x: number): number => H * 0.63 - Math.abs(Math.sin(x * 0.008 + 1.7)) * 50 - Math.sin(x * 0.027) * 10;
  addMesh(far, ridge(yFar, tintHex(th.far, 0.1), th.far, th.farShade, 100));
  const gemsFar: THREE.BufferGeometry[] = [];
  for (let i = -1; i < 7; i++) {
    const x = 60 + i * 140 + ((i * 43) % 50);
    const y = yFar(x) + 10;
    for (let k = 0; k < 3; k++) gemsFar.push(prism(x + (k - 1) * 18, y, 12 - k * 2, 70 + k * 22 - (k === 1 ? 0 : 20), (k - 1) * 0.35, i % 2 ? CYAN : PINKC, i * 3 + k));
    const s = new THREE.Sprite(i % 2 ? glowCyan : glowPink);
    s.position.set(sx(x), sy(y - 40), 0.1);
    s.scale.setScalar(m(150));
    far.group.add(s);
    set.glows.push(s);
  }
  addMesh(far, merge(gemsFar), gemMat);
  addMesh(makeLayer(set.root, 150), mist(H * 0.56, H * 0.68, H * 0.82, mixHex(sky, 0x8a5ad2, 0.4), 0.4), mistMat);

  // near: rock shelves bristling with crystals
  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.76 - Math.abs(Math.sin(x * 0.011 + 1)) * 46 - Math.abs(Math.sin(x * 0.04)) * 12;
  addMesh(near, ridge(yNear, tintHex(th.near, 0.16), th.near, th.nearShade, 80, 16));
  const gemsNear: THREE.BufferGeometry[] = [];
  for (let i = -2; i < 9; i++) {
    const x = 20 + i * 105 + ((i * 59) % 40);
    const y = yNear(x) + 8;
    for (let k = 0; k < 4; k++) gemsNear.push(prism(x + (k - 1.5) * 14, y, 9 + (k % 2) * 4, 46 + ((k * 17 + i * 7) % 40), (k - 1.5) * 0.3, (i + k) % 3 ? CYAN : PINKC, i * 5 + k + 50));
  }
  addMesh(near, merge(gemsNear), gemMat);
  set.layers.push(far2, roof, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.74, H * 0.84, H * 0.97, mixHex(sky, CYAN, 0.15), 0.35), mistMat);

  // fore: a still pool mirroring the glow, stalagmites at its edge
  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.91 - Math.abs(Math.sin(x * 0.0062 + 2.2)) * 36 - Math.sin(x * 0.019) * 8;
  const foreC = mixHex(th.nearShade, 0x0a0618, 0.4);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(foreC, 0.12), foreC, shadeHex(foreC, 0.6), 70)];
  for (let i = 0; i < 7; i++) {
    const x = -100 + i * 160 + ((i * 47) % 50);
    fp.push(cone(x, yFore(x) + 8, 14 + (i % 3) * 4, 60 + (i % 4) * 22, 6, tintHex(foreC, 0.16), shadeHex(foreC, 0.6), undefined, i + 70));
  }
  addMesh(fore, merge(fp));
  addMesh(fore, ridge((x) => H * 0.965 + Math.sin(x * 0.03) * 3, mixHex(CYAN, foreC, 0.45), mixHex(0x4a3a8c, foreC, 0.4), shadeHex(foreC, 0.7), 30), gemMat);
  set.layers.push(fore);

  addIslands(set, th, [
    [110, 340, 40, 130],
    [262, 610, 24, 165],
    [640, 240, 30, 150],
  ], th.cap);

  set.animate = (t) => {
    for (let i = 0; i < set.glows.length; i++) set.glows[i]!.scale.setScalar(m(130 + Math.sin(t * 1.4 + i * 1.3) * 26));
    glowCyan.opacity = 0.5 + Math.sin(t * 0.9) * 0.08;
    glowPink.opacity = 0.45 + Math.sin(t * 1.1 + 1) * 0.08;
  };
}

/** Chapter 9: a clockwork keep at dusk: towers and a great clock face far off, turning gears in front. */
function buildClock(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const BRASS = 0xd9a64e;
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const gear = (r: number, teeth: number, lit: number, shade: number): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [baked(new THREE.CylinderGeometry(m(r), m(r), m(10), 24).rotateX(Math.PI / 2), lit, shade, true)];
    for (let k = 0; k < teeth; k++) {
      const a = (k / teeth) * Math.PI * 2;
      parts.push(baked(new THREE.BoxGeometry(m(r * 0.28), m(r * 0.24), m(10)).translate(0, m(r * 1.08), 0).rotateZ(a), lit, shade, true));
    }
    parts.push(baked(new THREE.CylinderGeometry(m(r * 0.22), m(r * 0.22), m(14), 12).rotateX(Math.PI / 2), shadeHex(lit, 0.7), shadeHex(shade, 0.7), true));
    return merge(parts);
  };

  // far: the keep's skyline, and its great clock tower with a lit face and turning hands
  const far2 = makeLayer(set.root, 300);
  const pale = mixHex(th.far, sky, 0.45);
  const f2: THREE.BufferGeometry[] = [ridge((x) => H * 0.62 - Math.abs(Math.sin(x * 0.005 + 0.8)) * 40, tintHex(pale, 0.1), pale, mixHex(pale, sky, 0.3), 140)];
  for (const [x, w, h] of [[W * 0.12, 60, 200], [W * 0.3, 44, 150], [W * 0.78, 56, 230], [W * 0.92, 40, 160], [W * 1.1, 60, 190]] as const) {
    f2.push(box(x, H * 0.6 - h / 2, w, h, 30, tintHex(pale, 0.06), shadeHex(pale, 0.85)));
    f2.push(cone(x, H * 0.6 - h, w * 0.62, w * 1.1, 4, mixHex(0x6a4a5c, sky, 0.35), mixHex(0x4a3242, sky, 0.35)));
  }
  const tx = W * 0.55;
  const tw = 110;
  const th2 = 380;
  f2.push(box(tx, H * 0.6 - th2 / 2, tw, th2, 40, tintHex(pale, 0.1), shadeHex(pale, 0.8)));
  f2.push(cone(tx, H * 0.6 - th2, tw * 0.72, 120, 4, mixHex(0x6a4a5c, sky, 0.3), mixHex(0x4a3242, sky, 0.3)));
  addMesh(far2, merge(f2));
  const faceY = H * 0.6 - th2 + 70;
  addMesh(far2, flatC(new THREE.CircleGeometry(m(40), 28).translate(sx(tx), sy(faceY), m(21)), mixHex(0xfff0c0, sky, 0.15)), lampMat);
  addMesh(far2, flatC(new THREE.TorusGeometry(m(41), m(4), 6, 28).translate(sx(tx), sy(faceY), m(21.5)), mixHex(BRASS, sky, 0.2)));
  const handMat = new THREE.MeshBasicMaterial({ color: mixHex(0x2a1e24, sky, 0.1), toneMapped: false });
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(m(4), m(24), m(1)).translate(0, m(11), 0), handMat);
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(m(3), m(34), m(1)).translate(0, m(16), 0), handMat);
  for (const h of [hourHand, minHand]) {
    h.position.set(sx(tx), sy(faceY), m(23));
    far2.group.add(h);
  }
  const towerGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd88e, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 }));
  towerGlow.position.set(sx(tx), sy(faceY), m(26));
  towerGlow.scale.setScalar(m(170));
  far2.group.add(towerGlow);
  set.glows.push(towerGlow);

  const far = makeLayer(set.root, 190);
  addMesh(far, ridge((x) => H * 0.66 - (Math.sin(x * 0.012) > 0.3 ? 50 : 20) - (Math.sin(x * 0.031 + 1) > 0.6 ? 26 : 0), tintHex(th.far, 0.1), th.far, th.farShade, 100, 10));
  addMesh(makeLayer(set.root, 150), mist(H * 0.58, H * 0.68, H * 0.82, mixHex(sky, 0xffc08a, 0.3), 0.45), mistMat);

  // near: rooftops with lit windows and great gears turning in the wall
  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.76 - (Math.sin(x * 0.014 + 0.5) > 0 ? 40 : 10);
  const np: THREE.BufferGeometry[] = [ridge(yNear, tintHex(th.near, 0.14), th.near, th.nearShade, 80, 8)];
  const windows: THREE.BufferGeometry[] = [];
  for (let i = -2; i < 9; i++) {
    const x = 30 + i * 120;
    const y = yNear(x);
    np.push(baked(new THREE.ConeGeometry(m(44), m(40), 4).rotateY(Math.PI / 4).scale(1, 1, 0.6).translate(sx(x), sy(y - 18), 0), tintHex(th.nearShade, 0.2), shadeHex(th.nearShade, 0.7), true));
    if (i % 2 === 0) windows.push(flatC(new THREE.BoxGeometry(m(10), m(14), m(2)).translate(sx(x + 24), sy(y + 30), m(8)), 0xffd88e));
  }
  addMesh(near, merge(np));
  addMesh(near, merge(windows), lampMat);
  const gears: { mesh: THREE.Mesh; speed: number }[] = [];
  for (const [x, y, r, teeth, speed] of [[120, H * 0.72, 70, 12, 0.25], [232, H * 0.7, 40, 9, -0.44], [560, H * 0.71, 86, 14, -0.2], [690, H * 0.69, 46, 10, 0.38]] as const) {
    const g = addMesh(near, gear(r, teeth, mixHex(BRASS, sky, 0.15), mixHex(shadeHex(BRASS, 0.6), sky, 0.15)));
    g.position.set(sx(x), sy(y), -m(10));
    gears.push({ mesh: g, speed });
  }
  set.layers.push(far2, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.74, H * 0.84, H * 0.97, mixHex(sky, th.near, 0.4), 0.38), mistMat);

  // fore: chimneys and pipes puffing steam
  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.91 - Math.abs(Math.sin(x * 0.0062 + 2.2)) * 30;
  const foreC = mixHex(th.nearShade, 0x1a1218, 0.35);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(foreC, 0.12), foreC, shadeHex(foreC, 0.6), 70)];
  const steam: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const x = -80 + i * 210 + ((i * 47) % 50);
    const y = yFore(x) + 4;
    fp.push(box(x, y - 30, 22, 70, 22, tintHex(foreC, 0.14), shadeHex(foreC, 0.65)));
    fp.push(box(x, y - 66, 30, 8, 30, mixHex(BRASS, foreC, 0.5), shadeHex(foreC, 0.6)));
    const puff = addMesh(fore, blob(0, 0, 18, mixHex(0xffffff, sky, 0.3), mixHex(0xd8c8c8, sky, 0.3), 0.8));
    puff.position.set(sx(x), sy(y - 90), 0);
    steam.push(puff);
  }
  addMesh(fore, merge(fp));
  set.layers.push(fore);

  addIslands(set, th, [
    [110, 320, 40, 130],
    [262, 600, 24, 165],
    [652, 220, 30, 150],
  ], th.cap);

  set.animate = (t) => {
    for (const g of gears) g.mesh.rotation.z = CALM ? 0 : t * g.speed;
    minHand.rotation.z = -t * 0.5;
    hourHand.rotation.z = -t * 0.5 / 12 - 1.2;
    towerGlow.scale.setScalar(m(160 + Math.sin(t * 1.2) * 14));
    for (let i = 0; i < steam.length; i++) {
      const k = ((t * 0.35 + i * 0.27) % 1);
      const p = steam[i]!;
      p.position.y = sy(yFore(-80 + i * 210 + ((i * 47) % 50)) - 90 - k * 120);
      p.scale.setScalar(0.6 + k * 1.4);
    }
  };
}

/** logical x of the canyon's low sun: the far stone arch stands around it */
const CANYON_SUN_X = W * 0.33;

/**
 * Sunset Canyon (the modes' arena): a low sun in a stone arch, banded buttes and spires in the
 * haze, a terraced canyon floor with rim walls rising at both sides, boulders and dead trees
 * throwing long shadows away from the sun, a tumbleweed rolling through and vultures circling.
 */
function buildCanyon(set: WorldSet, th: Theme): void {
  const sky = th.skyBottom;
  const band = new THREE.Color(th.farShade);
  const cream = new THREE.Color(0xf6c58e);
  /** flat-topped steps: a canyon's skyline is mesas, not hills */
  const step = (v: number, size: number): number => Math.floor(v / size) * size;

  // ---- far: the plateau the canyon was cut out of, pale in the evening haze (the sun sets behind it)
  const far2 = makeLayer(set.root, 310);
  const pale = mixHex(th.far, sky, 0.55);
  addMesh(far2, ridge((x) => H * 0.615 - (Math.sin(x * 0.0034 + 0.6) > 0.25 ? 64 : 0) - (Math.sin(x * 0.0071 + 2) > 0.55 ? 30 : 0), tintHex(pale, 0.14), pale, mixHex(pale, sky, 0.45), 150, 10));

  // ---- buttes, spires and the arch
  const far = makeLayer(set.root, 200);
  const base = H * 0.65;
  const parts: THREE.BufferGeometry[] = [];
  // sun-kissed where the rock faces the light, deep plum where it does not
  const lit = mixHex(th.far, 0xffb884, 0.42);
  const shade = mixHex(th.farShade, 0x3a1d4a, 0.45);
  /** strata bands and a sunlit cream cap on a column standing on `base` */
  const banded = (h: number, seed: number) => (out: THREE.Color, p: THREE.Vector3): void => {
    const t = (p.y - sy(base)) / m(h) + 0.012 * Math.sin(p.x * 5 + seed);
    if ((t > 0.18 && t < 0.24) || (t > 0.44 && t < 0.52) || (t > 0.7 && t < 0.74)) out.lerp(band, 0.62);
    else if (t > 0.88) out.lerp(cream, 0.3);
  };
  const column = (x: number, w: number, h: number, seed: number, taper = 12): THREE.BufferGeometry => {
    const g = jitter(new THREE.CylinderGeometry(m(Math.max(6, w / 2 - taper)), m(w / 2), m(h), 8, 6), 0.035, seed).rotateY(seed).scale(1, 1, 0.5).translate(sx(x), sy(base) + m(h) / 2, 0);
    return baked(g, lit, shade, true, banded(h, seed));
  };
  // wide mesas and thin spires, [centre x, width, height]
  const rocks: [number, number, number][] = [
    [-170, 210, 250],
    [-20, 54, 330],
    [520, 60, 420],
    [585, 190, 290],
    [760, 70, 360],
    [900, 230, 240],
  ];
  rocks.forEach(([x, w, h], i) => parts.push(column(x, w, h, i + 2, w < 100 ? 8 : 22)));
  // the arch: two piers and a span of rock over them, with the sun in its opening
  const ax = CANYON_SUN_X;
  const archH = 300;
  const archR = 168;
  parts.push(column(ax - archR, 100, archH + 10, 21, 6), column(ax + archR, 112, archH + 10, 22, 6));
  parts.push(
    baked(jitter(new THREE.TorusGeometry(m(archR), m(52), 7, 14, Math.PI), 0.03, 23).scale(1, 0.82, 0.55).translate(sx(ax), sy(base - archH), 0), lit, shade, true, (out, p) => {
      // the inside of the span is in its own shadow, its crown catches the last light
      const d = Math.hypot(p.x - sx(ax), (p.y - sy(base - archH)) / 0.82);
      if (d < m(archR - 14)) out.lerp(band, 0.6);
      else if (d > m(archR + 34)) out.lerp(cream, 0.28);
    }),
  );
  parts.push(ridge(() => base - 3, th.far, mixHex(th.far, th.farShade, 0.45), th.farShade, 150, 300));
  addMesh(far, merge(parts));
  addMesh(makeLayer(set.root, 150), mist(H * 0.57, H * 0.675, H * 0.8, mixHex(sky, 0xffd9a0, 0.5), 0.36), mistMat);

  // ---- near: the terraced canyon floor, its rim walls rising toward both edges of the view
  const near = makeLayer(set.root, 80);
  const yNear = (x: number): number => H * 0.752 - step(Math.max(0, 60 - x) * 1.25, 46) - step(Math.max(0, x - 690) * 1.05, 52) - step(Math.abs(Math.sin(x * 0.0052 + 1.1)) * 46, 23);
  const np: THREE.BufferGeometry[] = [ridge(yNear, tintHex(th.near, 0.34), th.near, th.nearShade, 64, 10)];
  const dark = mixHex(th.nearShade, INK, 0.35);
  /** the floor in shadow: a shade of the floor itself, not a line drawn on it */
  const shadowC = mixHex(th.near, th.nearShade, 0.78);
  /** a long evening shadow on the floor, thrown away from the sun */
  const shadow = (out: THREE.BufferGeometry[], x: number, y: number, len: number, t: number, color: number): void => {
    const dir = x >= CANYON_SUN_X ? 1 : -1;
    out.push(bar(x + dir * 6, y + 4, x + dir * len, y + 4 + len * 0.12, t, color));
  };
  /** a dead tree: a leaning trunk and a few bare branches */
  const tree = (out: THREE.BufferGeometry[], x: number, y: number, k: number, color: number): void => {
    out.push(bar(x, y, x + 6 * k, y - 46 * k, 6 * k, color));
    out.push(bar(x + 4 * k, y - 30 * k, x + 26 * k, y - 52 * k, 3.5 * k, color));
    out.push(bar(x + 5 * k, y - 40 * k, x - 16 * k, y - 62 * k, 3.5 * k, color));
    out.push(bar(x + 6 * k, y - 46 * k, x + 12 * k, y - 72 * k, 3 * k, color));
    out.push(bar(x + 26 * k, y - 52 * k, x + 34 * k, y - 66 * k, 2.4 * k, color));
  };
  for (let i = -1; i < 7; i++) {
    const x = 60 + i * 150 + ((((i * 47) % 60) + 60) % 60);
    const y = yNear(x) + 10;
    const r = 13 + ((((i * 5) % 3) + 3) % 3) * 6;
    np.push(baked(jitter(new THREE.IcosahedronGeometry(m(r), 0), 0.2, i + 9).scale(1.35, 0.85, 0.8).translate(sx(x), sy(y - r * 0.4), 0), tintHex(th.near, 0.2), shadeHex(th.nearShade, 0.8), true));
    shadow(np, x, y + 2, 120 + r * 3, 10, shadowC);
    if (((i % 3) + 3) % 3 === 1) {
      tree(np, x + 62, y + 2, 1, dark);
      shadow(np, x + 62, y + 4, 150, 6, shadowC);
    }
  }
  addMesh(near, merge(np));
  set.layers.push(far2, far, near);
  addMesh(makeLayer(set.root, 52), mist(H * 0.75, H * 0.85, H * 0.97, mixHex(sky, th.near, 0.4), 0.28), mistMat);

  // ---- fore: the near rim in deep shade, with scrub
  const fore = makeLayer(set.root, 30);
  const yFore = (x: number): number => H * 0.915 - step(Math.abs(Math.sin(x * 0.0046 + 2.4)) * 52, 26) - Math.sin(x * 0.015) * 5;
  const foreC = mixHex(th.nearShade, th.farShade, 0.4);
  const fp: THREE.BufferGeometry[] = [ridge(yFore, tintHex(foreC, 0.3), foreC, shadeHex(foreC, 0.62), 60, 10)];
  const scrub = shadeHex(foreC, 0.55);
  for (let i = 0; i < 7; i++) {
    const x = -110 + i * 160 + ((i * 53) % 50);
    const y = yFore(x) + 8;
    if (i % 2 === 0) {
      const g = jitter(new THREE.IcosahedronGeometry(m(18 + (i % 3) * 6), 0), 0.2, i + 4).scale(1.3, 0.8, 0.8).translate(sx(x), sy(y - 6), 0);
      fp.push(baked(g, tintHex(foreC, 0.16), shadeHex(foreC, 0.66), true));
    } else {
      // a dry bush: a fan of twigs
      for (let b = -2; b <= 2; b++) fp.push(bar(x, y, x + b * 11, y - 30 + Math.abs(b) * 5, 3, scrub));
    }
    if (i === 3) tree(fp, x + 70, y + 2, 1.5, scrub);
  }
  addMesh(fore, merge(fp));
  set.layers.push(fore);

  addIslands(set, th, [
    [96, 300, 42, 130],
    [268, 600, 26, 165],
    [652, 208, 32, 150],
  ], th.cap);

  // ---- a tumbleweed rolling down the canyon, and vultures turning over it
  const rollLayer = makeLayer(set.root, 34);
  set.layers.push(rollLayer);
  const weedC = mixHex(0xcaa25a, foreC, 0.35);
  const weed = addMesh(rollLayer, baked(jitter(new THREE.IcosahedronGeometry(m(13), 1), 0.22, 31), tintHex(weedC, 0.2), shadeHex(weedC, 0.6), true));
  const birdLayer = makeLayer(set.root, 120);
  set.layers.push(birdLayer);
  const N_BIRDS = 3;
  const birdGeo = new THREE.BufferGeometry();
  const birdPos = new Float32Array(N_BIRDS * 2 * 9);
  birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPos, 3));
  const birds = new THREE.Mesh(birdGeo, new THREE.MeshBasicMaterial({ color: mixHex(th.farShade, INK, 0.55), side: THREE.DoubleSide, toneMapped: false }));
  birds.frustumCulled = false;
  birdLayer.group.add(birds);

  set.animate = (now) => {
    // reduced motion: no tumbleweed, and the vultures hang where they are
    const t = CALM ? 0 : now;
    // it rolls across in 16 s, hopping, then waits out of sight
    const k = (t % 23) / 16;
    weed.visible = k < 1 && !CALM;
    if (weed.visible) {
      const x = -140 + k * (W + 300);
      const hop = Math.abs(Math.sin(t * 2.7)) * 30;
      weed.position.set(sx(x), sy(yFore(x) - 10 - hop), 0);
      weed.rotation.z = -t * 3.4;
    }
    for (let i = 0; i < N_BIRDS; i++) {
      const a = t * 0.32 + i * 2.2;
      const x = CANYON_SUN_X + 150 + Math.cos(a) * (84 + i * 22);
      const y = 300 + i * 22 + Math.sin(a) * 26;
      const f = 5 + Math.sin(t * 1.4 + i * 1.9) * 3;
      // wings held out on the glide: they lean into the turn
      const lean = Math.sin(a) * 5;
      for (let s = 0; s < 2; s++) {
        const o = (i * 2 + s) * 9;
        const dir = s ? 1 : -1;
        birdPos[o] = sx(x);
        birdPos[o + 1] = sy(y);
        birdPos[o + 3] = sx(x + dir * 15);
        birdPos[o + 4] = sy(y - f + dir * lean);
        birdPos[o + 6] = sx(x + dir * 4);
        birdPos[o + 7] = sy(y + 4);
      }
    }
    birdGeo.getAttribute('position').needsUpdate = true;
  };
}

const BUILDERS = [buildMeadow, buildSnow, buildDesert, buildNight, buildVolcano, buildSky, buildJungle, buildCrystal, buildClock, buildCanyon] as const;

// ---------------------------------------------------------------- lighting per world

interface LightPreset {
  sun: number;
  sunI: number;
  sky: number;
  ground: number;
  hemiI: number;
}
const LIGHTS: readonly LightPreset[] = [
  { sun: 0xffecc6, sunI: 2.95, sky: 0xcfe6ff, ground: 0xb3ab84, hemiI: 1.25 },
  { sun: 0xfff3e2, sunI: 2.65, sky: 0xd9e9ff, ground: 0xb4c4de, hemiI: 1.35 },
  { sun: 0xffc892, sunI: 2.8, sky: 0xffbfa0, ground: 0xa8686a, hemiI: 1.15 },
  { sun: 0xe4e9ff, sunI: 2.2, sky: 0xcdd2f0, ground: 0x8a88aa, hemiI: 1.5 },
  // the caldera: a hot key light, a dim ashen sky fill and a lava-red bounce from below
  { sun: 0xffb887, sunI: 2.5, sky: 0xd09a90, ground: 0xc0502e, hemiI: 1.45 },
  // the citadel: bright warm sunrise, white cloud bounce from below
  { sun: 0xfff0d8, sunI: 2.6, sky: 0xe0ecff, ground: 0xf2ece0, hemiI: 1.45 },
  // the jungle: a warm hazy sun, a green canopy fill, a mossy bounce
  { sun: 0xfff0c0, sunI: 2.5, sky: 0xd6f0c8, ground: 0x6a9a5a, hemiI: 1.4 },
  // the crystal caverns: no sun, a cold violet key off the crystals, a cyan bounce from the pool
  { sun: 0xc8c0ff, sunI: 1.9, sky: 0xb8a8f0, ground: 0x5ac8d8, hemiI: 1.6 },
  // the clockwork keep: a low amber dusk sun, a rosy fill, brass bouncing up
  { sun: 0xffd09a, sunI: 2.6, sky: 0xf0c8c0, ground: 0xb08a5a, hemiI: 1.3 },
  // the canyon: a low orange sun, a rosy sky fill and red rock bouncing up from the floor
  { sun: 0xffd2a4, sunI: 2.7, sky: 0xffd6c4, ground: 0xb4685c, hemiI: 1.3 },
];

// ---------------------------------------------------------------- the backdrop

export interface Backdrop {
  /** `wind` is the stage's wind in px/s² (drifts clouds, snow and sand) */
  update(themeIndex: number, real: number, wind: number): void;
}

const N_AMBIENT = 56;
const N_SAND = 30;
const N_CLOUDS = 6;

export function createBackdrop(scene: THREE.Scene): Backdrop {
  const root = new THREE.Group();
  root.name = 'okcu-backdrop';
  scene.add(root);

  // ---- blended state (what a theme change eases)
  const cur = {
    skyTop: new THREE.Color(),
    skyBottom: new THREE.Color(),
    sun: new THREE.Color(),
    cloud: new THREE.Color(),
    cloudAlpha: 0,
    sunX: 0,
    sunY: 0,
    sunR: 0,
    moon: 0,
    stars: 0,
    lSun: new THREE.Color(),
    lSunI: 0,
    lSky: new THREE.Color(),
    lGround: new THREE.Color(),
    lHemiI: 0,
  };
  const from = { ...cur, skyTop: new THREE.Color(), skyBottom: new THREE.Color(), sun: new THREE.Color(), cloud: new THREE.Color(), lSun: new THREE.Color(), lSky: new THREE.Color(), lGround: new THREE.Color() };
  const tmp = new THREE.Color();
  let themeNow = -1;
  let blend = 1;
  let clock = 0;

  const sunPos = (th: Theme): [number, number, number] =>
    th.id === 'desert' ? [W * 0.5, H * 0.5, 110] : th.id === 'volcano' ? [W * 0.22, H * 0.2, 74] : th.id === 'sky' ? [W * 0.3, H * 0.46, 92] : th.id === 'canyon' ? [CANYON_SUN_X, H * 0.5, 128] : th.id === 'crystal' ? [W * 0.5, -600, 10] : th.id === 'clock' ? [W * 0.2, H * 0.48, 84] : th.id === 'jungle' ? [W * 0.7, H * 0.22, 64] : [W * 0.74, H * 0.17, 56];

  function blendTo(i: number, k: number): void {
    const th = THEMES[i]!;
    const lp = LIGHTS[i]!;
    const [x, y, r] = sunPos(th);
    cur.skyTop.copy(from.skyTop).lerp(tmp.setHex(th.skyTop), k);
    cur.skyBottom.copy(from.skyBottom).lerp(tmp.setHex(th.skyBottom), k);
    cur.sun.copy(from.sun).lerp(tmp.setHex(th.sun), k);
    cur.cloud.copy(from.cloud).lerp(tmp.setHex(th.cloud), k);
    cur.cloudAlpha = from.cloudAlpha + (th.cloudAlpha - from.cloudAlpha) * k;
    cur.sunX = from.sunX + (x - from.sunX) * k;
    cur.sunY = from.sunY + (y - from.sunY) * k;
    cur.sunR = from.sunR + (r - from.sunR) * k;
    cur.moon = from.moon + ((th.moon ? 1 : 0) - from.moon) * k;
    cur.stars = from.stars + ((th.stars ? 1 : 0) - from.stars) * k;
    cur.lSun.copy(from.lSun).lerp(tmp.setHex(lp.sun), k);
    cur.lSunI = from.lSunI + (lp.sunI - from.lSunI) * k;
    cur.lSky.copy(from.lSky).lerp(tmp.setHex(lp.sky), k);
    cur.lGround.copy(from.lGround).lerp(tmp.setHex(lp.ground), k);
    cur.lHemiI = from.lHemiI + (lp.hemiI - from.lHemiI) * k;
  }
  function snapshot(): void {
    from.skyTop.copy(cur.skyTop);
    from.skyBottom.copy(cur.skyBottom);
    from.sun.copy(cur.sun);
    from.cloud.copy(cur.cloud);
    from.cloudAlpha = cur.cloudAlpha;
    from.sunX = cur.sunX;
    from.sunY = cur.sunY;
    from.sunR = cur.sunR;
    from.moon = cur.moon;
    from.stars = cur.stars;
    from.lSun.copy(cur.lSun);
    from.lSunI = cur.lSunI;
    from.lSky.copy(cur.lSky);
    from.lGround.copy(cur.lGround);
    from.lHemiI = cur.lHemiI;
  }

  // ---- sky: four rows of vertices, recoloured while themes blend
  const skyLayer = makeLayer(root, 430);
  const skyGeo = new THREE.BufferGeometry();
  const skyYs = [-320, 0, H * 0.55, H, BOTTOM];
  const skyPos: number[] = [];
  const skyIdx: number[] = [];
  skyYs.forEach((y, r) => {
    skyPos.push(sx(X0 - 60), sy(y), 0, sx(X1 + 60), sy(y), 0);
    if (r > 0) skyIdx.push((r - 1) * 2, r * 2, (r - 1) * 2 + 1, (r - 1) * 2 + 1, r * 2, r * 2 + 1);
  });
  skyGeo.setAttribute('position', new THREE.Float32BufferAttribute(skyPos, 3));
  const skyCol = new THREE.BufferAttribute(new Float32Array(skyYs.length * 6), 3);
  skyGeo.setAttribute('color', skyCol);
  skyGeo.setIndex(skyIdx);
  const skyMesh = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, depthWrite: false }));
  skyMesh.renderOrder = -10;
  skyMesh.frustumCulled = false;
  skyLayer.group.add(skyMesh);
  /** the sky's colour at a logical y (clouds are opaque and tinted toward it instead of blended) */
  const skyAt = (y: number, out: THREE.Color): THREE.Color => out.copy(cur.skyTop).lerp(cur.skyBottom, THREE.MathUtils.clamp(y / H, 0, 1));

  // ---- stars
  const starLayer = makeLayer(root, 410);
  const starMats: THREE.PointsMaterial[] = [];
  for (let g = 0; g < 3; g++) {
    const pts: number[] = [];
    for (let i = g; i < 150; i += 3) {
      const x = X0 + ((i * 157 + (i % 7) * 31) % (X1 - X0));
      const y = ((i * 97) % (H * 0.62)) - 40;
      pts.push(sx(x), sy(y), 0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.PointsMaterial({ map: dotTexture(), color: 0xffffff, size: (m(3.2 + g * 1.5) * starLayer.s * REST_DIST) / 8, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
    starMats.push(mat);
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    starLayer.group.add(p);
  }

  // ---- sun and moon
  const sunLayer = makeLayer(root, 400);
  const sunGroup = new THREE.Group();
  sunLayer.group.add(sunGroup);
  const disc = new THREE.CircleGeometry(1, 48);
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false });
  const sunDisc = new THREE.Mesh(disc, sunMat);
  sunDisc.renderOrder = -8;
  const haloMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6, toneMapped: false });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), haloMat);
  halo.renderOrder = -9;
  const moonCanvas = document.createElement('canvas');
  moonCanvas.width = moonCanvas.height = 128;
  const mg = moonCanvas.getContext('2d')!;
  mg.fillStyle = '#fff';
  mg.beginPath();
  mg.arc(64, 64, 60, 0, Math.PI * 2);
  mg.fill();
  mg.globalCompositeOperation = 'destination-out';
  mg.beginPath();
  mg.arc(64 + 60 * 0.45, 64 - 60 * 0.25, 60 * 0.82, 0, Math.PI * 2);
  mg.fill();
  const moonTex = new THREE.CanvasTexture(moonCanvas);
  moonTex.colorSpace = THREE.SRGBColorSpace;
  const moonMat = new THREE.MeshBasicMaterial({ map: moonTex, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(2 * (64 / 60), 2 * (64 / 60)), moonMat);
  moon.renderOrder = -8;
  sunGroup.add(halo, sunDisc, moon);

  // ---- clouds: three puffy shapes, opaque, tinted toward the sky behind them
  const cloudGeos: THREE.BufferGeometry[] = [];
  const puffs: [number, number, number][][] = [
    [[-58, 6, 30], [-22, -10, 40], [20, -4, 36], [56, 8, 26], [0, 12, 34]],
    [[-70, 8, 26], [-36, -6, 36], [4, -14, 44], [44, -2, 34], [76, 10, 24], [10, 12, 36], [-28, 14, 30]],
    [[-34, 4, 28], [0, -8, 36], [36, 6, 26]],
  ];
  for (const set of puffs) {
    cloudGeos.push(merge(set.map(([x, y, r]) => baked(new THREE.SphereGeometry(m(r), 12, 8).scale(1, 0.72, 0.8).translate(m(x), -m(y), 0), 0xffffff, 0xb9c6de, false, (out, p) => {
      // a flat-ish, slightly darker belly
      if (p.y < -m(y) - m(r) * 0.25) out.multiplyScalar(0.93);
    }))));
  }
  interface Cloud {
    layer: Layer;
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    v: number;
  }
  const clouds: Cloud[] = [];
  for (let i = 0; i < N_CLOUDS; i++) {
    const layer = makeLayer(root, 96 + ((i * 3) % N_CLOUDS) * 16);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const mesh = new THREE.Mesh(cloudGeos[i % 3], mat);
    mesh.scale.setScalar(0.75 + ((i * 5) % 4) * 0.2);
    layer.group.add(mesh);
    clouds.push({ layer, mesh, mat, x: ((i * 263) % (W + 320)) - 160, y: 110 + i * 118 + ((i * 37) % 50), v: 8 + ((i * 7) % 5) * 4 });
  }

  // ---- ambient weather
  const ax = new Float32Array(N_AMBIENT);
  const ay = new Float32Array(N_AMBIENT);
  const av = new Float32Array(N_AMBIENT);
  const ap = new Float32Array(N_AMBIENT);
  const az = new Float32Array(N_AMBIENT);
  for (let i = 0; i < N_AMBIENT; i++) {
    ax[i] = Math.random() * W;
    ay[i] = Math.random() * H;
    av[i] = 0.5 + Math.random();
    ap[i] = Math.random() * 6.28;
    az[i] = 1.6 + Math.random() * 7;
  }
  const ambGeo = new THREE.BufferGeometry();
  const ambPos = new THREE.BufferAttribute(new Float32Array(N_AMBIENT * 3), 3);
  const ambCol = new THREE.BufferAttribute(new Float32Array(N_AMBIENT * 3), 3);
  ambGeo.setAttribute('position', ambPos);
  ambGeo.setAttribute('color', ambCol);
  const ptSize = (px: number): number => (m(px) * REST_DIST) / 8;
  const ambMat = new THREE.PointsMaterial({ map: dotTexture(), size: ptSize(6), sizeAttenuation: true, transparent: true, depthWrite: false, vertexColors: true, toneMapped: false });
  const ambient = new THREE.Points(ambGeo, ambMat);
  ambient.frustumCulled = false;
  ambient.renderOrder = 2;
  root.add(ambient);
  const sandMat = new THREE.MeshBasicMaterial({ color: 0xffe2a6, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false });
  const sand = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sandMat, N_SAND);
  sand.frustumCulled = false;
  sand.visible = false;
  root.add(sand);
  const mat4 = new THREE.Matrix4();
  let ambientKind: Theme['ambient'] | null = null;

  /** how many points each weather draws (embers: rising sparks; wisps: streaks, like the sand) */
  const ambientCount = (k: Theme['ambient']): number => (k === 'fireflies' ? 18 : k === 'meadow' ? 16 : k === 'embers' ? 34 : k === 'dust' ? 40 : N_AMBIENT);
  function setAmbient(th: Theme): void {
    ambientKind = th.ambient;
    const streaks = th.ambient === 'sand' || th.ambient === 'wisps';
    sand.visible = streaks;
    ambient.visible = !streaks;
    sandMat.color.setHex(th.ambient === 'wisps' ? 0xffffff : th.capLight);
    sandMat.opacity = th.ambient === 'wisps' ? 0.55 : 0.45;
    const glowing = th.ambient === 'fireflies' || th.ambient === 'embers';
    const dust = th.ambient === 'dust';
    ambMat.blending = glowing ? THREE.AdditiveBlending : THREE.NormalBlending;
    // dust: soft, big, faint motes that catch the low sun
    ambMat.map = glowing || dust ? glowTexture() : dotTexture();
    ambMat.size = ptSize(th.ambient === 'fireflies' ? 26 : th.ambient === 'embers' ? 16 : dust ? 20 : th.ambient === 'snow' ? 7 : 4.5);
    ambMat.opacity = th.ambient === 'snow' ? 0.8 : glowing ? 1 : dust ? 0.5 : 0.55;
    ambMat.needsUpdate = true;
    ambient.geometry.setDrawRange(0, ambientCount(th.ambient));
    const c = th.ambient === 'fireflies' ? tmp.setHex(0xe8ff7a) : th.ambient === 'embers' ? tmp.setHex(0xff8a3a) : dust ? tmp.setHex(0xffd9a2) : tmp.setHex(0xffffff);
    for (let i = 0; i < N_AMBIENT; i++) ambCol.setXYZ(i, c.r, c.g, c.b);
    ambCol.needsUpdate = true;
  }

  function updateAmbient(th: Theme, dt: number, wind: number): void {
    const t = clock;
    for (let i = 0; i < N_AMBIENT; i++) {
      switch (th.ambient) {
        case 'snow':
          ay[i] = ay[i]! + (40 + av[i]! * 50) * dt;
          ax[i] = ax[i]! + Math.sin(t * 1.3 + ap[i]!) * 22 * dt - 12 * dt + wind * (0.45 + av[i]! * 0.3) * dt;
          break;
        case 'sand':
          ax[i] = ax[i]! + (160 + av[i]! * 180 + wind * 0.8) * dt;
          ay[i] = ay[i]! + Math.sin(t * 2 + ap[i]!) * 10 * dt;
          break;
        case 'fireflies':
          ax[i] = ax[i]! + Math.sin(t * 0.7 + ap[i]!) * 18 * dt;
          ay[i] = ay[i]! + Math.cos(t * 0.9 + ap[i]! * 1.3) * 14 * dt;
          break;
        case 'embers':
          // sparks rising off the lava, flickering and wandering
          ay[i] = ay[i]! - (50 + av[i]! * 70) * dt;
          ax[i] = ax[i]! + Math.sin(t * 2.1 + ap[i]!) * 26 * dt + wind * 0.25 * dt;
          break;
        case 'wisps':
          ax[i] = ax[i]! + (60 + av[i]! * 70 + wind * 0.9) * dt;
          ay[i] = ay[i]! + Math.sin(t * 0.8 + ap[i]!) * 8 * dt;
          break;
        case 'dust':
          // motes drifting down the canyon on the evening air, lifting and settling as they go
          // (reduced motion: they hang in the light)
          if (CALM) break;
          ax[i] = ax[i]! + (14 + av[i]! * 22 + wind * 0.5) * dt;
          ay[i] = ay[i]! + Math.sin(t * 0.6 + ap[i]!) * 9 * dt - 2 * dt;
          break;
        default:
          ay[i] = ay[i]! - (8 + av[i]! * 10) * dt;
          ax[i] = ax[i]! + Math.sin(t + ap[i]!) * 10 * dt;
      }
      if (ay[i]! > H + 10) ay[i] = -10;
      if (ay[i]! < -10) ay[i] = H + 10;
      if (ax[i]! > W + 20) ax[i] = -20;
      if (ax[i]! < -20) ax[i] = W + 20;
    }
    if (th.ambient === 'sand' || th.ambient === 'wisps') {
      const wisp = th.ambient === 'wisps';
      for (let i = 0; i < N_SAND; i++) {
        const s = (REST_DIST + az[i]!) / REST_DIST;
        const len = m(wisp ? 60 + av[i]! * 50 : 18 + av[i]! * 14) * s;
        mat4.makeScale(len, m(wisp ? 3 : 2.2) * s, 1);
        mat4.setPosition(sx(ax[i]!) * s * 1.15 - len / 2, EYE_LIFT + (sy(ay[i]! * 0.7 + 260) - EYE_LIFT) * s, -az[i]!);
        sand.setMatrixAt(i, mat4);
      }
      sand.instanceMatrix.needsUpdate = true;
      return;
    }
    const fire = th.ambient === 'fireflies';
    const ember = th.ambient === 'embers';
    const n = ambientCount(th.ambient);
    for (let i = 0; i < n; i++) {
      const s = (REST_DIST + az[i]!) / REST_DIST;
      const y = fire ? ay[i]! * 0.55 + 380 : th.ambient === 'meadow' ? ay[i]! * 0.6 + 300 : th.ambient === 'dust' ? ay[i]! * 0.7 + 300 : ay[i]!;
      ambPos.setXYZ(i, sx(ax[i]!) * s * 1.15, EYE_LIFT + (sy(y) - EYE_LIFT) * s, -az[i]!);
      if (fire) {
        const a = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.4 + ap[i]! * 3));
        ambCol.setXYZ(i, 0.82 * a, 1 * a, 0.2 * a);
      } else if (ember) {
        // hot near the lava, cooling as they rise
        const heat = THREE.MathUtils.clamp(ay[i]! / H, 0, 1);
        const a = (0.4 + 0.6 * heat) * (0.6 + 0.4 * Math.sin(t * 7 + ap[i]! * 5));
        ambCol.setXYZ(i, 1 * a, (0.35 + 0.35 * heat) * a, 0.1 * a);
      }
    }
    ambPos.needsUpdate = true;
    if (fire || ember) ambCol.needsUpdate = true;
  }

  // ---- the worlds (built the first time each is needed)
  const sets: (WorldSet | null)[] = THEMES.map(() => null);
  function worldSet(i: number): WorldSet {
    let s = sets[i];
    if (!s) {
      s = { root: new THREE.Group(), layers: [], bobs: [], glows: [], presence: 0, animate: null };
      s.root.visible = false;
      root.add(s.root);
      BUILDERS[i]!(s, THEMES[i]!);
      // mist and other unlisted layers ride along with the listed ones
      for (const child of s.root.children) {
        if (!s.layers.some((l) => l.group === child)) {
          const sc = child.scale.x;
          s.layers.push({ group: child as THREE.Group, s: sc, baseY: child.position.y, order: Math.min(1, -child.position.z / 300) });
        }
      }
      sets[i] = s;
    }
    return s;
  }

  const sunLight = scene.getObjectByName(SUN_NAME) as THREE.DirectionalLight | undefined;
  const hemiLight = scene.getObjectByName(HEMI_NAME) as THREE.HemisphereLight | undefined;
  const bg = scene.background instanceof THREE.Color ? scene.background : (scene.background = new THREE.Color());

  return {
    update(themeIndex, real, wind) {
      clock += real;
      const idx = Math.max(0, Math.min(THEMES.length - 1, themeIndex));
      const th = THEMES[idx]!;
      if (idx !== themeNow) {
        const first = themeNow < 0;
        themeNow = idx;
        worldSet(idx);
        if (first) {
          blendTo(idx, 1);
          snapshot();
          blend = 1;
          worldSet(idx).presence = 1;
          setAmbient(th);
        } else {
          snapshot();
          blend = 0;
        }
      }
      if (blend < 1) {
        blend = Math.min(1, blend + real / 1.15);
        blendTo(idx, easeInOut(blend));
        if (blend > 0.5 && ambientKind !== th.ambient) setAmbient(th);
      }

      // worlds rise and sink
      for (let i = 0; i < sets.length; i++) {
        const s = sets[i];
        if (!s) continue;
        const target = i === idx ? 1 : 0;
        if (s.presence !== target) s.presence = THREE.MathUtils.clamp(s.presence + (target ? 1 : -1) * (real / 1.15), 0, 1);
        s.root.visible = s.presence > 0;
        if (!s.root.visible) continue;
        const moving = s.presence < 1;
        for (let k = 0; k < s.layers.length; k++) {
          const l = s.layers[k]!;
          const p = moving ? easeInOut(THREE.MathUtils.clamp(s.presence * 1.35 - 0.35 * l.order, 0, 1)) : 1;
          l.group.position.y = l.baseY - (1 - p) * DROP * l.s;
        }
        for (let k = 0; k < s.bobs.length; k++) {
          const b = s.bobs[k]!;
          b.obj.position.y = b.y + Math.sin(clock * b.speed + b.phase) * b.amp;
        }
        if (s.animate) s.animate(clock);
      }

      // sky
      for (let r = 0; r < skyYs.length; r++) {
        skyAt(skyYs[r]!, tmp);
        skyCol.setXYZ(r * 2, tmp.r, tmp.g, tmp.b);
        skyCol.setXYZ(r * 2 + 1, tmp.r, tmp.g, tmp.b);
      }
      skyCol.needsUpdate = true;
      bg.copy(cur.skyTop);

      // sun / moon / stars
      sunGroup.position.set(sx(cur.sunX), sy(cur.sunY), 0);
      sunGroup.scale.setScalar(m(cur.sunR));
      sunMat.color.copy(cur.sun);
      sunMat.opacity = 1 - cur.moon;
      sunDisc.visible = cur.moon < 0.99;
      moonMat.color.copy(cur.sun);
      moonMat.opacity = cur.moon;
      moon.visible = cur.moon > 0.01;
      haloMat.color.copy(cur.sun);
      haloMat.opacity = 0.62 - 0.3 * cur.moon;
      for (let g = 0; g < starMats.length; g++) {
        const mat = starMats[g]!;
        mat.opacity = cur.stars * (0.55 + 0.4 * Math.sin(clock * (0.9 + g * 0.5) + g * 2));
        mat.visible = cur.stars > 0.01;
      }

      // clouds drift with the wind
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i]!;
        c.x += (c.v + wind * 0.12) * real;
        if (c.x > W + 260) c.x = -260;
        if (c.x < -260) c.x = W + 260;
        c.mesh.position.set(sx(c.x), sy(c.y), 0);
        skyAt(c.y, tmp);
        c.mat.color.copy(tmp).lerp(cur.cloud, cur.cloudAlpha);
      }

      updateAmbient(th, real, wind);

      // the key and fill lights take the world's mood
      if (sunLight) {
        sunLight.color.copy(cur.lSun);
        sunLight.intensity = cur.lSunI;
      }
      if (hemiLight) {
        hemiLight.color.copy(cur.lSky);
        hemiLight.groundColor.copy(cur.lGround);
        hemiLight.intensity = cur.lHemiI;
      }
    },
  };
}
