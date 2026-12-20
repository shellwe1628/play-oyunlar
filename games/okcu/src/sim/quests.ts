/**
 * Daily quests (pure, the 3D build's Events tab): three small goals a day drawn from the date (the
 * same for every player), each paying coins once claimed, and a silver chest for claiming all
 * three. Progress is what a counter of the save grew by since it was last looked at, so nothing
 * counts twice and nothing done before the day began counts. A new local date draws new quests.
 */
import { createRng, hashSeed } from '@oyun/core/pure';
import type { SaveData } from './meta';

export type QuestMetric = 'runs' | 'kos' | 'heads' | 'bosses' | 'chests' | 'daily';
export const QUEST_METRICS: readonly QuestMetric[] = ['runs', 'kos', 'heads', 'bosses', 'chests', 'daily'];

export interface QuestDef {
  id: string;
  metric: QuestMetric;
  target: number;
  /** coins paid on claim */
  coins: number;
  /** read the counter as it is (0/1 today), not its growth */
  absolute?: boolean;
}

export const QUESTS: readonly QuestDef[] = [
  { id: 'runs', metric: 'runs', target: 3, coins: 600 },
  { id: 'kos', metric: 'kos', target: 40, coins: 800 },
  { id: 'heads', metric: 'heads', target: 15, coins: 800 },
  { id: 'boss', metric: 'bosses', target: 1, coins: 1000 },
  { id: 'chests', metric: 'chests', target: 2, coins: 500 },
  { id: 'daily', metric: 'daily', target: 1, coins: 600, absolute: true },
];
export const QUEST_BY_ID = new Map(QUESTS.map((q) => [q.id, q]));

export const QUEST_RULES = { perDay: 3, bonusChest: 'silver' } as const;

export interface QuestSlot {
  id: string;
  progress: number;
  claimed: boolean;
}

export interface QuestSave {
  /** local date key the slots belong to; '' before the first look */
  date: string;
  slots: QuestSlot[];
  /** counter values at the last look */
  last: Partial<Record<QuestMetric, number>>;
  bonus: boolean;
  /** quests claimed ever */
  total: number;
}

/** Totals the quests follow that the save did not keep before: knockouts and headshots, all runs. */
export interface Tally {
  kos: number;
  heads: number;
}

export const freshQuests = (): QuestSave => ({ date: '', slots: [], last: {}, bonus: false, total: 0 });
export const freshTally = (): Tally => ({ kos: 0, heads: 0 });

/** Count a finished run (chapters or a mode) into the totals. */
export function tallyRun(save: SaveData, kos: number, heads: number): void {
  save.tally.kos += Math.max(0, Math.floor(kos));
  save.tally.heads += Math.max(0, Math.floor(heads));
}

export function questMetrics(save: Readonly<SaveData>, date: string): Record<QuestMetric, number> {
  return {
    runs: save.runs,
    kos: save.tally.kos,
    heads: save.tally.heads,
    bosses: save.bosses.reduce((a, b) => a + b, 0),
    chests: save.arsenal.chestsOpened,
    daily: date !== '' && save.dailyDone === date ? 1 : 0,
  };
}

/** Whether a quest suits this save (no boss hunt for someone who has not met one yet). */
export function questFits(q: QuestDef, save: Readonly<SaveData>): boolean {
  if (q.metric === 'bosses') return save.bosses.some((b) => b > 0) || save.chapter > 0;
  if (q.metric === 'daily' || q.metric === 'chests') return save.runs >= 2;
  return true;
}

export function pickQuests(date: string, save: Readonly<SaveData>): string[] {
  const left = QUESTS.filter((q) => questFits(q, save));
  const rng = createRng(hashSeed(`okcu-quests-${date}`));
  const out: string[] = [];
  while (out.length < QUEST_RULES.perDay && left.length > 0) {
    const [q] = left.splice(Math.floor(rng.next() * left.length), 1);
    if (q) out.push(q.id);
  }
  return out;
}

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

/** Bring the quests up to date: a later date draws new ones (counting from now), then track. */
export function refreshQuests(save: SaveData, date: string): QuestSave {
  const q = save.quests;
  const m = questMetrics(save, date);
  if (date !== '' && date > q.date) {
    q.date = date;
    q.slots = pickQuests(date, save).map((id) => ({ id, progress: 0, claimed: false }));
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

export function questBonusOpen(q: Readonly<QuestSave>): boolean {
  return !q.bonus && q.slots.length > 0 && q.slots.every((s) => s.claimed);
}

/** Quests (and the bonus) waiting to be claimed. */
export function claimableQuests(q: Readonly<QuestSave>): number {
  return q.slots.filter((s) => !s.claimed && questDone(s)).length + (questBonusOpen(q) ? 1 : 0);
}

/** Claim a finished quest; returns the coins paid (0 = nothing to claim). */
export function claimQuest(save: SaveData, id: string): number {
  const s = save.quests.slots.find((x) => x.id === id);
  const def = QUEST_BY_ID.get(id);
  if (!s || !def || s.claimed || !questDone(s)) return 0;
  s.claimed = true;
  save.quests.total += 1;
  save.coins += def.coins;
  return def.coins;
}

/** Claim the all-three bonus: a silver chest joins the queue. False when it is not open. */
export function claimQuestBonus(save: SaveData): boolean {
  if (!questBonusOpen(save.quests)) return false;
  save.quests.bonus = true;
  save.arsenal.chests.push(QUEST_RULES.bonusChest);
  return true;
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function repairQuests(raw: unknown): QuestSave {
  const out = freshQuests();
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Partial<QuestSave>;
  out.date = typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '';
  out.slots = Array.isArray(r.slots)
    ? r.slots
        .filter((s): s is QuestSlot => typeof s === 'object' && s !== null && QUEST_BY_ID.has((s).id))
        .slice(0, QUEST_RULES.perDay)
        .map((s) => ({ id: s.id, progress: Math.min(QUEST_BY_ID.get(s.id)!.target, count(s.progress)), claimed: s.claimed === true }))
    : [];
  if (out.slots.length === 0) out.date = '';
  if (typeof r.last === 'object' && r.last !== null) for (const k of QUEST_METRICS) if (typeof r.last[k] === 'number') out.last[k] = count(r.last[k]);
  out.bonus = r.bonus === true;
  out.total = count(r.total);
  return out;
}

export function repairTally(raw: unknown): Tally {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Tally>;
  return { kos: count(r.kos), heads: count(r.heads) };
}
