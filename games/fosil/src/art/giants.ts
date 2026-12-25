/**
 * The six giants, as drawings in numbers: every part is a set of carved shapes in one shared space
 * (px of the hall at scale 1, x to the right, y down, the floor at y = 0), a joint to turn on and
 * the part it hangs from. The same numbers paint the bone, its chalk outline and its silhouette,
 * and fx/Skeleton.ts moves the parts. All look to the left.
 */
import type { BoneId, SkeletonId } from '../sim/skeletons';
import { smooth, type Node, type Pt, type Shape, type Tone } from './shape';

export interface Part {
  id: string;
  bone: BoneId;
  parent: string | null;
  joint: Pt;
  /** Paint order. */
  z: number;
  shapes: readonly Shape[];
  /** The far side of the body: darker. */
  far?: true;
}

/** A leg the rig bends by itself so that its sole stays where it is put. */
export interface Leg {
  upper: string;
  lower: string;
  foot: string;
  /** Position in the step cycle, 0..1. */
  phase: number;
}

export interface Giant {
  id: SkeletonId;
  tone: Tone;
  parts: readonly Part[];
  legs: readonly Leg[];
  /** What it takes up at rest: left, top, right (the floor is 0). */
  box: { l: number; t: number; r: number };
  /** Height of a visitor beside it. */
  human: number;
  /** Where the light in its eye sits, and how big it is, px. */
  eye: readonly [x: number, y: number, r: number];
  /** Hung from the ceiling on wires at these points. */
  wires?: readonly Pt[];
}

// ---------------------------------------------------------------- pieces

const tube = (round: number, ...nodes: Node[]): Shape => ({ tubes: [nodes], round });
const loop = (round: number, points: readonly Pt[], lines?: readonly (readonly Pt[])[]): Shape => ({ loops: [points], round, ...(lines ? { lines } : {}) });
const cut = (points: readonly Pt[]): Shape => ({ loops: [points], round: 4, cut: true });
const ivory = (round: number, ...nodes: Node[]): Shape => ({ tubes: [nodes], round, stuff: 'ivory' });

/** A limb bone: a shaft between two knobbed ends. */
function long(x0: number, y0: number, x1: number, y1: number, w: number, bow = 0, lines?: readonly (readonly Pt[])[]): Shape {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len;
  const ny = (x1 - x0) / len;
  const p = (t: number, off: number, ww: number): Node => [x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off, ww];
  return {
    round: w * 0.5,
    tubes: [
      [p(0, 0, w * 1.05), p(0.14, bow * 0.3, w * 0.82), p(0.34, bow * 0.85, w * 0.58), p(0.6, bow, w * 0.55), p(0.84, bow * 0.45, w * 0.82), p(1, 0, w * 1.02)],
      [p(-0.01, w * 0.32, w * 0.62), p(0.05, w * 0.28, w * 0.5)],
      [p(1.01, -w * 0.32, w * 0.62), p(0.95, -w * 0.28, w * 0.5)],
      [p(1.01, w * 0.3, w * 0.58), p(0.95, w * 0.26, w * 0.5)],
    ],
    lines: lines ?? [[p(0.3, bow * 0.8 + w * 0.06, 0), p(0.42, bow + w * 0.12, 0), p(0.5, bow - w * 0.02, 0), p(0.62, bow + w * 0.08, 0)].map(([a, b]) => [a, b] as const)],
  };
}

/** Points at even steps along a smooth line: x, y, the direction there and how far along (0..1). */
function along(line: readonly Pt[], n: number): { x: number; y: number; a: number; t: number }[] {
  const p = smooth(line, 14);
  const len = [0];
  for (let i = 1; i < p.length; i++) len.push(len[i - 1]! + Math.hypot(p[i]![0]! - p[i - 1]![0]!, p[i]![1]! - p[i - 1]![1]!));
  const total = len[len.length - 1]!;
  return Array.from({ length: n }, (_, k) => {
    const at = (total * (k + 0.5)) / n;
    const i = Math.max(1, len.findIndex((l) => l >= at));
    const f = (at - len[i - 1]!) / (len[i]! - len[i - 1]! || 1);
    const [a, b] = [p[i - 1]!, p[i]!];
    return { x: a[0]! + (b[0]! - a[0]!) * f, y: a[1]! + (b[1]! - a[1]!) * f, a: Math.atan2(b[1]! - a[1]!, b[0]! - a[0]!), t: at / total };
  });
}

const mix = (list: readonly number[], t: number): number => {
  const k = Math.min(list.length - 1.0001, Math.max(0, t * (list.length - 1)));
  const i = Math.floor(k);
  return list[i]! + ((list[i + 1] ?? list[i]!) - list[i]!) * (k - i);
};

interface Column {
  /** Vertebrae, their length along the line, and the spines above and below, all as start…end lists. */
  n: number;
  size: readonly number[];
  up?: readonly number[];
  down?: readonly number[];
  /** Lean of the spines, radians towards the end of the line. */
  lean?: number;
}

/** A row of vertebrae along a line. "Up" is to the left of the direction the line runs. */
function column(line: readonly Pt[], c: Column, from = 0, to = c.n): Shape[] {
  const out: Shape[] = [];
  const flip = line[0]![0] > line[line.length - 1]![0] ? 1 : -1;
  along(line, c.n).forEach((v, i) => {
    if (i < from || i >= to) return;
    const s = mix(c.size, v.t);
    const [ux, uy] = [Math.cos(v.a), Math.sin(v.a)];
    const [nx, ny] = [-uy * flip * -1, ux * flip * -1].map((q) => -q) as [number, number];
    const lean = (c.lean ?? 0.25) * flip * -1;
    const [cx, cy] = [Math.cos(lean), Math.sin(lean)];
    const [sx, sy] = [nx * cx - ny * cy, nx * cy + ny * cx];
    const up = mix(c.up ?? [s * 0.9], v.t);
    const down = mix(c.down ?? [0], v.t);
    if (up > 2) out.push(tube(s * 0.2, [v.x + sx * s * 0.2, v.y + sy * s * 0.2, s * 0.5], [v.x + sx * (s * 0.4 + up * 0.5), v.y + sy * (s * 0.4 + up * 0.5), s * 0.3], [v.x + sx * (s * 0.4 + up), v.y + sy * (s * 0.4 + up), s * 0.38]));
    if (down > 2) out.push(tube(s * 0.16, [v.x - sx * s * 0.2, v.y - sy * s * 0.2, s * 0.36], [v.x - sx * (s * 0.4 + down) + ux * flip * -down * 0.2, v.y - sy * (s * 0.4 + down), s * 0.18]));
    // the body: a spool, waisted, with a knob for the joint above it
    const h = s * 0.46;
    out.push({
      round: s * 0.32,
      loops: [
        [
          [v.x - ux * h - nx * s * 0.42, v.y - uy * h - ny * s * 0.42],
          [v.x - nx * s * 0.3, v.y - ny * s * 0.3],
          [v.x + ux * h - nx * s * 0.42, v.y + uy * h - ny * s * 0.42],
          [v.x + ux * h * 1.08 + nx * s * 0.1, v.y + uy * h * 1.08 + ny * s * 0.1],
          [v.x + ux * h * 0.7 + nx * s * 0.5, v.y + uy * h * 0.7 + ny * s * 0.5],
          [v.x - ux * h * 0.7 + nx * s * 0.5, v.y - uy * h * 0.7 + ny * s * 0.5],
          [v.x - ux * h * 1.08 + nx * s * 0.1, v.y - uy * h * 1.08 + ny * s * 0.1],
        ],
      ],
    });
  });
  return out;
}

/** A row of vertebrae in several parts that hang from one another, so that it can sway. */
function chain(id: string, bone: BoneId, parent: string | null, line: readonly Pt[], c: Column, cuts: readonly number[], z: number): Part[] {
  const p = along(line, c.n);
  return cuts.map((from, k) => {
    const v = p[from]!;
    return { id: `${id}${k}`, bone, parent: k ? `${id}${k - 1}` : parent, joint: [v.x, v.y] as const, z: z - k * 0.01, shapes: column(line, c, from, cuts[k + 1] ?? c.n) };
  });
}

/**
 * Ribs hanging from a line: each a hoop that swells out and comes back in. `len` long, `out` how far
 * they bow, `back` how far their tips sweep to the right.
 */
function ribs(line: readonly Pt[], n: number, w: readonly number[], len: readonly number[], out: number, back: readonly number[]): Shape[] {
  return along(line, n).map((v) => {
    const l = mix(len, v.t);
    const b = mix(back, v.t);
    const t = mix(w, v.t);
    return tube(t * 0.5, [v.x, v.y, t * 1.15], [v.x + out + b * 0.15, v.y + l * 0.2, t], [v.x + out * 1.1 + b * 0.5, v.y + l * 0.55, t * 0.95], [v.x + b * 0.85, v.y + l * 0.86, t * 0.8], [v.x - out * 0.7 + b * 0.8, v.y + l, t * 0.62]);
  });
}

const shift = (shapes: readonly Shape[], dx: number, dy: number): Shape[] =>
  shapes.map((s) => ({
    ...s,
    ...(s.tubes ? { tubes: s.tubes.map((t) => t.map(([x, y, w]) => [x + dx, y + dy, w] as const)) } : {}),
    ...(s.loops ? { loops: s.loops.map((t) => t.map(([x, y]) => [x + dx, y + dy] as const)) } : {}),
    ...(s.lines ? { lines: s.lines.map((t) => t.map(([x, y]) => [x + dx, y + dy] as const)) } : {}),
  }));

/** A leg of three parts and its twin on the far side. */
function legs(name: string, bone: BoneId, parent: string, joints: readonly [Pt, Pt, Pt], shapes: readonly [Shape[], Shape[], Shape[]], z: number, far: Pt): Part[] {
  const ids = ['Up', 'Low', 'Foot'] as const;
  const side = (tag: string, dx: number, dy: number, zz: number, dark: boolean): Part[] =>
    ids.map((q, i) => ({
      id: `${name}${tag}${q}`,
      bone,
      parent: i ? `${name}${tag}${ids[i - 1]}` : parent,
      joint: [joints[i]![0] + dx, joints[i]![1] + dy] as const,
      z: zz + (i === 2 ? -0.02 : i === 1 ? -0.01 : 0),
      shapes: shift(shapes[i]!, dx, dy),
      ...(dark ? { far: true as const } : {}),
    }));
  return [...side('N', 0, 0, z, false), ...side('F', far[0], far[1], z - 60, true)];
}

const leg = (name: string, side: 'N' | 'F', phase: number): Leg => ({ upper: `${name}${side}Up`, lower: `${name}${side}Low`, foot: `${name}${side}Foot`, phase });

// ---------------------------------------------------------------- mammoth

const mammoth: Giant = (() => {
  const back: Pt[] = [[-118, -396], [-80, -404], [-30, -408], [40, -396], [120, -362], [196, -312]];
  const foreFoot = [loop(9, [[-72, -62], [-34, -64], [-26, -34], [-28, -4], [-52, -1], [-86, -2], [-92, -14], [-80, -34]], [[[-74, -20], [-76, -4]], [[-60, -22], [-60, -4]], [[-45, -22], [-43, -4]]])];
  const hindFoot = [loop(9, [[166, -58], [200, -58], [214, -30], [212, -4], [186, -1], [152, -2], [146, -14], [158, -34]], [[[162, -20], [160, -4]], [[176, -22], [176, -4]], [[191, -22], [193, -4]]])];
  return {
    id: 'mammoth',
    tone: { ramp: [0x3a2412, 0x9b7447, 0xe2c896, 0xfff4d8] },
    human: 200,
    eye: [-182, -408, 15],
    box: { l: -378, t: -530, r: 290 },
    legs: [leg('fore', 'N', 0), leg('hind', 'N', 0.25), leg('fore', 'F', 0.5), leg('hind', 'F', 0.75)],
    parts: [
      { id: 'spine', bone: 'spine', parent: null, joint: [40, -390], z: 10, shapes: column(back, { n: 15, size: [25, 27, 27, 26, 24], up: [16, 40, 62, 54, 42, 32, 24, 16], lean: 0.5 }) },
      {
        id: 'ribs', bone: 'ribs', parent: 'spine', joint: [20, -396], z: 14,
        shapes: [
          ...ribs([[-62, -388], [20, -384], [110, -350], [142, -334]], 11, [13, 14, 13, 11], [150, 196, 206, 176, 110], 15, [6, 26, 44, 52]),
          loop(8, [[-62, -226], [-30, -204], [30, -180], [84, -172], [86, -162], [28, -166], [-34, -186], [-70, -212]]),
        ],
      },
      ...chain('tail', 'tail', 'spine', [[206, -304], [244, -276], [264, -222], [268, -150], [262, -100]], { n: 13, size: [20, 17, 13, 9], up: [6, 4, 0] }, [0, 4, 8], 6),
      {
        id: 'skull', bone: 'skull', parent: 'spine', joint: [-108, -400], z: 24,
        shapes: [
          // the lower jaw behind the cheek, with its mill of a tooth
          loop(14, [[-112, -376], [-98, -350], [-104, -314], [-130, -284], [-170, -266], [-204, -264], [-220, -278], [-206, -296], [-180, -312], [-160, -334], [-146, -366]], [[[-116, -340], [-128, -312], [-150, -296]]]),
          { round: 5, stuff: 'ivory', tubes: [0, 1, 2, 3].map((i) => [[-160 - i * 9, -336 + i * 6, 11], [-165 - i * 9, -322 + i * 6, 10]] as const) },
          // high knobbed crown, hollow forehead, brow, then the long sockets of the tusks
          loop(26, [[-88, -414], [-78, -446], [-80, -480], [-86, -510], [-106, -534], [-140, -542], [-168, -530], [-180, -504], [-186, -480], [-198, -462], [-212, -448], [-216, -424], [-228, -388], [-246, -348], [-258, -314], [-250, -296], [-226, -294], [-206, -314], [-190, -338], [-160, -348], [-126, -358], [-100, -384]], [
            [[-138, -536], [-144, -516], [-136, -500], [-142, -484]],
            [[-96, -440], [-108, -432], [-112, -418]],
          ]),
          // the ridge around the hollow of the temple
          tube(5, [-200, -444, 7], [-172, -448, 9], [-146, -470, 8], [-122, -478, 7], [-104, -458, 7], [-102, -424, 6], [-112, -392, 6]),
          // cheek bone
          loop(8, [[-206, -390], [-178, -366], [-140, -362], [-110, -374], [-108, -362], [-140, -346], [-184, -348], [-216, -374]]),
          cut([[-196, -418], [-182, -428], [-166, -418], [-166, -398], [-182, -390], [-197, -400]]),
          cut([[-210, -438], [-202, -444], [-198, -434], [-206, -424]]),
          cut([[-150, -372], [-130, -378], [-118, -372], [-134, -364]]),
          tube(6, [-222, -378, 9], [-236, -342, 13], [-244, -312, 17]),
        ],
      },
      {
        id: 'tusks', bone: 'tusks', parent: 'skull', joint: [-240, -310], z: 26,
        shapes: [
          { tubes: [[[-222, -312, 20], [-230, -250, 22], [-254, -194, 20], [-292, -168, 16], [-326, -182, 10], [-338, -216, 4]]], round: 10, stuff: 'ivory' },
          { tubes: [[[-244, -308, 25], [-250, -240, 28], [-274, -178, 26], [-314, -142, 21], [-352, -152, 14], [-370, -192, 5]]], round: 14, stuff: 'ivory' },
        ],
      },
      ...legs('fore', 'forelegs', 'spine', [[-78, -300], [-44, -186], [-58, -64]], [
        [
          // shoulder blade and upper arm
          loop(10, [[-34, -400], [-4, -386], [-22, -346], [-52, -308], [-74, -286], [-94, -296], [-92, -322], [-70, -362]], [[[-28, -384], [-52, -344], [-74, -306]]]),
          long(-80, -290, -44, -190, 33, 5),
        ],
        [long(-36, -184, -46, -68, 22, -5), long(-54, -186, -62, -66, 27, 3)],
        foreFoot,
      ], 40, [46, -6]),
      ...legs('hind', 'hindlegs', 'spine', [[176, -304], [146, -176], [182, -60]], [
        [
          loop(12, [[146, -352], [184, -350], [214, -322], [222, -286], [206, -262], [186, -276], [168, -290], [146, -312]], [[[160, -338], [182, -318], [190, -292]]]),
          cut([[196, -292], [206, -296], [208, -280], [200, -276]]),
          long(176, -294, 148, -182, 34, -5),
        ],
        [long(146, -170, 176, -62, 28, 5), long(160, -166, 190, -64, 12, 2)],
        hindFoot,
      ], 38, [44, -6]),
    ],
  };
})();

// ---------------------------------------------------------------- the hunter

const rex: Giant = (() => {
  const back: Pt[] = [[-112, -390], [-66, -374], [-6, -362], [54, -356], [118, -346]];
  const teeth = (x0: number, y0: number, x1: number, y1: number, n: number, len: number, dir: 1 | -1): Shape[] =>
    Array.from({ length: n }, (_, i) => {
      const t = (i + 0.5) / n;
      const l = len * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 1.5))) * (i % 2 ? 0.78 : 1);
      const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      return ivory(3.4, [x, y, 8.5], [x + 1, y + dir * l * 0.55, 6.5], [x + 4, y + dir * l, 1]);
    });
  return {
    id: 'rex',
    tone: { ramp: [0x33170c, 0x94512c, 0xdca878, 0xfff0d8] },
    human: 118,
    eye: [-220, -444, 11],
    box: { l: -380, t: -500, r: 366 },
    legs: [leg('hind', 'N', 0), leg('hind', 'F', 0.5)],
    parts: [
      { id: 'spine', bone: 'spine', parent: null, joint: [60, -352], z: 10, shapes: column(back, { n: 12, size: [23, 25, 26, 26], up: [28, 38, 36, 30], lean: 0.2 }) },
      {
        id: 'ribs', bone: 'ribs', parent: 'spine', joint: [-30, -366], z: 14,
        shapes: [
          ...ribs([[-98, -374], [-50, -362], [14, -354], [44, -350]], 9, [10, 11, 10, 9], [104, 148, 156, 112, 70], 12, [16, 34, 44, 40]),
          // belly ribs
          ...[0, 1, 2, 3, 4].map((i) => tube(3, [-66 + i * 24, -222 + i * 3, 5], [-54 + i * 25, -208 + i * 2, 7], [-34 + i * 25, -210 + i * 2, 5])),
        ],
      },
      ...chain('tail', 'tail', 'spine', [[124, -344], [186, -350], [256, -354], [316, -338], [362, -300]], { n: 19, size: [26, 22, 17, 12, 7], up: [24, 17, 9, 3], down: [26, 18, 8, 0], lean: 0.45 }, [0, 4, 8, 12], 8),
      ...chain('neck', 'neck', 'spine', [[-108, -392], [-136, -416], [-160, -428], [-190, -428]], { n: 6, size: [25, 25, 23, 21], up: [26, 22, 18, 14], lean: 0.1 }, [0, 3], 16),
      {
        id: 'skull', bone: 'skull', parent: 'neck1', joint: [-196, -432], z: 24,
        shapes: [
          ...teeth(-362, -370, -262, -374, 12, 29, 1),
          loop(20, [[-180, -444], [-190, -476], [-216, -488], [-242, -482], [-274, -468], [-314, -456], [-350, -440], [-372, -416], [-378, -390], [-370, -368], [-342, -362], [-304, -370], [-270, -364], [-240, -372], [-216, -360], [-192, -362], [-180, -396]], [
            [[-364, -420], [-344, -410], [-334, -392], [-318, -384]],
            [[-300, -458], [-310, -444], [-304, -430], [-316, -420]],
            [[-216, -372], [-212, -394], [-220, -408]],
          ]),
          // brow and nose ridges
          loop(6, [[-198, -484], [-222, -495], [-248, -488], [-242, -474], [-218, -475]]),
          ...[0, 1, 2, 3, 4].map((i) => loop(4, [[-274 - i * 15, -466 + i * 5], [-282 - i * 15, -474 + i * 5.4], [-291 - i * 15, -464 + i * 5.4], [-282 - i * 15, -457 + i * 5]])),
          cut([[-234, -464], [-216, -468], [-208, -450], [-216, -426], [-228, -418], [-232, -440]]),
          cut([[-256, -452], [-242, -434], [-244, -400], [-264, -390], [-292, -394], [-282, -424]]),
          cut([[-306, -428], [-296, -418], [-304, -404], [-314, -414]]),
          cut([[-360, -424], [-346, -430], [-342, -418], [-354, -410]]),
          cut([[-200, -448], [-192, -438], [-192, -402], [-200, -390], [-206, -410]]),
        ],
      },
      {
        id: 'jaw', bone: 'jaw', parent: 'skull', joint: [-192, -368], z: 22,
        shapes: [
          ...teeth(-352, -336, -272, -340, 10, 21, -1),
          loop(13, [[-184, -374], [-180, -348], [-198, -322], [-236, -308], [-286, -304], [-330, -306], [-362, -318], [-372, -334], [-354, -340], [-312, -336], [-266, -340], [-226, -356], [-202, -378]], [
            [[-350, -324], [-318, -320], [-290, -324], [-262, -322]],
            [[-212, -350], [-222, -334], [-214, -322]],
          ]),
          cut([[-228, -336], [-212, -342], [-206, -330], [-222, -326]]),
        ],
      },
      {
        id: 'armN', bone: 'arms', parent: 'spine', joint: [-92, -296], z: 30,
        shapes: [
          loop(6, [[-22, -352], [-14, -342], [-52, -310], [-84, -286], [-104, -284], [-106, -300], [-82, -312], [-52, -332]]),
          long(-94, -290, -72, -246, 14, 3),
          long(-72, -246, -104, -222, 10, 2),
          tube(3, [-104, -222, 7], [-116, -216, 6], [-122, -204, 5]),
          tube(3, [-102, -220, 7], [-108, -208, 6], [-108, -196, 5]),
          ivory(2.5, [-122, -205, 6], [-127, -196, 4], [-124, -186, 1]),
          ivory(2.5, [-108, -197, 6], [-111, -186, 4], [-107, -177, 1]),
        ],
      },
      ...legs('hind', 'hindlegs', 'spine', [[84, -326], [32, -196], [104, -92]], [
        [
          loop(12, [[34, -376], [78, -388], [124, -380], [150, -356], [130, -334], [104, -324], [84, -308], [64, -322], [42, -340]], [[[56, -372], [80, -350], [84, -328]], [[118, -372], [110, -352]]]),
          // pubis with its boot, ischium
          tube(7, [66, -322, 15], [44, -276, 12], [22, -238, 13], [-2, -228, 12], [36, -224, 10]),
          tube(6, [98, -322, 13], [132, -274, 9], [152, -238, 11]),
          cut([[78, -334], [92, -334], [92, -320], [80, -320]]),
          long(84, -318, 34, -204, 34, -9),
        ],
        [long(32, -190, 98, -96, 28, 7), long(48, -196, 110, -102, 10, 3)],
        [
          long(102, -88, 66, -26, 20, -3),
          tube(5, [84, -52, 9], [98, -40, 7], [104, -28, 3]),
          tube(6, [66, -24, 15], [44, -18, 13], [22, -13, 12]),
          tube(6, [68, -20, 15], [50, -10, 13], [32, -7, 12]),
          tube(6, [72, -20, 14], [64, -9, 12], [56, -7, 11]),
          ivory(4, [22, -14, 11], [8, -11, 8], [-4, -2, 1]),
          ivory(4, [32, -8, 10], [20, -6, 7], [10, 0, 1]),
          ivory(4, [57, -8, 10], [46, -6, 7], [37, 0, 1]),
        ],
      ], 40, [40, -8]),
      {
        id: 'armF', bone: 'arms', parent: 'spine', joint: [-98, -300], z: -20, far: true,
        shapes: [long(-102, -292, -96, -248, 13, 3), long(-96, -248, -128, -232, 9, 2), tube(3, [-128, -232, 7], [-140, -224, 5], [-142, -212, 2])],
      },
    ],
  };
})();

// ---------------------------------------------------------------- the swimmer

const plesio: Giant = (() => {
  const back: Pt[] = [[-54, -326], [10, -346], [80, -340], [152, -308]];
  const fin = (x: number, y: number, len: number, a: number, w: number): Shape[] => {
    // a paddle: one stout bone, a wrist of pebbles, five rows of finger bones
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (u: number, v: number): Pt => [x + u * c - v * s, y + u * s + v * c];
    const out: Shape[] = [];
    const [k0, k1] = [at(0, 0), at(len * 0.3, 0)];
    out.push(long(k0[0], k0[1], k1[0], k1[1], w * 0.72, 0));
    for (const [u, v, r] of [[0.36, -0.24, 0.24], [0.37, 0.12, 0.26], [0.36, 0.44, 0.2], [0.44, -0.12, 0.2], [0.445, 0.18, 0.21], [0.44, 0.46, 0.17]] as const) {
      const p = at(len * u, w * v);
      out.push(loop(w * 0.12, [0, 1, 2, 3, 4, 5].map((i) => [p[0] + Math.cos(i * 1.047 + u * 9) * w * r, p[1] + Math.sin(i * 1.047 + u * 9) * w * r * 0.86] as const)));
    }
    [-0.34, -0.1, 0.14, 0.36, 0.54].forEach((v, row) => {
      const n = [6, 8, 8, 7, 5][row]!;
      for (let i = 0; i < n; i++) {
        const t0 = 0.5 + (i * 0.5) / 8;
        const t1 = t0 + 0.05;
        const sweep = (t: number): number => w * (v * (1 - (t - 0.5) * 1.25) + (t - 0.5) ** 2 * 1.5);
        const [p, q] = [at(len * t0, sweep(t0)), at(len * t1, sweep(t1))];
        const ww = w * (0.2 - (t0 - 0.5) * 0.22);
        out.push({ round: ww * 0.4, tubes: [[[p[0], p[1], ww], [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, ww * 0.62], [q[0], q[1], ww * 0.94]]] });
      }
    });
    return out;
  };
  return {
    id: 'plesio',
    tone: { ramp: [0x1f2320, 0x6f6f5c, 0xc6c1a2, 0xfbf8e4] },
    human: 104,
    eye: [-300, -469, 7],
    box: { l: -350, t: -500, r: 340 },
    legs: [],
    wires: [[-70, -340], [60, -352], [-226, -430]],
    parts: [
      {
        id: 'spine', bone: 'spine', parent: null, joint: [50, -336], z: 10,
        shapes: [
          ...column(back, { n: 14, size: [19, 21, 21, 19], up: [18, 26, 24, 16], lean: 0.2 }),
        ],
      },
      {
        id: 'ribs', bone: 'ribs', parent: 'spine', joint: [40, -326], z: 14,
        shapes: [
          // the shoulder plate, the pelvic plate and the basket of belly ribs between them
          loop(10, [[-62, -262], [-20, -256], [2, -232], [-10, -206], [-44, -206], [-70, -226]], [[[-40, -252], [-30, -230], [-36, -212]]]),
          loop(9, [[92, -258], [128, -262], [146, -244], [132, -220], [100, -216], [84, -234]], [[[112, -254], [116, -236], [108, -222]]]),
          ...[0, 1, 2, 3].map((i) => tube(3.4, [6 + i * 21, -210 + i, 6], [16 + i * 21, -200 + i, 9], [30 + i * 21, -202 + i, 6])),
          ...ribs([[-40, -322], [10, -334], [80, -328], [132, -308]], 11, [9, 10, 10, 8], [90, 124, 130, 118, 78], 12, [-6, 8, 16, 14]),
        ],
      },
      ...chain('tail', 'tail', 'spine', [[154, -306], [206, -286], [264, -276], [330, -286]], { n: 16, size: [19, 16, 12, 7], up: [15, 10, 5], down: [14, 8, 0], lean: 0.4 }, [0, 4, 8, 12], 8),
      ...chain('neck', 'neck', 'spine', [[-58, -324], [-112, -316], [-164, -336], [-204, -382], [-236, -430], [-276, -458]], { n: 22, size: [20, 18, 16, 13], up: [15, 13, 10, 8], down: [6, 6, 4], lean: 0.15 }, [0, 4, 8, 12, 16, 19], 12),
      {
        id: 'skull', bone: 'skull', parent: 'neck5', joint: [-278, -460], z: 24,
        shapes: [
          ...Array.from({ length: 8 }, (_, i) => ivory(2, [-296 - i * 6.4, -446 + i * 0.6, 4.4], [-300 - i * 6.6, -437 + i * 0.6, 3], [-304 - i * 6.8, -430 + (i % 2) * 3, 0.8])),
          ...Array.from({ length: 7 }, (_, i) => ivory(2, [-300 - i * 6.4, -430 + i * 0.4, 4.2], [-304 - i * 6.4, -438 + i * 0.4, 2.6], [-308 - i * 6.4, -444 + (i % 2) * 3, 0.8])),
          loop(8, [[-276, -452], [-272, -440], [-288, -428], [-318, -422], [-346, -422], [-354, -428], [-344, -434], [-312, -436], [-290, -444]], [[[-336, -428], [-314, -429]]]),
          loop(11, [[-270, -468], [-284, -482], [-304, -484], [-326, -472], [-350, -456], [-356, -446], [-342, -442], [-312, -444], [-288, -446], [-270, -452]], [[[-338, -452], [-324, -458], [-312, -470]]]),
          cut([[-306, -474], [-296, -478], [-290, -468], [-300, -460], [-310, -464]]),
          cut([[-286, -472], [-278, -466], [-280, -456], [-288, -460]]),
          cut([[-326, -462], [-320, -464], [-318, -458], [-324, -456]]),
        ],
      },
      { id: 'finFN', bone: 'frontFins', parent: 'spine', joint: [-34, -238], z: 34, shapes: fin(-34, -238, 214, 2.02, 58) },
      { id: 'finFF', bone: 'frontFins', parent: 'spine', joint: [-20, -252], z: -30, far: true, shapes: fin(-22, -256, 190, 2.62, 48) },
      { id: 'finBN', bone: 'backFins', parent: 'spine', joint: [116, -236], z: 32, shapes: fin(116, -236, 200, 1.02, 54) },
      { id: 'finBF', bone: 'backFins', parent: 'spine', joint: [128, -250], z: -32, far: true, shapes: fin(128, -252, 170, 0.5, 44) },
    ],
  };
})();

// ---------------------------------------------------------------- the long neck

const longneck: Giant = (() => {
  const back: Pt[] = [[-42, -346], [16, -354], [80, -338], [142, -300]];
  const neck: Pt[] = [[-46, -348], [-90, -376], [-126, -424], [-150, -484], [-176, -536], [-214, -560]];
  const n: Column = { n: 17, size: [27, 25, 21, 17], up: [18, 14, 10, 8], down: [10, 8, 5], lean: 0.1 };
  const cuts = [0, 3, 6, 9, 12, 15];
  const all = chain('neck', 'neckLow', 'spine', neck, n, cuts, 18);
  return {
    id: 'longneck',
    tone: { ramp: [0x3a2008, 0xa06a28, 0xe8c07a, 0xfff3cf] },
    human: 80,
    eye: [-231, -568, 6],
    box: { l: -300, t: -600, r: 340 },
    legs: [leg('fore', 'N', 0), leg('hind', 'N', 0.25), leg('fore', 'F', 0.5), leg('hind', 'F', 0.75)],
    parts: [
      { id: 'spine', bone: 'spine', parent: null, joint: [50, -340], z: 10, shapes: column(back, { n: 10, size: [29, 29, 27, 25], up: [24, 30, 26, 18], lean: 0.2 }) },
      {
        id: 'ribs', bone: 'ribs', parent: 'spine', joint: [40, -336], z: 14,
        shapes: ribs([[-26, -332], [20, -336], [70, -324], [106, -306]], 9, [12, 13, 12, 10], [128, 164, 168, 142, 96], 14, [2, 20, 30, 32]),
      },
      ...chain('tail', 'tail', 'spine', [[146, -296], [194, -260], [236, -202], [278, -146], [336, -120]], { n: 20, size: [25, 20, 15, 11, 7], up: [16, 11, 6, 2], down: [16, 11, 5, 0], lean: 0.4 }, [0, 4, 8, 12, 16], 8),
      ...all.map((p, i): Part => (i >= 3 ? { ...p, bone: 'neck' } : p)),
      {
        id: 'skull', bone: 'skull', parent: 'neck5', joint: [-218, -562], z: 26,
        shapes: [
          ...Array.from({ length: 7 }, (_, i) => ivory(2, [-252 - i * 5.4, -536 + i * 1.2, 5], [-253 - i * 5.6, -528 + i * 1.2, 4], [-254 - i * 5.6, -522 + i * 1.2, 1.6])),
          loop(8, [[-216, -552], [-212, -538], [-228, -526], [-256, -516], [-284, -512], [-292, -520], [-280, -526], [-250, -534], [-232, -546]]),
          // the high arched nose
          loop(12, [[-208, -566], [-216, -582], [-232, -588], [-244, -602], [-258, -600], [-264, -582], [-276, -562], [-294, -546], [-296, -534], [-278, -530], [-250, -540], [-226, -546], [-210, -552]], [[[-276, -546], [-262, -552], [-256, -566]]]),
          cut([[-236, -578], [-226, -578], [-222, -566], [-232, -558], [-240, -566]]),
          cut([[-256, -592], [-248, -592], [-244, -580], [-252, -574], [-258, -580]]),
          cut([[-264, -564], [-254, -566], [-252, -554], [-262, -550]]),
        ],
      },
      ...legs('fore', 'forelegs', 'spine', [[-22, -262], [6, -154], [-4, -48]], [
        [
          loop(9, [[18, -352], [36, -338], [16, -302], [-10, -266], [-28, -246], [-44, -254], [-38, -280], [-10, -316]], [[[20, -336], [-6, -296], [-26, -262]]]),
          long(-24, -252, 6, -158, 30, 4),
        ],
        [long(12, -150, 2, -52, 18, -4), long(-2, -152, -8, -50, 22, 3)],
        [loop(8, [[-14, -50], [10, -50], [18, -26], [16, -3], [-4, 0], [-28, -2], [-32, -12], [-22, -28]], [[[-18, -18], [-19, -3]], [[-7, -20], [-7, -3]], [[5, -20], [6, -3]]])],
      ], 40, [34, -6]),
      ...legs('hind', 'hindlegs', 'spine', [[128, -274], [108, -156], [134, -46]], [
        [
          loop(11, [[92, -324], [126, -332], [160, -312], [166, -284], [146, -264], [122, -256], [104, -276], [92, -300]], [[[112, -318], [128, -296], [128, -276]]]),
          tube(6, [120, -266, 13], [98, -236, 10], [86, -222, 11]),
          tube(6, [146, -270, 12], [168, -238, 9], [180, -220, 10]),
          long(128, -264, 108, -162, 31, -4),
        ],
        [long(108, -150, 130, -50, 25, 4), long(121, -148, 142, -52, 11, 2)],
        [loop(8, [[122, -46], [148, -46], [160, -24], [158, -3], [138, 0], [108, -2], [102, -12], [114, -28]], [[[116, -18], [115, -3]], [[129, -20], [129, -3]], [[142, -20], [144, -3]]])],
      ], 38, [36, -6]),
    ],
  };
})();

// ---------------------------------------------------------------- the flyer

const flyer: Giant = (() => {
  const wing = (s: 1 | -1, id: string, bone: BoneId, z: number): Part[] => {
    const X = (x: number): number => 20 + s * x;
    const w = (list: readonly Node[]): Shape => ({ tubes: [list.map(([x, y, q]) => [X(x), y, q] as const)], round: list[0]![2] * 0.46 });
    const bar = (x0: number, y0: number, x1: number, y1: number, t: number, bow = 0): Shape => long(X(x0), y0, X(x1), y1, t, bow * s);
    return [
      {
        id: `${id}Up`, bone, parent: 'chest', joint: [X(24), -378], z,
        shapes: [bar(22, -378, 74, -424, 27, -3), bar(76, -418, 140, -462, 16, 2), bar(74, -428, 140, -474, 21, -2)],
      },
      {
        id: `${id}Low`, bone, parent: `${id}Up`, joint: [X(142), -468], z: z + 0.1,
        shapes: [
          loop(7, [[X(132), -480], [X(152), -482], [X(160), -466], [X(148), -454], [X(132), -458]]),
          bar(152, -468, 200, -448, 18, 0),
          // the three small fingers
          ...[0, 1, 2].map((i) => w([[198 - i * 4, -454, 8], [204 - i * 11, -478 - i * 3, 6.5], [198 - i * 15, -494 - i * 2, 6.5]])),
          ...[0, 1, 2].map((i): Shape => ({ tubes: [[[X(198 - i * 15), -494 - i * 2, 6.5], [X(191 - i * 15), -506 - i * 2, 4.5], [X(181 - i * 15), -508 - i * 2, 1]]], round: 2, stuff: 'ivory' })),
          bar(204, -444, 266, -386, 18, 4),
        ],
      },
      { id: `${id}Tip`, bone, parent: `${id}Low`, joint: [X(268), -382], z: z + 0.2, shapes: [bar(269, -380, 312, -300, 15, 4), bar(314, -296, 332, -208, 12, 4), w([[333, -204, 10.5], [335, -160, 6.5], [330, -112, 5], [318, -70, 2]])] },
    ];
  };
  return {
    id: 'flyer',
    tone: { ramp: [0x3a1d18, 0x9d6a58, 0xe6c3ac, 0xfff3e6] },
    human: 150,
    eye: [-52, -461, 7],
    box: { l: -330, t: -536, r: 366 },
    legs: [],
    wires: [[20, -396], [-154, -466], [196, -466]],
    parts: [
      {
        id: 'chest', bone: 'chest', parent: null, joint: [20, -360], z: 10,
        shapes: [
          ...column([[20, -396], [22, -340], [26, -284], [30, -246]], { n: 9, size: [19, 19, 17, 14], up: [0], lean: 0 }),
          // ribs to both sides, then the keeled breastbone over them
          ...[0, 1, 2, 3, 4, 5].flatMap((i) => ([1, -1] as const).map((s) => tube(3.5, [22 + i * 0.8, -372 + i * 19, 8], [22 + s * (30 - i * 1.5), -372 + i * 19, 8], [22 + s * (40 - i * 3), -354 + i * 19, 7], [22 + s * (24 - i * 2.4), -334 + i * 18, 4]))),
          loop(11, [[-8, -378], [20, -386], [48, -378], [52, -344], [38, -310], [22, -294], [6, -310], [-10, -344]], [[[20, -374], [21, -340], [22, -304]], [[-2, -360], [12, -350]], [[44, -360], [30, -350]]]),
          // collar and hips
          tube(5, [-12, -374, 11], [4, -388, 10], [20, -390, 11], [36, -388, 10], [52, -374, 11]),
          loop(8, [[10, -262], [30, -270], [50, -262], [54, -240], [44, -226], [30, -232], [18, -226], [6, -240]]),
          cut([[18, -250], [25, -252], [24, -240], [17, -240]]),
          cut([[37, -252], [44, -250], [44, -240], [37, -240]]),
        ],
      },
      ...wing(1, 'wingN', 'wing', 20),
      ...wing(-1, 'wingF', 'wingFar', 19),
      ...(['N', 'F'] as const).map((q, i): Part => {
        const s = i ? -1 : 1;
        const X = (x: number): number => 30 + s * x;
        return {
          id: `leg${q}`, bone: 'legs', parent: 'chest', joint: [X(14), -236], z: 6,
          shapes: [
            long(X(14), -236, X(40), -186, 13, 2 * s),
            long(X(40), -182, X(46), -118, 11, -2 * s),
            ...[-9, -3, 3, 9].map((d) => tube(2.4, [X(46 + d * 0.4), -114, 6], [X(46 + d), -92, 4], [X(46 + d * 1.5), -74, 4.4])),
            ...[-9, -3, 3, 9].map((d) => ivory(2, [X(46 + d * 1.5), -74, 4.6], [X(46 + d * 1.6), -66, 3], [X(48 + d * 1.6), -60, 0.8])),
          ],
        };
      }),
      ...chain('neck', 'neck', 'chest', [[18, -400], [6, -424], [-14, -444], [-38, -450]], { n: 6, size: [19, 18, 16], up: [7], lean: 0 }, [0, 3], 30),
      {
        id: 'skull', bone: 'skull', parent: 'neck1', joint: [-40, -450], z: 34,
        shapes: [
          loop(7, [[-38, -442], [-40, -430], [-70, -420], [-130, -404], [-188, -388], [-196, -390], [-188, -397], [-130, -418], [-74, -438], [-52, -448]], [[[-164, -397], [-120, -409], [-84, -420]]]),
          loop(12, [[-26, -458], [-34, -474], [-52, -482], [-74, -478], [-104, -462], [-150, -436], [-196, -404], [-204, -394], [-188, -398], [-136, -420], [-84, -440], [-50, -446], [-30, -444]], [[[-166, -420], [-130, -438], [-104, -450]], [[-52, -478], [-60, -466]]]),
          cut([[-58, -468], [-46, -470], [-42, -458], [-52, -452], [-62, -458]]),
          cut([[-106, -452], [-76, -466], [-70, -458], [-88, -446], [-110, -442]]),
        ],
      },
      {
        id: 'crest', bone: 'crest', parent: 'skull', joint: [-46, -474], z: 33,
        shapes: [loop(9, [[-66, -472], [-54, -490], [-18, -506], [30, -524], [64, -532], [62, -524], [32, -502], [-2, -478], [-30, -462], [-48, -462]], [[[-44, -480], [-8, -496], [28, -512]], [[-30, -470], [0, -486]]])],
      },
    ],
  };
})();

// ---------------------------------------------------------------- the thing from the rift

const serpent: Giant = (() => {
  const T: Tone = { ramp: [0x1c0f0c, 0x5a4034, 0xa58a70, 0xf2dcbc], vein: 0xffa62e };
  const low: Pt[] = [[-42, -164], [28, -112], [70, -66], [44, -28], [-40, -22], [-140, -26], [-206, -46]];
  const tail: Pt[] = [[-212, -48], [-250, -84], [-244, -132], [-200, -152], [-140, -140]];
  const rise: Pt[] = [[-44, -166], [-86, -214], [-94, -272], [-62, -330], [-24, -384], [-22, -434], [-52, -470], [-92, -482]];
  // spines out of its back, all along
  const thorn = (line: readonly Pt[], n: number, len: readonly number[], w: number, sideways: 1 | -1): Shape[] =>
    along(line, n).map((v) => {
      const l = mix(len, v.t);
      const a = v.a - (Math.PI / 2) * sideways;
      const [c, s] = [Math.cos(a - 0.3 * sideways), Math.sin(a - 0.3 * sideways)];
      return tube(w * 0.4, [v.x, v.y, w], [v.x + c * l * 0.6, v.y + s * l * 0.6, w * 0.6], [v.x + c * l + Math.cos(v.a) * l * 0.2, v.y + s * l + Math.sin(v.a) * l * 0.2, 1.4]);
    });
  const hood = (from: number, to: number): Shape[] =>
    along(rise, 16).slice(from, to).flatMap((v, i) => {
      const k = from + i;
      const l = [34, 44, 56, 68, 80, 90, 96, 96, 88, 74, 56, 40, 28, 20, 14, 10][k]!;
      return ([1, -1] as const).map((s) => {
        const a = v.a + (Math.PI / 2) * s;
        const [c, q] = [Math.cos(a), Math.sin(a)];
        const [bx, by] = [Math.cos(v.a), Math.sin(v.a)];
        return tube(4.4, [v.x + c * 6, v.y + q * 6, 11], [v.x + c * l * 0.5 + bx * l * 0.12, v.y + q * l * 0.5 + by * l * 0.12, 10], [v.x + c * l * 0.92 - bx * l * 0.1, v.y + q * l * 0.92 - by * l * 0.1, 8], [v.x + c * l - bx * l * 0.5, v.y + q * l - by * l * 0.5, 2]);
      });
    });
  const cracked = (list: Shape[], every: number): Shape[] =>
    list.map((s, i) => {
      const l = s.loops?.[0];
      if (!l || i % every) return s;
      const c = l.reduce(([a, b], [x, y]) => [a + x / l.length, b + y / l.length] as const, [0, 0] as readonly [number, number]);
      const [p, q] = [l[0]!, l[3]!];
      return { ...s, lines: [[[c[0] + (p[0] - c[0]) * 0.7, c[1] + (p[1] - c[1]) * 0.7], c, [c[0] + (q[0] - c[0]) * 0.6, c[1] + (q[1] - c[1]) * 0.6 + 3]]] };
    });
  const spine: Column = { n: 16, size: [28, 28, 27, 25, 22, 19], up: [0], lean: 0 };
  const col = (from: number, to?: number): Shape[] => cracked(column(rise, spine, from, to), 2);
  const p = along(rise, 16);
  const J = (i: number): Pt => [p[i]!.x, p[i]!.y];
  const arm = (dx: number, dy: number): Shape[] =>
    shift([
      long(-60, -330, -128, -300, 19, 5),
      long(-130, -298, -176, -346, 15, -4),
      ...[[-206, -366], [-196, -384], [-178, -388], [-158, -376]].map(([x, y]) => tube(3.4, [-176, -348, 9], [(x! - 176) / 2 - 3, (y! - 348) / 2 - 3, 7], [x!, y!, 7])),
      ...[[-206, -366, -224, -366], [-196, -384, -208, -400], [-178, -388, -180, -408], [-158, -376, -150, -394]].map(([x, y, a, b]) => ivory(3, [x!, y!, 7], [(x! + a!) / 2 - 2, (y! + b!) / 2, 5], [a!, b!, 1])),
    ], dx, dy);
  return {
    id: 'serpent',
    tone: T,
    human: 66,
    eye: [-150, -508, 9],
    box: { l: -300, t: -610, r: 300 },
    legs: [],
    parts: [
      { id: 'coil', bone: 'coil', parent: null, joint: [-30, -140], z: 8, shapes: [...thorn(low, 13, [30, 34, 30, 26], 13, -1), ...cracked(column(low, { n: 15, size: [30, 32, 31, 27], up: [0], lean: 0 }), 3)] },
      ...chain('tail', 'tail', 'coil', tail, { n: 13, size: [25, 20, 15, 10], up: [16, 12, 8, 4], lean: 0.3 }, [0, 4, 8], 6),
      { id: 'rise0', bone: 'ribs', parent: 'coil', joint: J(0), z: 20, shapes: [...hood(0, 3), ...col(0, 3)] },
      { id: 'rise1', bone: 'ribs', parent: 'rise0', joint: J(3), z: 20.1, shapes: [...hood(3, 6), ...col(3, 6)] },
      { id: 'rise2', bone: 'ribs', parent: 'rise1', joint: J(6), z: 20.2, shapes: [...hood(6, 9), ...col(6, 9)] },
      { id: 'rise3', bone: 'neck', parent: 'rise2', joint: J(9), z: 20.3, shapes: [...hood(9, 12), ...col(9, 12)] },
      { id: 'rise4', bone: 'neck', parent: 'rise3', joint: J(12), z: 20.4, shapes: [...hood(12, 14), ...col(12, 14)] },
      { id: 'rise5', bone: 'neck', parent: 'rise4', joint: J(14), z: 20.5, shapes: [...hood(14, 16), ...col(14, 16)] },
      {
        id: 'core', bone: 'core', parent: 'rise1', joint: [-84, -300], z: 26,
        shapes: [
          loop(8, [[-118, -290], [-104, -326], [-74, -336], [-48, -318], [-46, -284], [-68, -260], [-100, -264]]),
          { loops: [[[-106, -292], [-96, -316], [-74, -324], [-56, -312], [-56, -286], [-72, -270], [-96, -274]]], round: 20, stuff: 'core' },
          tube(3, [-112, -278, 7], [-84, -298, 6], [-50, -306, 7]),
          tube(3, [-98, -326, 7], [-82, -298, 6], [-72, -264, 7]),
        ],
      },
      { id: 'armN', bone: 'arms', parent: 'rise2', joint: [-60, -330], z: 30, shapes: arm(0, 0) },
      { id: 'armF', bone: 'arms', parent: 'rise2', joint: [-20, -346], z: 2, far: true, shapes: shift(arm(0, 0), 0, 0).map((s) => mirror(s, -40, -14)) },
      {
        id: 'skull', bone: 'skull', parent: 'rise5', joint: [-96, -484], z: 34,
        shapes: [
          ...[0, 1, 2, 3, 4, 5].map((i) => ivory(3, [-158 - i * 13, -466 + i * 6, 9], [-162 - i * 13, -452 + i * 6, 6], [-160 - i * 13, -438 + i * 5 + (i % 2) * 5, 1])),
          loop(18, [[-84, -484], [-88, -516], [-112, -540], [-146, -544], [-176, -526], [-206, -498], [-240, -468], [-252, -444], [-240, -432], [-206, -440], [-168, -458], [-138, -460], [-112, -452], [-90, -462]], [
            [[-126, -538], [-134, -520], [-124, -506], [-130, -490]],
            [[-228, -462], [-206, -472], [-192, -488]],
            [[-104, -474], [-120, -478], [-132, -470]],
          ]),
          // three eyes in a row
          cut([[-162, -516], [-148, -522], [-138, -510], [-146, -494], [-160, -496]]),
          cut([[-186, -500], [-174, -506], [-168, -494], [-176, -484], [-188, -488]]),
          cut([[-206, -482], [-198, -486], [-194, -478], [-200, -470], [-208, -472]]),
          cut([[-238, -450], [-230, -454], [-228, -446], [-236, -442]]),
        ],
      },
      {
        id: 'crown', bone: 'crown', parent: 'skull', joint: [-112, -534], z: 32,
        shapes: [
          tube(6, [-92, -508, 18], [-56, -532, 14], [-24, -566, 10], [-14, -604, 2]),
          tube(6, [-104, -526, 18], [-82, -560, 14], [-66, -598, 8], [-70, -628, 2]),
          tube(6, [-122, -536, 17], [-116, -572, 13], [-118, -608, 8], [-134, -634, 2]),
          tube(5, [-146, -538, 14], [-152, -566, 10], [-166, -592, 6], [-184, -606, 1.6]),
          tube(5, [-168, -528, 11], [-182, -548, 8], [-200, -562, 1.6]),
          loop(7, [[-84, -498], [-94, -522], [-118, -540], [-150, -544], [-176, -532], [-170, -524], [-146, -532], [-120, -526], [-102, -510], [-96, -494]]),
        ],
      },
      {
        id: 'jaw', bone: 'jaw', parent: 'skull', joint: [-106, -460], z: 31,
        shapes: [
          ...[0, 1, 2, 3, 4].map((i) => ivory(3, [-160 - i * 13, -424 + i * 4, 8], [-164 - i * 13, -436 + i * 4, 5], [-162 - i * 13, -446 + i * 5, 1])),
          loop(10, [[-96, -470], [-90, -448], [-110, -428], [-150, -414], [-196, -402], [-230, -400], [-240, -408], [-226, -416], [-188, -420], [-146, -434], [-120, -452]], [[[-212, -408], [-180, -412], [-150, -422]]]),
        ],
      },
    ],
  };

  function mirror(s: Shape, axis: number, dy: number): Shape {
    const m = (x: number): number => axis * 2 - x - 40;
    return {
      ...s,
      ...(s.tubes ? { tubes: s.tubes.map((t) => t.map(([x, y, w]) => [m(x), y + dy, w] as const)) } : {}),
      ...(s.loops ? { loops: s.loops.map((t) => t.map(([x, y]) => [m(x), y + dy] as const)) } : {}),
      ...(s.lines ? { lines: s.lines.map((t) => t.map(([x, y]) => [m(x), y + dy] as const)) } : {}),
    };
  }
})();

export const GIANTS: Readonly<Record<SkeletonId, Giant>> = { mammoth, rex, plesio, longneck, flyer, serpent };
