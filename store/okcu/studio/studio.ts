/**
 * Poster studio: draws the shipped game's own archers, weapons and islands (apps/okcu-3d, the very
 * modules the app is built from) large, from any camera, on a transparent ground. The store posters
 * (store/tools/poster.mjs) lay these cut-outs over their scenes. Nothing here ships in the app.
 */
import * as THREE from 'three';
import { createRagdoll, LEG_HEIGHT, PT, setPose } from '@sim/ragdoll';
import { PLAYER_LEDGE } from '@sim/tuning';
import type { WeaponId } from '@sim/weapons';
import { createWorld, type Archer, type ArcherType, type GameEvent, type World } from '@sim/world';
import type { BossKind } from '@sim/chapters';
import { NO_META } from '@sim/meta';
import { loadAssets } from '../../../apps/okcu-3d/src/assets';
import type { Frame, Game, Stage } from '../../../apps/okcu-3d/src/contract';
import { PX_PER_M, sx, sy } from '../../../apps/okcu-3d/src/coords';
import { createArchers } from '../../../apps/okcu-3d/src/view/archers';
import { lensShift } from '../../../apps/okcu-3d/src/view/angles';
import { createBackdrop } from '../../../apps/okcu-3d/src/view/arena/backdrop';
import { EYE_LIFT, HEMI_NAME, REST_DIST, SUN_NAME } from '../../../apps/okcu-3d/src/view/stage';
import { buildFace, lookFor } from '../../../apps/okcu-3d/src/view/archers/looks';
import { duelLook } from '../../../apps/okcu-3d/src/view/archers/rivals';
import type { Eyes, Mouth } from '@okcu/anim/anim';
import { buildLedge, solidMat, type LedgeKind } from '../../../apps/okcu-3d/src/view/arena/ledges';
import { ARENA_THEMES } from '../../../apps/okcu-3d/src/view/arena/themes';
import * as W from '../../../apps/okcu-3d/src/view/weapons';

export interface ArcherSpec {
  type: ArcherType;
  boss?: BossKind;
  /** the player's pieces of plate, 0 … 12, and its weapon */
  armour?: number;
  weapon?: WeaponId;
  /** feet, in px of the simulation (80 = 1 m), y up */
  x?: number;
  y?: number;
  z?: number;
  scale?: number;
  facing?: 1 | -1;
  /** degrees, up is positive, in the direction it faces */
  aim?: number;
  draw?: number;
  /** turn about the vertical, degrees */
  yaw?: number;
  helmet?: boolean;
  mood?: 'cheer' | 'taunt' | 'hurt';
  /** the face it makes, instead of the one the moment gives it */
  face?: [Eyes, Mouth];
  /** knocked out: thrown through the air, turned by `spin` degrees */
  ko?: { spin: number; limbs?: number };
  hideArrow?: boolean;
  /** only what it holds */
  gearOnly?: boolean;
  /** dressed for the two-player duel: 0 red (type player), 1 blue (type archer, facing -1) */
  duel?: 0 | 1;
  id?: number;
  /** seconds of idle before the picture */
  t?: number;
}
export interface PropSpec {
  kind: 'arrow' | 'spear' | 'boomerang' | 'rocket' | 'crossbow' | 'sling' | 'tube' | 'bolt' | 'ledge';
  x?: number;
  y?: number;
  z?: number;
  scale?: number;
  /** degrees */
  rot?: [number, number, number];
  theme?: number;
  w?: number;
  h?: number;
  seed?: number;
  ledge?: LedgeKind;
}
export interface Shot {
  w: number;
  h: number;
  /** instead of figures: a world's backdrop as the game's camera sees it, `span` px of world wide */
  backdrop?: { theme: number; x?: number; y?: number; span?: number };
  /** camera: looks at (x, y) px from `yaw`/`pitch` degrees, `span` px of world fill the height */
  cam?: { x: number; y: number; span: number; yaw?: number; pitch?: number; fov?: number; roll?: number };
  light?: { sun?: number; sunI?: number; sky?: number; ground?: number; hemiI?: number; rim?: number; rimI?: number; from?: [number, number, number] };
  archers?: ArcherSpec[];
  props?: PropSpec[];
}

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
renderer.setClearColor(0, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.append(renderer.domElement);

const assets = await loadAssets();
const rad = (d: number): number => (d * Math.PI) / 180;

/** an archer of the simulation, posed by hand */
function archer(w: World, s: ArcherSpec, id: number): Archer {
  const scale = s.scale ?? 1;
  const f = s.facing ?? 1;
  const x = 360 + (s.x ?? 0);
  const feet = PLAYER_LEDGE.y - (s.y ?? 0);
  const ay = feet - LEG_HEIGHT * scale;
  const up = rad(s.aim ?? 0);
  const aim = f > 0 ? -up : Math.PI + up;
  const body = createRagdoll(x, ay, f, scale);
  const a: Archer = { ...w.player, id, type: s.type, body, scale, facing: f, ledge: 0, anchorX: x, anchorY: ay, stanceX: x, aim, draw: s.draw ?? 0, brain: s.draw ? 'draw' : 'wait', helmet: s.helmet ?? false, shield: null, hurt: s.mood === 'hurt' ? 0.5 : 9, bossKind: s.boss ?? null, alive: !s.ko, falling: s.ko ? 1 : 0, wardUp: false, veil: 0, burn: 0, chill: 0 };
  setPose(body, x, ay, f, aim, s.draw ?? 0, scale, 0);
  if (s.ko) {
    // limbs flung out, then the whole body turned about its middle
    const k = (s.ko.limbs ?? 1) * scale;
    const at = (p: number, dx: number, dy: number): void => {
      body.tx[p] = x + dx * f * k;
      body.ty[p] = ay + dy * k;
    };
    at(PT.neck, 0, -46);
    at(PT.head, -8, -74);
    at(PT.elbowF, 20, -60);
    at(PT.handF, 40, -74);
    at(PT.elbowB, -22, -58);
    at(PT.handB, -40, -76);
    at(PT.kneeF, 22, 14);
    at(PT.footF, 34, 38);
    at(PT.kneeB, -14, 24);
    at(PT.footB, -32, 42);
    const c = Math.cos(rad(s.ko.spin));
    const n = Math.sin(rad(s.ko.spin));
    for (let i = 0; i < body.n; i++) {
      const dx = body.tx[i]! - x;
      const dy = body.ty[i]! - ay;
      body.tx[i] = x + dx * c - dy * n;
      body.ty[i] = ay + dx * n + dy * c;
    }
  }
  for (let i = 0; i < body.n; i++) {
    body.x[i] = body.tx[i]!;
    body.y[i] = body.ty[i]!;
  }
  if (s.type === 'shield' && !s.ko) {
    const px = x + f * 34 * scale;
    a.shield = { n: 2, x: [px, px], y: [feet - 104 * scale, feet - 6 * scale] } as unknown as Archer['shield'];
    a.shieldOn = true;
  }
  return a;
}

const propMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x444444, emissive: 0x1c140e });
function prop(p: PropSpec): THREE.Object3D {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material = propMat): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  let k = (p.scale ?? 1) / PX_PER_M;
  if (p.kind === 'ledge') {
    const b = buildLedge(p.w ?? 200, p.h ?? 90, ARENA_THEMES[p.theme ?? 0]! as never, p.seed ?? 1, p.ledge ?? 'static');
    add(b.geometry, solidMat);
    if (b.extras) g.add(b.extras);
    if (b.pennant) g.add(b.pennant);
    k = p.scale ?? 1;
  } else if (p.kind === 'spear') add(W.spearGeometry());
  else if (p.kind === 'boomerang') add(W.boomerangGeometry());
  else if (p.kind === 'rocket') add(W.rocketGeometry());
  else if (p.kind === 'bolt') add(W.boltGeometry());
  else if (p.kind === 'tube') {
    add(W.tubeGeometry());
    add(W.tubeLoadGeometry());
  } else if (p.kind === 'crossbow') {
    const c = W.crossbowGeometry();
    add(c.body);
    const bolt = add(W.boltGeometry());
    bolt.position.set(16, 11.5, 0);
  } else if (p.kind === 'sling') add(W.slingGeometry().body);
  g.scale.setScalar(k);
  if (p.rot) g.rotation.set(rad(p.rot[0]), rad(p.rot[1]), rad(p.rot[2]));
  g.position.set(sx(360 + (p.x ?? 0)), sy(PLAYER_LEDGE.y - (p.y ?? 0)), (p.z ?? 0) / PX_PER_M);
  return g;
}

/**
 * Phong tessellation: every triangle becomes four, the new points pushed out onto the curve the
 * vertex normals describe, so a phone-sized model keeps a round outline at poster size. Creased
 * edges stay as they are.
 */
function smooth(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const P = g.getAttribute('position');
  const N = g.getAttribute('normal');
  const names = Object.keys(g.attributes);
  const weld = new Map<string, { n: THREE.Vector3; sharp: boolean }>();
  const key = (i: number): string => `${Math.round(P.getX(i) * 2e3)},${Math.round(P.getY(i) * 2e3)},${Math.round(P.getZ(i) * 2e3)}`;
  const at: { n: THREE.Vector3; sharp: boolean }[] = [];
  for (let i = 0; i < P.count; i++) {
    const n = new THREE.Vector3().fromBufferAttribute(N, i).normalize();
    const k = key(i);
    const e = weld.get(k);
    if (!e) {
      const v = { n, sharp: false };
      weld.set(k, v);
      at.push(v);
    } else {
      if (e.n.dot(n) < 0.8) e.sharp = true;
      at.push(e);
    }
  }
  const src = names.map((n) => g.getAttribute(n) as THREE.BufferAttribute);
  const out = src.map((a) => Array.from(a.array as ArrayLike<number>));
  const mid = new Map<string, number>();
  let count = P.count;
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const middle = (a: number, b: number): number => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    const known = mid.get(k);
    if (known !== undefined) return known;
    names.forEach((name, j) => {
      const s = src[j]!;
      for (let c = 0; c < s.itemSize; c++) {
        const va = s.array[a * s.itemSize + c]!;
        const vb = s.array[b * s.itemSize + c]!;
        // bones cannot be averaged: take the first end's
        out[j]!.push(name === 'skinIndex' ? va : (va + vb) / 2);
      }
    });
    if (!at[a]!.sharp && !at[b]!.sharp) {
      pa.fromBufferAttribute(P, a);
      pb.fromBufferAttribute(P, b);
      const d = pb.clone().sub(pa);
      // the point halfway, projected on both tangent planes
      const off = at[a]!.n.clone().multiplyScalar(-d.dot(at[a]!.n) / 2).add(at[b]!.n.clone().multiplyScalar(d.dot(at[b]!.n) / 2)).multiplyScalar(0.5 * 0.8);
      const o = out[names.indexOf('position')]!;
      o[count * 3]! += off.x;
      o[count * 3 + 1]! += off.y;
      o[count * 3 + 2]! += off.z;
    }
    mid.set(k, count);
    return count++;
  };
  const I = g.index!;
  const idx: number[] = [];
  for (let i = 0; i < I.count; i += 3) {
    const a = I.getX(i);
    const b = I.getX(i + 1);
    const c = I.getX(i + 2);
    const ab = middle(a, b);
    const bc = middle(b, c);
    const ca = middle(c, a);
    idx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const r = new THREE.BufferGeometry();
  names.forEach((name, j) => {
    const s = src[j]!;
    const A = name === 'skinIndex' ? new Uint8Array(out[j]!) : new Float32Array(out[j]!);
    r.setAttribute(name, new THREE.BufferAttribute(A, s.itemSize));
  });
  r.setIndex(idx);
  return r;
}

function backdrop(shot: Shot): void {
  const b = shot.backdrop!;
  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight();
  hemi.name = HEMI_NAME;
  const sun = new THREE.DirectionalLight();
  sun.name = SUN_NAME;
  sun.position.set(-5.5, 13.5, 10);
  scene.add(hemi, sun, sun.target);
  const back = createBackdrop(scene);
  for (let i = 0; i < 90; i++) back.update(b.theme, 1 / 15, 0);
  const cam = new THREE.PerspectiveCamera(22, 1, 2, 600);
  const hw = (b.span ?? 720) / PX_PER_M / 2;
  const hh = (hw * shot.h) / shot.w;
  const wx = sx(b.x ?? 360);
  const wy = sy(b.y ?? 640);
  const L = { l: 0, r: 0, t: 0, b: 0 };
  cam.position.set(0, EYE_LIFT, REST_DIST);
  lensShift(wx, wy, hw, hh, 0, EYE_LIFT, REST_DIST, 0, 2, L);
  cam.projectionMatrix.makePerspective(L.l, L.r, L.t, L.b, 2, 600);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  cam.updateMatrixWorld(true);
  renderer.setSize(shot.w, shot.h);
  renderer.render(scene, cam);
}

async function shoot(shot: Shot): Promise<void> {
  renderer.setPixelRatio(1);
  if (shot.backdrop) return backdrop(shot);
  const scene = new THREE.Scene();
  const view = shot.cam!;
  const L = shot.light ?? {};
  scene.add(new THREE.HemisphereLight(L.sky ?? 0xcfe6ff, L.ground ?? 0xb3ab84, L.hemiI ?? 1.35));
  const sun = new THREE.DirectionalLight(L.sun ?? 0xffecc6, L.sunI ?? 2.95);
  sun.position.set(...(L.from ?? [-5.5, 13.5, 10]));
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  const cy = sy(PLAYER_LEDGE.y - view.y);
  const cx = sx(360 + view.x);
  const half = Math.max(2, view.span / PX_PER_M) * 0.9;
  sc.left = -half;
  sc.right = half;
  sc.top = half;
  sc.bottom = -half;
  sc.near = 1;
  sc.far = 60;
  sun.position.x += cx;
  sun.position.y += cy;
  sun.target.position.set(cx, cy, 0);
  sun.shadow.normalBias = 0.02;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  if (L.rim !== undefined) {
    const rim = new THREE.DirectionalLight(L.rim, L.rimI ?? 3);
    rim.position.set(cx + 7, cy + 5, -8);
    rim.target.position.set(cx, cy, 0);
    scene.add(rim, rim.target);
  }
  const fov = view.fov ?? 22;
  const cam = new THREE.PerspectiveCamera(fov, shot.w / shot.h, 0.1, 300);
  const d = view.span / PX_PER_M / 2 / Math.tan(rad(fov / 2));
  const yaw = rad(view.yaw ?? 0);
  const pitch = rad(view.pitch ?? 0);
  cam.position.set(cx + Math.sin(yaw) * Math.cos(pitch) * d, cy + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
  cam.lookAt(cx, cy, 0);
  if (view.roll) cam.rotateZ(rad(view.roll));

  // every archer in its own view, so each can stand at its own depth and be turned
  let id = 1;
  for (const s of shot.archers ?? []) {
    const holder = new THREE.Group();
    const w = createWorld({ seed: 1, meta: { ...NO_META, hp: s.armour ?? 0 }, difficulty: 'hard', ...(s.duel === undefined ? {} : { duel: { kind: 'two' as const } }) });
    w.phase = 'play';
    w.reload = s.hideArrow ? 1 : 0;
    w.stats.weapon = s.weapon ?? 'bow';
    const me = archer(w, s, s.id ?? 10 + id++);
    if (s.type === 'player') {
      w.player = me;
      w.enemies = [];
    } else {
      w.player.veil = 1;
      w.enemies = [me];
    }
    const drawn = createArchers({ scene: holder as unknown as THREE.Scene, renderer } as unknown as Stage, assets, { w, celestial: false, save: { data: { upgrades: { hp: 0 } } } } as unknown as Game);
    const frame = (dt: number, events: GameEvent[]): void => drawn.update({ w, dt, real: dt, time: 0, events, aim: null } as Frame);
    // the cloth settles, then the mood's beat
    frame(0.001, []);
    for (let i = 0; i < Math.round((s.t ?? 1.2) * 30); i++) frame(1 / 30, []);
    if (s.mood === 'cheer') frame(1 / 30, [{ t: 'waveClear', wave: 1, coins: 0 }]);
    if (s.mood === 'taunt') frame(1 / 30, [{ t: 'playerHit', part: 'body', x: 0, y: 0, dmg: 1, vx: 0, vy: 0, by: me.id }]);
    if (s.mood === 'cheer' || s.mood === 'taunt') for (let i = 0; i < 6; i++) frame(1 / 30, []);
    // skinned bones and the bow are written straight into matrixWorld: turn the camera-side
    // group instead by moving a copy of the scene graph's matrices
    const T = new THREE.Matrix4();
    const px = sx(360 + (s.x ?? 0));
    T.makeTranslation(px, 0, (s.z ?? 0) / PX_PER_M).multiply(new THREE.Matrix4().makeRotationY(rad(s.yaw ?? 0))).multiply(new THREE.Matrix4().makeTranslation(-px, 0, 0));
    holder.updateMatrixWorld(true);
    holder.traverse((o) => {
      const own = o as THREE.SkinnedMesh;
      if (own.isSkinnedMesh) for (const b of own.skeleton.bones) if (!b.userData.turned) {
        b.userData.turned = true;
        b.matrixWorld.premultiply(T);
      }
      // (in the game the figures cast shadows and take none: a hat never blacks out a face)
    });
    const skins: THREE.SkinnedMesh[] = [];
    holder.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.bones.length > 5) skins.push(o as THREE.SkinnedMesh);
    });
    // the rig that is dressed (the hidden player's has no geometry worth drawing)
    for (let i = 0; i + 1 < skins.length; i += 2) {
      if (!skins[i]!.parent!.visible) continue;
      if (s.face) skins[i + 1]!.geometry = buildFace(assets, s.duel === undefined ? lookFor(me, s.type === 'player' ? w.meta.hp : 0) : duelLook(w, s.duel, 0), ...s.face);
      for (const m of [skins[i]!, skins[i + 1]!]) m.geometry = smooth(smooth(m.geometry));
    }
    holder.matrixAutoUpdate = false;
    holder.matrix.copy(T);
    holder.matrixWorldNeedsUpdate = true;
    if (s.gearOnly) for (const m of skins) m.visible = false;
    // the weak-spot ring is a play hint, not part of the figure
    holder.traverse((o) => {
      if ((o as THREE.Mesh).geometry?.type === 'RingGeometry') o.visible = false;
    });
    scene.add(holder);
  }
  for (const p of shot.props ?? []) scene.add(prop(p));
  renderer.setSize(shot.w, shot.h);
  renderer.render(scene, cam);
}

declare global {
  interface Window {
    studio: { shoot: (s: Shot) => Promise<void> };
  }
}
window.studio = { shoot };
