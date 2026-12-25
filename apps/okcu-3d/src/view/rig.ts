/**
 * An archer as a puppet of the simulation's ragdoll.
 *
 * Everything the simulation does lies in the view plane, so the character is posed without a
 * keyframe: it is modelled once in a reference pose (art/archer.py: arms straight out, turned three
 * quarters toward the aim, in simulation px, with the ragdoll's own bone lengths) and every frame
 * each SEGMENT gets one map that carries its reference joints onto the ragdoll points. The model has
 * the ragdoll's proportions, so the maps turn and hardly ever stretch, and a hit, a tumble or a heap
 * look exactly like the physics. On top of that the elbows are solved from the shoulder to the hand,
 * and the cape, the scarf and the headband's tails are small chains with a weight of their own.
 *
 * A bone's world matrix IS its segment's map (the model is stored in the reference pose, so the
 * inverse bind matrices are identities). An archer facing −1 is the same pose mirrored in x: the
 * bow arm is always the F side.
 */
import * as THREE from 'three';
import { PT } from '@sim/ragdoll';
import { PX_PER_M, sx, sy } from '../coords';
import { archerMaterial, newBodyUniforms, type BodyUniforms } from './archers/looks';

/** Segment numbers, the order of SEG in art/lib.py. */
export const SEG = {
  torso: 0,
  neck: 1,
  head: 2,
  armF: 3,
  foreF: 4,
  handF: 5,
  armB: 6,
  foreB: 7,
  handB: 8,
  thighF: 9,
  shinF: 10,
  footF: 11,
  thighB: 12,
  shinB: 13,
  footB: 14,
  cape1: 15,
  cape2: 16,
  cape3: 17,
  scarf1: 18,
  scarf2: 19,
  band1: 20,
  band2: 21,
  padF: 22,
  padB: 23,
  count: 24,
} as const;

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** a point built facing the camera, turned by `a` toward the aim (art/lib.py `yaw`) */
function yaw(a: number, x: number, y: number, z: number): THREE.Vector3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return V(x * c + z * s, y, z * c - x * s);
}

// ---- the reference pose (the constants of art/archer.py; change both together)
const TY = 0.5;
const LY = 0.3;
const UPPER = 17;
const FORE = 20;
const R = {
  pelvis: V(0, 0, 0),
  neck: V(0, 46, 0),
  head: V(1, 75, 0),
  armF: yaw(TY, 12, 40, 0),
  armB: yaw(TY, -12, 40, 0),
  elbowF: V(0, 0, 0),
  elbowB: V(0, 0, 0),
  handF: V(0, 0, 0),
  handB: V(0, 0, 0),
  hipF: yaw(LY, 7, -2, 0),
  hipB: yaw(LY, -7, -2, 0),
  kneeF: V(0, 0, 0),
  kneeB: V(0, 0, 0),
  ankleF: V(0, 0, 0),
  ankleB: V(0, 0, 0),
  soleF: V(0, 0, 0),
  soleB: V(0, 0, 0),
};
R.elbowF.copy(R.armF).setX(R.armF.x + UPPER);
R.elbowB.copy(R.armB).setX(R.armB.x - UPPER);
R.handF.copy(R.elbowF).setX(R.elbowF.x + FORE);
R.handB.copy(R.elbowB).setX(R.elbowB.x - FORE);
R.kneeF.copy(R.hipF).setY(-26);
R.kneeB.copy(R.hipB).setY(-26);
R.ankleF.copy(R.hipF).setY(-44);
R.ankleB.copy(R.hipB).setY(-44);
R.soleF.copy(R.hipF).setY(-52);
R.soleB.copy(R.hipB).setY(-52);

/** the bow, both hands and the arrow live in the plane z = 0; the body stands this far (px) behind it */
const BOW_PLANE = 15;
/** from the middle of the string hand to the fingers that hold the string, px */
const FINGERS = 5;

interface ChainDef {
  /** the segment the first joint hangs from */
  root: number;
  first: number;
  joints: THREE.Vector3[];
  /** px / s² */
  gravity: number;
  wind: number;
  /** a link may not swing further forward than this from straight down (radians, + = toward the aim) */
  front: number;
}
const CHAINS: readonly ChainDef[] = [
  { root: SEG.torso, first: SEG.cape1, joints: [44, 25, 6, -16].map((y) => yaw(TY, 0, y, -9)), gravity: 1500, wind: 420, front: 0.02 },
  { root: SEG.torso, first: SEG.scarf1, joints: [V(-13, 47, -6), V(-30, 47, -6), V(-49, 47, -6)], gravity: 620, wind: 900, front: -0.35 },
  { root: SEG.head, first: SEG.band1, joints: [V(-14, 84, -16.5), V(-31, 84, -16.5), V(-43, 84, -16.5)], gravity: 700, wind: 860, front: -0.4 },
];

class Chain {
  private readonly x: number[];
  private readonly y: number[];
  private readonly px: number[];
  private readonly py: number[];
  private readonly len: number[];
  private live = false;

  constructor(readonly def: ChainDef) {
    const n = def.joints.length;
    this.x = new Array<number>(n).fill(0);
    this.y = new Array<number>(n).fill(0);
    this.px = new Array<number>(n).fill(0);
    this.py = new Array<number>(n).fill(0);
    this.len = def.joints.slice(1).map((j, i) => Math.hypot(j.x - def.joints[i]!.x, j.y - def.joints[i]!.y));
  }

  reset(): void {
    this.live = false;
  }

  /** `unit` metres per px; `upright` 1 … 0 as the archer stands or tumbles */
  step(m: THREE.Matrix4[], unit: number, dt: number, t: number, upright: number): void {
    const { def, x, y, px, py, len } = this;
    tmpV.copy(def.joints[0]!).applyMatrix4(m[def.root]!);
    const rz = tmpV.z;
    const jump = Math.hypot(tmpV.x - x[0]!, tmpV.y - y[0]!) > 90 * unit;
    x[0] = tmpV.x;
    y[0] = tmpV.y;
    const restA = Math.atan2(-def.wind, def.gravity); // from straight down, − = behind the archer
    if (!this.live || jump) {
      for (let i = 1; i < x.length; i++) {
        x[i] = px[i] = x[i - 1]! + Math.sin(restA) * len[i - 1]! * unit;
        y[i] = py[i] = y[i - 1]! - Math.cos(restA) * len[i - 1]! * unit;
      }
      this.live = true;
    }
    const n = Math.min(4, Math.max(0, Math.round(dt * 60)));
    const h = 1 / 60;
    for (let k = 0; k < n; k++) {
      const gust = 1 + 0.55 * Math.sin(t * 2.3 + def.first) + 0.35 * Math.sin(t * 5.1 + def.first * 2);
      for (let i = 1; i < x.length; i++) {
        const vx = (x[i]! - px[i]!) * 0.93;
        const vy = (y[i]! - py[i]!) * 0.93;
        px[i] = x[i]!;
        py[i] = y[i]!;
        const flutter = Math.sin(t * 7 - i * 1.4 + def.first) * 0.22;
        x[i] = x[i]! + vx - def.wind * gust * unit * h * h;
        y[i] = y[i]! + vy + (flutter * def.wind - def.gravity) * unit * h * h;
      }
      this.links(unit, upright);
    }
    if (n === 0) this.links(unit, upright);
    for (let i = 0; i + 1 < x.length; i++) two(m[def.first + i]!, def.joints[i]!, def.joints[i + 1]!, x[i]!, y[i]!, rz, x[i + 1]!, y[i + 1]!, rz, unit);
  }

  /**
   * The links keep their length, and cloth never swings through the body of a standing archer. After
   * every substep: put off to the end of a slow frame, the pull would throw the cloth upwards.
   */
  private links(unit: number, upright: number): void {
    const { def, x, y, len } = this;
    for (let i = 1; i < x.length; i++) {
      let a = Math.atan2(x[i]! - x[i - 1]!, y[i - 1]! - y[i]!);
      if (upright > 0.5) {
        if (a > Math.PI / 2 + def.front) a -= Math.PI * 2;
        a = Math.max(-2.7, Math.min(def.front, a));
      }
      const l = len[i - 1]! * unit;
      x[i] = x[i - 1]! + Math.sin(a) * l;
      y[i] = y[i - 1]! - Math.cos(a) * l;
    }
  }
}

export interface PoseInput {
  /** the 11 ragdoll points to draw, simulation px (the animation layer's "view" points) */
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  facing: number;
  scale: number;
  /** 1 = soles flat on the ledge, 0 = feet follow the shins (limp, airborne) */
  flat: number;
  /** the simulation's aim angle and how much the bow obeys it (0 = it follows the forearm) */
  aim: number;
  aimed: number;
  /** seconds since the last pose and a running clock (cloth) */
  dt: number;
  t: number;
}

const tmpV = new THREE.Vector3();
const IDENTITY = new THREE.Matrix4();

/** One archer: a body mesh and a face mesh on one flat list of bones. */
export class ArcherRig {
  readonly group = new THREE.Group();
  readonly body: THREE.SkinnedMesh;
  readonly face: THREE.SkinnedMesh;
  readonly uniforms: BodyUniforms = newBodyUniforms();
  /** results of the last `pose`, in the archer's own frame (metres, x mirrored so it faces +x) */
  readonly hand = { x: 0, y: 0, z: 0, angle: 0 };
  /** where the string hand's fingers are (the string and the arrow's nock go here) */
  readonly pinch = { x: 0, y: 0 };
  private readonly bones: THREE.Bone[] = [];
  private readonly skeleton: THREE.Skeleton;
  private readonly m: THREE.Matrix4[] = [];
  private readonly chains = CHAINS.map((d) => new Chain(d));
  private lastFacing = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    const inverses: THREE.Matrix4[] = [];
    for (let i = 0; i < SEG.count; i++) {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      b.matrixWorldAutoUpdate = false;
      this.bones.push(b);
      this.group.add(b);
      this.m.push(new THREE.Matrix4());
      inverses.push(IDENTITY);
    }
    this.skeleton = new THREE.Skeleton(this.bones, inverses);
    const material = archerMaterial(renderer, this.uniforms);
    const mesh = (shadow: boolean): THREE.SkinnedMesh => {
      const s = new THREE.SkinnedMesh(new THREE.BufferGeometry(), material);
      s.bind(this.skeleton, IDENTITY);
      s.frustumCulled = false;
      s.castShadow = shadow;
      this.group.add(s);
      return s;
    };
    this.body = mesh(true);
    this.face = mesh(false);
  }

  /** a puppet taken from the pool: its cloth starts at rest */
  reset(): void {
    for (const c of this.chains) c.reset();
  }

  dispose(): void {
    this.skeleton.dispose();
    (this.body.material as THREE.Material).dispose();
  }

  /** Put every segment where the ragdoll says. */
  pose(inp: PoseInput): void {
    const m = this.m;
    const f = inp.facing >= 0 ? 1 : -1;
    const u = inp.scale / PX_PER_M; // metres per model px
    const back = -BOW_PLANE * u;
    // points in the archer's own frame: metres, x mirrored so it always faces +x
    const X = (i: number): number => f * sx(inp.x[i]!);
    const Y = (i: number): number => sy(inp.y[i]!);

    const torso = m[SEG.torso]!;
    two(torso, R.pelvis, R.neck, X(PT.pelvis), Y(PT.pelvis), back, X(PT.neck), Y(PT.neck), back, u);
    const nod = Math.atan2(Y(PT.head) - Y(PT.neck), X(PT.head) - X(PT.neck)) - Math.atan2(R.head.y - R.neck.y, R.head.x - R.neck.x);
    rigid(m[SEG.head]!, R.head, X(PT.head), Y(PT.head), back, nod, u);
    m[SEG.neck]!.copy(m[SEG.head]!);

    const aim = Math.atan2(-Math.sin(inp.aim), f * Math.cos(inp.aim));
    const limp = 1 - inp.flat;

    // --- bow arm: shoulder → elbow → fist, which squares up to the true aim while the string is drawn
    {
      const hx = X(PT.handF);
      const hy = Y(PT.handF);
      tmpV.copy(R.armF).applyMatrix4(torso);
      const ax = tmpV.x;
      const ay = tmpV.y;
      const az = tmpV.z;
      const e = elbow(ax, ay, hx, hy, u, X(PT.elbowF), Y(PT.elbowF), limp);
      const ez = az * 0.45;
      two(m[SEG.armF]!, R.armF, R.elbowF, ax, ay, az, e.x, e.y, ez, u);
      const fore = Math.atan2(hy - e.y, hx - e.x);
      const bow = fore + wrap(aim - fore) * inp.aimed;
      two(m[SEG.foreF]!, R.elbowF, R.handF, e.x, e.y, ez, hx, hy, 0, u);
      rigid(m[SEG.handF]!, R.handF, hx, hy, 0, bow, u);
      rigid(m[SEG.padF]!, R.armF, ax, ay, az, wrap(Math.atan2(e.y - ay, e.x - ax)) * 0.4, u);
      this.hand.x = hx;
      this.hand.y = hy;
      this.hand.angle = bow;
    }
    // --- string arm: drawn, its elbow goes straight back along the arrow
    {
      const hx = X(PT.handB);
      const hy = Y(PT.handB);
      tmpV.copy(R.armB).applyMatrix4(torso);
      const ax = tmpV.x;
      const ay = tmpV.y;
      const az = tmpV.z;
      const e = elbow(ax, ay, hx, hy, u, X(PT.elbowB), Y(PT.elbowB), limp);
      const k = inp.aimed;
      const ex = e.x + (hx - Math.cos(aim) * FORE * 0.95 * u - e.x) * k;
      const ey = e.y + (hy - Math.sin(aim) * FORE * 0.95 * u + 3 * u - e.y) * k;
      const ez = 3 * u;
      two(m[SEG.armB]!, R.armB, R.elbowB, ax, ay, az, ex, ey, ez, u);
      const fore = Math.atan2(hy - ey, hx - ex);
      two(m[SEG.foreB]!, R.elbowB, R.handB, ex, ey, ez, hx, hy, 2 * u, u);
      rigid(m[SEG.handB]!, R.handB, hx, hy, 2 * u, fore - Math.PI, u);
      rigid(m[SEG.padB]!, R.armB, ax, ay, az, wrap(Math.atan2(ey - ay, ex - ax) - Math.PI) * 0.4, u);
      this.pinch.x = hx + Math.cos(fore) * FINGERS * u;
      this.pinch.y = hy + Math.sin(fore) * FINGERS * u;
    }
    this.leg(SEG.thighF, R.hipF, R.kneeF, R.ankleF, R.soleF, X(PT.kneeF), Y(PT.kneeF), X(PT.footF), Y(PT.footF), limp, u);
    this.leg(SEG.thighB, R.hipB, R.kneeB, R.ankleB, R.soleB, X(PT.kneeB), Y(PT.kneeB), X(PT.footB), Y(PT.footB), limp, u);

    if (f !== this.lastFacing) this.reset();
    this.lastFacing = f;
    for (const c of this.chains) c.step(m, u, inp.dt, inp.t, inp.flat);

    for (let i = 0; i < SEG.count; i++) {
      const w = this.bones[i]!.matrixWorld;
      w.copy(m[i]!);
      if (f < 0) mirror(w);
    }
    this.group.scale.x = f; // tells the renderer the winding is flipped
  }

  private leg(thigh: number, hip: THREE.Vector3, knee: THREE.Vector3, ankle: THREE.Vector3, sole: THREE.Vector3, kx: number, ky: number, fx: number, fy: number, limp: number, u: number): void {
    const m = this.m;
    tmpV.copy(hip).applyMatrix4(m[SEG.torso]!);
    const z = tmpV.z;
    two(m[thigh]!, hip, knee, tmpV.x, tmpV.y, z, kx, ky, z, u);
    rigid(m[thigh + 2]!, sole, fx, fy, z, wrap(Math.atan2(fy - ky, fx - kx) + Math.PI / 2) * limp, u);
    tmpV.copy(ankle).applyMatrix4(m[thigh + 2]!);
    two(m[thigh + 1]!, knee, ankle, kx, ky, z, tmpV.x, tmpV.y, z, u);
  }
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const elbowAt = { x: 0, y: 0 };

/**
 * Where an arm of fixed lengths bends between the shoulder and the hand: down and back on a standing
 * archer; as `limp` grows, to whichever side the ragdoll's own elbow lies.
 */
function elbow(ax: number, ay: number, hx: number, hy: number, u: number, sxE: number, syE: number, limp: number): { x: number; y: number } {
  const la = UPPER * u;
  const lb = FORE * u;
  const dx = hx - ax;
  const dy = hy - ay;
  const d = Math.max(1e-5, Math.hypot(dx, dy));
  const nx = -dy / d;
  const ny = dx / d;
  const along = d >= la + lb ? (d * la) / (la + lb) : Math.max(-la, Math.min(la, (d * d + la * la - lb * lb) / (2 * d)));
  const h = Math.sqrt(Math.max(0, la * la - along * along)) * (d >= la + lb ? 0 : 1);
  const own = Math.max(-1, Math.min(1, ((sxE - ax) * nx + (syE - ay) * ny) / (4 * u)));
  const side = -1 + (own + 1) * limp;
  elbowAt.x = ax + (dx / d) * along + nx * h * side;
  elbowAt.y = ay + (dy / d) * along + ny * h * side;
  return elbowAt;
}

function mirror(w: THREE.Matrix4): void {
  const e = w.elements;
  e[0] = -e[0];
  e[4] = -e[4];
  e[8] = -e[8];
  e[12] = -e[12];
}

/**
 * The map of a two-joint segment: reference joints a → b land exactly on A → B. In the view plane
 * it turns and stretches along the bone; `t` is the scale across it and in depth.
 */
function two(out: THREE.Matrix4, a: THREE.Vector3, b: THREE.Vector3, Ax: number, Ay: number, Az: number, Bx: number, By: number, Bz: number, t: number): void {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const lr = Math.hypot(rx, ry) || 1e-6;
  const c0 = rx / lr;
  const s0 = ry / lr;
  const nx = Bx - Ax;
  const ny = By - Ay;
  const ln = Math.hypot(nx, ny);
  // a collapsed segment keeps its last sensible direction: straight on from the reference
  const c1 = ln > 1e-6 ? nx / ln : c0;
  const s1 = ln > 1e-6 ? ny / ln : s0;
  const k = Math.max(ln, 1e-4) / lr;
  const m00 = c1 * k * c0 + s1 * t * s0;
  const m01 = c1 * k * s0 - s1 * t * c0;
  const m10 = s1 * k * c0 - c1 * t * s0;
  const m11 = s1 * k * s0 + c1 * t * c0;
  // shear in depth so B's z is met exactly
  const sh = (Bz - Az - t * (b.z - a.z)) / lr;
  const m20 = sh * c0;
  const m21 = sh * s0;
  out.set(
    m00, m01, 0, Ax - (m00 * a.x + m01 * a.y),
    m10, m11, 0, Ay - (m10 * a.x + m11 * a.y),
    m20, m21, t, Az - (m20 * a.x + m21 * a.y + t * a.z),
    0, 0, 0, 1,
  );
}

/** A rigid, uniformly scaled part: reference point `p` lands on P, turned by `angle` in the view plane. */
function rigid(out: THREE.Matrix4, p: THREE.Vector3, Px: number, Py: number, Pz: number, angle: number, s: number): void {
  const c = Math.cos(angle) * s;
  const sn = Math.sin(angle) * s;
  out.set(
    c, -sn, 0, Px - (c * p.x - sn * p.y),
    sn, c, 0, Py - (sn * p.x + c * p.y),
    0, 0, s, Pz - s * p.z,
    0, 0, 0, 1,
  );
}
