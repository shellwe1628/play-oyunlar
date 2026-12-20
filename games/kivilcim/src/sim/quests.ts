/**
 * Daily quests (pure): three small goals a day drawn from the date (the same for every player),
 * each paying gems once claimed, and a bonus for claiming all three. Progress is what a counter
 * of the save grew by since it was last looked at, so nothing counts twice and nothing a player
 * did before the day began counts at all. The day's draw and baselines reset at local midnight.
 */
import { createRng, hashSeed } from '@oyun/core/pure';
import { LEVEL_COUNT } from './levels';
import { STARS_PER_LEVEL, totalStars } from './meta';
import type { SaveData } from './progress';

export type QuestMetric = 'finishes' | 'runs' | 'stars' | 'meters' | 'cleans' | 'daily';
export const QUEST_METRICS: readonly QuestMetric[] = ['finishes', 'runs', 'stars', 'meters', 'cleans', 'daily'];

export interface QuestDef {
  id: string;
  metric: QuestMetric;
  target: number;
  /** Gems paid on claim. */
  reward: number;
  /** The goal reads the counter as it is (0/1 today), not its growth. */
  absolute?: boolean;
}

export const QUESTS: readonly QuestDef[] = [
  { id: 'k-finish', metric: 'finishes', target: 3, reward: 6 },
  { id: 'k-runs', metric: 'runs', target: 12, reward: 4 },
  { id: 'k-stars', metric: 'stars', target: 2, reward: 6 },
  { id: 'k-meters', metric: 'meters', target: 600, reward: 5 },
  { id: 'k-clean', metric: 'cleans', target: 1, reward: 6 },
  { id: 'k-daily', metric: 'daily', target: 1, reward: 4, absolute: true },
];
export const QUEST_BY_ID = new Map(QUESTS.map((q) => [q.id, q]));

export const QUEST_RULES = { perDay: 3, bonus: 10 } as const;

export interface QuestSlot {
  id: string;
  progress: number;
  claimed: boolean;
}

export interface QuestSave {
  /** Local date (YYYY-MM-DD) the slots belong to; '' before the first look. */
  date: string;
  slots: QuestSlot[];
  /** Counter values at the last look. */
  last: Partial<Record<QuestMetric, number>>;
  bonus: boolean;
  /** Quests claimed ever. */
  total: number;
}

export const defaultQuests = (): QuestSave => ({ date: '', slots: [], last: {}, bonus: false, total: 0 });

/** The save's counters a quest can follow. `date` is today (YYYY-MM-DD). */
export function questMetrics(d: Readonly<SaveData>, date: string): Record<QuestMetric, number> {
  return {
    finishes: d.finishes,
    runs: d.stats.attempts,
    stars: totalStars(d),
    meters: d.stats.meters,
    cleans: d.stats.cleans,
    daily: date !== '' && d.daily.date === date ? 1 : 0,
  };
}

/** Whether a quest can be done by this save at all. */
export function questFits(q: QuestDef, d: Readonly<SaveData>): boolean {
  switch (q.metric) {
    case 'stars':
      return totalStars(d) <= LEVEL_COUNT * STARS_PER_LEVEL - 2;
    case 'meters':
    case 'daily':
      return d.levels[2]?.done === true; // endless, dive and the daily shaft open after level 3
    case 'cleans':
      return d.finishes >= 3;
    default:
      return true;
  }
}

/** The day's quests: drawn from the date, so every player gets the same three. */
export function pickQuests(date: string, d: Readonly<SaveData>): string[] {
  const left = QUESTS.filter((q) => questFits(q, d));
  const rng = createRng(hashSeed(`kivilcim-quests-${date}`));
  const out: string[] = [];
  while (out.length < QUEST_RULES.perDay && left.length > 0) {
    const [q] = left.splice(Math.floor(rng.next() * left.length), 1);
    if (q) out.push(q.id);
  }
  return out;
}

/** Add what each counter grew by since the last look (a counter that went down rebases). */
export function trackQuests(q: QuestSave, m: Readonly<Record<QuestMetric, number>>): void {
  for (const s of q.slots) {
    const def = QUEST_BY_ID.get(s.id);
    if (!def || s.claimed) continue;
    if (def.absolute) {
      s.progress = Math.min(def.target, Math.max(s.progress, m[def.metric]));
      continue;
    }
    const prev = q.last[def.metric];
    const grew = prev === undefined ? 0 : Math.max(0, m[def.metric] - prev);
    s.progress = Math.min(def.target, s.progress + grew);
  }
  for (const k of QUEST_METRICS) q.last[k] = m[k];
}

/** Bring the quests up to date: a new day draws new ones (baselines from now), then track. */
export function refreshQuests(d: SaveData, date: string): QuestSave {
  const q = d.quests;
  const m = questMetrics(d, date);
  if (date !== '' && date > q.date) {
    q.date = date;
    q.slots = pickQuests(date, d).map((id) => ({ id, progress: 0, claimed: false }));
    q.bonus = false;
    q.last = { ...m };
  }
  trackQuests(q, m);
  return q;
}

export function questDone(s: Readonly<QuestSlot>): boolean {
  const def = QUEST_BY_ID.get(s.id);
  return def !== undefined && s.progress >= def.target;
}

/** Quests (and the bonus) waiting to be claimed. */
export function claimableQuests(q: Readonly<QuestSave>): number {
  return q.slots.filter((s) => !s.claimed && questDone(s)).length + (questBonusOpen(q) ? 1 : 0);
}

export function questBonusOpen(q: Readonly<QuestSave>): boolean {
  return !q.bonus && q.slots.length > 0 && q.slots.every((s) => s.claimed);
}

/** Claim a finished quest: its gems go to the wallet. Returns the gems paid (0 = nothing). */
export function claimQuest(d: SaveData, id: string): number {
  const s = d.quests.slots.find((x) => x.id === id);
  const def = QUEST_BY_ID.get(id);
  if (!s || !def || s.claimed || !questDone(s)) return 0;
  s.claimed = true;
  d.quests.total += 1;
  d.gems += def.reward;
  return def.reward;
}

/** Claim the all-three bonus. Returns the gems paid (0 = not open). */
export function claimQuestBonus(d: SaveData): number {
  if (!questBonusOpen(d.quests)) return 0;
  d.quests.bonus = true;
  d.gems += QUEST_RULES.bonus;
  return QUEST_RULES.bonus;
}

/** Repair a loaded value (older saves have none). */
export function sanitizeQuests(raw: unknown): QuestSave {
  const out = defaultQuests();
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Partial<QuestSave>;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  out.date = typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '';
  out.slots = Array.isArray(r.slots)
    ? r.slots
        .filter((s): s is QuestSlot => typeof s === 'object' && s !== null && QUEST_BY_ID.has((s).id))
        .slice(0, QUEST_RULES.perDay)
        .map((s) => ({ id: s.id, progress: Math.min(QUEST_BY_ID.get(s.id)!.target, num(s.progress)), claimed: s.claimed === true }))
    : [];
  if (out.slots.length === 0) out.date = '';
  if (typeof r.last === 'object' && r.last !== null) for (const k of QUEST_METRICS) if (typeof r.last[k] === 'number') out.last[k] = num(r.last[k]);
  out.bonus = r.bonus === true;
  out.total = num(r.total);
  return out;
}
