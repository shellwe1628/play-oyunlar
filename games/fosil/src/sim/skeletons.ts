/**
 * Skeletons (pure): six giants whose bones lie in the layers. What exists, where, how a bone is
 * found and what a finished skeleton is worth. Drawing lives in art/giants.ts and fx/Skeleton.ts.
 *
 * Honesty: a bone's chance is one flat number, printed wherever bones are mentioned. While a bone
 * trace is in the ground every block that breaks while you play has a 1 in BONES.odds chance of a
 * bone; luck does not touch it. Only bones still missing can come up (each missing one equally
 * likely), so no bone is ever a duplicate. After a bone the next trace needs `gap` seconds of play,
 * and the time left is shown. Nothing of this can be bought, and time away finds no bones.
 */
import { at } from './data';

export type SkeletonId = 'mammoth' | 'rex' | 'plesio' | 'longneck' | 'flyer' | 'serpent';
export type BoneId =
  | 'skull' | 'jaw' | 'tusks' | 'crest' | 'crown' | 'neck' | 'neckLow' | 'spine' | 'ribs' | 'chest' | 'core'
  | 'arms' | 'forelegs' | 'hindlegs' | 'legs' | 'frontFins' | 'backFins' | 'wing' | 'wingFar' | 'coil' | 'tail';

/**
 * What a finished skeleton gives, for good. `luck` is a factor; the rest is added: `away` to the
 * share of its speed the assistant keeps while you are away, `rush` (seconds) to a Dig Rush, `cap`
 * (seconds) to the time away that counts, `sharp` to the damage factor of a weak-spot hit; `again`
 * (seconds) is taken off the wait between two rushes. None of them shortens the climb by itself, so the first run
 * is as long as ever (tests/unit/skeletons-pacing.test.ts); luck comes from the last one.
 */
export type GiantBonusKind = 'away' | 'rush' | 'cap' | 'sharp' | 'again' | 'luck';

export interface SkeletonDef {
  id: SkeletonId;
  /** Layers its bones lie in. Every layer belongs to exactly one skeleton. */
  layers: readonly number[];
  /** In the order they are listed on the shelf. */
  bones: readonly BoneId[];
  /** Seconds of play from one bone to the next trace. */
  gap: number;
  bonus: { kind: GiantBonusKind; value: number };
}

export const BONES = {
  /** With a trace in the ground: 1 in N blocks holds a bone. */
  odds: 12,
  /** A new dig: seconds of play already counted towards the first trace. */
  headStart: 60,
} as const;

export const SKELETONS: readonly SkeletonDef[] = [
  { id: 'mammoth', layers: [0, 1], bones: ['skull', 'tusks', 'spine', 'ribs', 'forelegs', 'hindlegs', 'tail'], gap: 150, bonus: { kind: 'away', value: 0.1 } },
  { id: 'rex', layers: [2], bones: ['skull', 'jaw', 'neck', 'spine', 'ribs', 'arms', 'hindlegs', 'tail'], gap: 240, bonus: { kind: 'rush', value: 10 } },
  { id: 'plesio', layers: [3, 9, 10], bones: ['skull', 'neck', 'spine', 'ribs', 'frontFins', 'backFins', 'tail'], gap: 360, bonus: { kind: 'cap', value: 20 * 60 } },
  { id: 'longneck', layers: [4, 5], bones: ['skull', 'neck', 'neckLow', 'spine', 'ribs', 'forelegs', 'hindlegs', 'tail'], gap: 420, bonus: { kind: 'sharp', value: 1 } },
  { id: 'flyer', layers: [6, 7, 8], bones: ['skull', 'crest', 'neck', 'chest', 'wing', 'wingFar', 'legs'], gap: 480, bonus: { kind: 'again', value: 30 * 60 } },
  { id: 'serpent', layers: [11, 12], bones: ['skull', 'crown', 'jaw', 'neck', 'core', 'ribs', 'arms', 'coil', 'tail'], gap: 600, bonus: { kind: 'luck', value: 1.1 } },
];

export const SKELETON_BY_ID: ReadonlyMap<SkeletonId, SkeletonDef> = new Map(SKELETONS.map((s) => [s.id, s]));
export const BONE_TOTAL = SKELETONS.reduce((n, s) => n + s.bones.length, 0);

/** The skeleton whose bones lie in `layer`. */
export function skeletonOf(layer: number): SkeletonDef {
  const s = SKELETONS.find((k) => k.layers.includes(layer));
  if (!s) throw new RangeError(`no skeleton in layer ${layer}`);
  return s;
}

export interface GiantSave {
  bones: BoneId[];
  placed: BoneId[];
  /** Its coming alive has been shown. */
  awake: boolean;
}

export interface BoneSave {
  /** Seconds of play since the last bone. */
  since: number;
  giants: Partial<Record<SkeletonId, GiantSave>>;
  /** State of the bone rng stream; 0 = not seeded yet. */
  rng: number;
}

/** Longer than any gap: a trace is waiting. */
export const TRACE_FULL = Math.max(...SKELETONS.map((s) => s.gap));

export const defaultBones = (): BoneSave => ({ since: BONES.headStart, giants: {}, rng: 0 });

export function sanitizeBones(raw: Partial<BoneSave> | undefined): BoneSave {
  const d = defaultBones();
  if (!raw || typeof raw !== 'object') return d;
  if (typeof raw.since === 'number' && Number.isFinite(raw.since)) d.since = Math.min(TRACE_FULL, Math.max(0, raw.since));
  if (typeof raw.rng === 'number' && Number.isInteger(raw.rng)) d.rng = raw.rng >>> 0;
  for (const s of SKELETONS) {
    const g = raw.giants?.[s.id];
    if (!g || typeof g !== 'object') continue;
    // (in the order they were found, each once)
    const has = (list: unknown): BoneId[] => (Array.isArray(list) ? [...new Set(list as BoneId[])].filter((b) => s.bones.includes(b)) : []);
    const placed = has(g.placed);
    // a placed bone was found, whatever a damaged list says
    const bones = [...new Set([...has(g.bones), ...placed])];
    if (bones.length) d.giants[s.id] = { bones, placed, awake: g.awake === true && placed.length === s.bones.length };
  }
  return d;
}

export const bonesFound = (b: BoneSave, id: SkeletonId): readonly BoneId[] => b.giants[id]?.bones ?? [];
export const bonesPlaced = (b: BoneSave, id: SkeletonId): readonly BoneId[] => b.giants[id]?.placed ?? [];
/** Found and not yet put in place. */
export const bonesLoose = (b: BoneSave, id: SkeletonId): BoneId[] => bonesFound(b, id).filter((x) => !bonesPlaced(b, id).includes(x));
export const bonesMissing = (b: BoneSave, id: SkeletonId): BoneId[] => {
  const got = bonesFound(b, id);
  return (SKELETON_BY_ID.get(id)?.bones ?? []).filter((x) => !got.includes(x));
};
export const skeletonDone = (b: BoneSave, id: SkeletonId): boolean => bonesPlaced(b, id).length === SKELETON_BY_ID.get(id)?.bones.length;

/** The finished skeletons' bonuses of one kind together: a product for luck, a sum for the rest. */
export function giantBonus(b: BoneSave, kind: GiantBonusKind): number {
  const factor = kind === 'luck';
  let v = factor ? 1 : 0;
  for (const s of SKELETONS) if (s.bonus.kind === kind && skeletonDone(b, s.id)) v = factor ? v * s.bonus.value : v + s.bonus.value;
  return v;
}

export interface BoneFind {
  skeleton: SkeletonId;
  bone: BoneId;
  /** Bones of this skeleton found now, this one included, of `total`. */
  found: number;
  total: number;
}

/** Whether the ground of `layer` holds a trace now: a bone is missing and the wait is over. */
export function traceIn(b: BoneSave, layer: number): boolean {
  const s = skeletonOf(layer);
  return b.since >= s.gap && bonesMissing(b, s.id).length > 0;
}

/** One broken block on `layer`. Draws from `rng` only while a trace is in the ground. */
export function rollBone(b: BoneSave, layer: number, rng: { int(min: number, max: number): number }): BoneFind | null {
  if (!traceIn(b, layer)) return null;
  if (rng.int(1, BONES.odds) !== 1) return null;
  const s = skeletonOf(layer);
  const missing = bonesMissing(b, s.id);
  const bone = at(missing, rng.int(0, missing.length - 1));
  const g = (b.giants[s.id] ??= { bones: [], placed: [], awake: false });
  g.bones.push(bone);
  b.since = 0;
  return { skeleton: s.id, bone, found: g.bones.length, total: s.bones.length };
}

/** Put a found bone in its place. Null when it is not there to place; else whether it was the last. */
export function placeBone(b: BoneSave, id: SkeletonId, bone: BoneId): { done: boolean } | null {
  if (!bonesLoose(b, id).includes(bone)) return null;
  b.giants[id]?.placed.push(bone);
  return { done: skeletonDone(b, id) };
}
