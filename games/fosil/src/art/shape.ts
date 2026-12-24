/**
 * The outline of a bone as data: points, tubes and loops (pure). Carving them is art/carve.ts.
 */
export type Pt = readonly [x: number, y: number];
/** A point of a tube with its thickness. */
export type Node = readonly [x: number, y: number, w: number];

export interface Shape {
  tubes?: readonly (readonly Node[])[];
  loops?: readonly (readonly Pt[])[];
  /** How far in from the edge the surface keeps rising, px. */
  round: number;
  /** Cut out of what lies below: an eye socket, a window in the skull. */
  cut?: true;
  /** Fine lines carved into it: sutures, cracks. */
  lines?: readonly (readonly Pt[])[];
  /** Teeth, tusks, claws (ivory) or the living core (amber). */
  stuff?: 'ivory' | 'core';
}

/** The four stops a bone is lit through, dark to bright, and the glow in its cracks (if any). */
export interface Tone {
  ramp: readonly [number, number, number, number];
  vein?: number;
}

/** Catmull-Rom through the points, `n` steps between two of them. */
export function smooth<T extends readonly number[]>(p: readonly T[], n = 6, closed = false): number[][] {
  const out: number[][] = [];
  const get = (i: number): T => (closed ? p[(i + p.length) % p.length]! : p[Math.max(0, Math.min(p.length - 1, i))]!);
  const last = closed ? p.length : p.length - 1;
  for (let i = 0; i < last; i++) {
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(b.map((_, j) => 0.5 * (2 * b[j]! + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * t * t + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * t * t * t)));
    }
  }
  if (!closed) out.push([...get(p.length - 1)]);
  return out;
}
