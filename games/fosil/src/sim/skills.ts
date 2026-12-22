/**
 * The skill tree (pure): permanent choices bought with fossil cores. Three branches of five nodes;
 * a node opens once the one above it has a level.
 *
 * Cores are never sold and never rolled for. What you have earned follows from the museum itself
 * (`coresEarned`): every species, set, rank and expedition is worth a fixed number, plus the
 * weekly calendar's gift. So a player from before the tree has their cores waiting, and what is
 * spent is simply the sum of the levels held. A reset is free and gives everything back.
 */
export type SkillBranch = 'drill' | 'luck' | 'helper';
export const SKILL_BRANCHES: readonly SkillBranch[] = ['drill', 'luck', 'helper'];

export type SkillId =
  | 'drill-fuel' | 'drill-rate' | 'drill-heat' | 'drill-power' | 'drill-aim'
  | 'luck-base' | 'luck-glint' | 'luck-pity' | 'luck-often' | 'luck-golden'
  | 'helper-rate' | 'helper-special' | 'helper-away' | 'helper-cap' | 'helper-rush';

export interface Skill {
  id: SkillId;
  branch: SkillBranch;
  /** Cost in cores of each level (its length is the top level). */
  cost: readonly number[];
  /** What one level adds, in the unit its text names. */
  step: number;
}

export const SKILLS: readonly Skill[] = [
  // drill
  { id: 'drill-fuel', branch: 'drill', cost: [2, 3, 4], step: 0.3 },
  { id: 'drill-rate', branch: 'drill', cost: [3, 4, 6], step: 1 },
  { id: 'drill-heat', branch: 'drill', cost: [4, 6, 8], step: 0.4 },
  { id: 'drill-power', branch: 'drill', cost: [5, 8, 12], step: 0.1 },
  { id: 'drill-aim', branch: 'drill', cost: [25], step: 1 },
  // luck
  { id: 'luck-base', branch: 'luck', cost: [2, 3, 4], step: 0.03 },
  { id: 'luck-glint', branch: 'luck', cost: [3, 4, 6], step: 0.7 },
  { id: 'luck-pity', branch: 'luck', cost: [4, 6, 8], step: 10 },
  { id: 'luck-often', branch: 'luck', cost: [5, 8, 12], step: 0.05 },
  { id: 'luck-golden', branch: 'luck', cost: [25], step: 1 },
  // helper
  { id: 'helper-rate', branch: 'helper', cost: [2, 3, 4], step: 0.04 },
  { id: 'helper-special', branch: 'helper', cost: [3, 4, 6], step: 0.15 },
  { id: 'helper-away', branch: 'helper', cost: [4, 6, 8], step: 0.05 },
  { id: 'helper-cap', branch: 'helper', cost: [5, 8, 12], step: 10 * 60 },
  { id: 'helper-rush', branch: 'helper', cost: [25], step: 1 },
];

export const SKILL_BY_ID: ReadonlyMap<string, Skill> = new Map(SKILLS.map((s) => [s.id, s]));
export const branchSkills = (b: SkillBranch): readonly Skill[] => SKILLS.filter((s) => s.branch === b);

/** Cores for each thing the museum shows. */
export const CORES = { species: 1, set: 5, rank: 2, expedition: 10 } as const;

export type SkillLevels = Partial<Record<SkillId, number>>;

export function skillLevel(l: SkillLevels, id: SkillId): number {
  return l[id] ?? 0;
}

/** What the levels held of a skill add up to. */
export function skillStep(l: SkillLevels, id: SkillId): number {
  return skillLevel(l, id) * (SKILL_BY_ID.get(id)?.step ?? 0);
}

export function coresEarned(s: { discovered: readonly string[]; sets: readonly number[]; rank: number; expedition: { count: number }; coreGifts: number }): number {
  return s.discovered.length * CORES.species + s.sets.length * CORES.set + s.rank * CORES.rank + s.expedition.count * CORES.expedition + s.coreGifts;
}

export function coresSpent(l: SkillLevels): number {
  return SKILLS.reduce((sum, k) => sum + k.cost.slice(0, skillLevel(l, k.id)).reduce((a, b) => a + b, 0), 0);
}

/** The node above in the branch, or null for the first. */
export function skillBefore(id: SkillId): SkillId | null {
  const k = SKILL_BY_ID.get(id);
  if (!k) return null;
  const list = branchSkills(k.branch);
  return list[list.indexOf(k) - 1]?.id ?? null;
}

export function skillOpen(l: SkillLevels, id: SkillId): boolean {
  const before = skillBefore(id);
  return before === null || skillLevel(l, before) > 0;
}

/** Cost of the next level, or null at the top. */
export function skillCost(l: SkillLevels, id: SkillId): number | null {
  return SKILL_BY_ID.get(id)?.cost[skillLevel(l, id)] ?? null;
}

/** Levels from a save: whole, in range, reachable, and never worth more than was earned. */
export function sanitizeSkills(raw: unknown, earned: number): SkillLevels {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const out: SkillLevels = {};
  for (const k of SKILLS) {
    const v = r[k.id];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || !skillOpen(out, k.id)) continue;
    out[k.id] = Math.min(k.cost.length, Math.floor(v));
  }
  return coresSpent(out) <= earned ? out : {};
}
