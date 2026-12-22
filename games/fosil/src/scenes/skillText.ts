import type { SkillId, Skill } from '../sim/skills';

/** String keys of a node: its name and what each level does. */
export const SKILL_TEXT_KEYS = (id: SkillId): [string, string] => [`sk.${id}`, `sk.${id}.d`];

const PERCENT: readonly SkillId[] = ['drill-power', 'luck-base', 'luck-often', 'helper-rate', 'helper-special', 'helper-away'];
/** Nodes whose amount is a share (shown with a per cent sign on its own). */
export const isPercent = (id: SkillId): boolean => PERCENT.includes(id);

/** The number printed in a node's line at `level`: seconds, minutes, per cent or a count. */
export function skillAmount(k: Skill, level: number): number {
  const v = k.step * level;
  if (k.id === 'helper-cap') return Math.round(v / 60);
  return isPercent(k.id) ? Math.round(v * 100) : Math.round(v * 10) / 10;
}
