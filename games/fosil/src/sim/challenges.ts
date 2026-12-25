/**
 * Daily and weekly challenges (pure). Three small goals a day and three bigger ones a week, the
 * same for everyone on the same day; each pays dust when claimed, and claiming all three of a
 * period opens a bonus chest.
 *
 * Progress is counted from the dig's own lifetime counters (fossils rolled, blocks broken, taps,
 * play time…): `track()` adds whatever each counter grew by since it last looked. A counter that
 * went down (an expedition resets the blocks and the open layers) just restarts from there, so
 * nothing is lost and nothing counts twice. A fresh period counts from the moment it begins.
 */
import { createRng, hashSeed } from '@oyun/core/pure';
import { FOSSILS, LAYERS } from './data';
import type { DigSave } from './dig';

export type ChallengeMetric = 'finds' | 'blocks' | 'taps' | 'minutes' | 'layers' | 'golds' | 'species' | 'rushes' | 'precise' | 'streak' | 'daily' | 'drills';
export const CHALLENGE_METRICS: readonly ChallengeMetric[] = ['finds', 'blocks', 'taps', 'minutes', 'layers', 'golds', 'species', 'rushes', 'precise', 'streak', 'daily', 'drills'];
export type ChallengePeriod = 'day' | 'week';

export interface ChallengeDef {
  id: string;
  period: ChallengePeriod;
  metric: ChallengeMetric;
  target: number;
  /** Reward in blocks of dust at the deepest open layer (as the daily dig and achievements pay). */
  reward: number;
  /** Absolute goals (reach a streak) read the counter itself instead of counting growth. */
  absolute?: boolean;
}

export const CHALLENGES: readonly ChallengeDef[] = [
  { id: 'd-finds', period: 'day', metric: 'finds', target: 60, reward: 8 },
  { id: 'd-blocks', period: 'day', metric: 'blocks', target: 40, reward: 8 },
  { id: 'd-taps', period: 'day', metric: 'taps', target: 600, reward: 6 },
  { id: 'd-minutes', period: 'day', metric: 'minutes', target: 8, reward: 6 },
  { id: 'd-precise', period: 'day', metric: 'precise', target: 15, reward: 8 },
  { id: 'd-golds', period: 'day', metric: 'golds', target: 1, reward: 10 },
  { id: 'd-rush', period: 'day', metric: 'rushes', target: 1, reward: 8 },
  { id: 'd-drill', period: 'day', metric: 'drills', target: 5, reward: 8 },
  { id: 'd-daily', period: 'day', metric: 'daily', target: 1, reward: 5, absolute: true },
  { id: 'w-finds', period: 'week', metric: 'finds', target: 600, reward: 40 },
  { id: 'w-blocks', period: 'week', metric: 'blocks', target: 400, reward: 40 },
  { id: 'w-minutes', period: 'week', metric: 'minutes', target: 60, reward: 40 },
  { id: 'w-streak', period: 'week', metric: 'streak', target: 5, reward: 35 },
  { id: 'w-species', period: 'week', metric: 'species', target: 5, reward: 45 },
  { id: 'w-layers', period: 'week', metric: 'layers', target: 2, reward: 40 },
  { id: 'w-golds', period: 'week', metric: 'golds', target: 3, reward: 50 },
  { id: 'w-rush', period: 'week', metric: 'rushes', target: 4, reward: 40 },
  { id: 'w-precise', period: 'week', metric: 'precise', target: 120, reward: 40 },
  { id: 'w-drill', period: 'week', metric: 'drills', target: 40, reward: 40 },
];
export const CHALLENGE_BY_ID: ReadonlyMap<string, ChallengeDef> = new Map(CHALLENGES.map((c) => [c.id, c]));

/** Goals per period, and the bonus chest for claiming all of them. */
export const CHALLENGE_RULES = {
  perDay: 3,
  perWeek: 3,
  dayBonus: { reward: 10, boost: 120 },
  weekBonus: { reward: 60, boost: 600 },
  /** Weekly goals also give this many seconds of 2× luck. */
  weekBoost: 180,
} as const;

export interface ChallengeSlot {
  id: string;
  progress: number;
  claimed: boolean;
}

export interface ChallengeSave {
  /** Local calendar day / week these goals belong to (0 = not rolled yet). */
  day: number;
  week: number;
  daily: ChallengeSlot[];
  weekly: ChallengeSlot[];
  /** Each counter's value when it was last looked at. */
  last: Partial<Record<ChallengeMetric, number>>;
  dayBonus: boolean;
  weekBonus: boolean;
  /** Challenges ever claimed (for the panel's footer). */
  total: number;
}

export function defaultChallenges(): ChallengeSave {
  return { day: 0, week: 0, daily: [], weekly: [], last: {}, dayBonus: false, weekBonus: false, total: 0 };
}

/** Monday-based week number of a local calendar day (day 0 = Thursday 1 Jan 1970). */
export function weekOf(day: number): number {
  return Math.floor((day + 3) / 7);
}

/** The dig's counters a challenge can follow. `day` is today's local calendar day. */
export function challengeMetrics(s: Readonly<DigSave>, day: number): Record<ChallengeMetric, number> {
  return {
    finds: s.stats.rolls,
    blocks: s.broken.reduce((a, b) => a + b, 0),
    taps: s.stats.taps,
    minutes: Math.floor(s.stats.playSeconds / 60),
    layers: s.unlocked,
    golds: s.golds,
    species: s.discovered.length,
    rushes: s.rush.count,
    precise: s.weak.hits,
    // gifts taken from the weekly calendar
    streak: s.week.claimed,
    daily: s.week.last >= day && day > 0 ? 1 : 0,
    drills: s.stats.drills,
  };
}

/** Whether a goal can be done by this dig at all (no "open a layer" at the bottom of the dig). */
export function challengeFits(def: ChallengeDef, s: Readonly<DigSave>): boolean {
  switch (def.metric) {
    case 'golds':
      return s.deepest >= 2 || s.golds > 0;
    case 'layers':
      return s.unlocked < LAYERS.length - 1;
    case 'species':
      return s.discovered.length <= FOSSILS.length - 8;
    case 'rushes':
      return s.discovered.length >= 4;
    case 'drills':
      // only once the fever (and with it the drill) has been met
      return s.tips.includes('drill');
    default:
      return true;
  }
}

/** The goals of one period: drawn from the day (or week) number, the same for every player. */
export function pickChallenges(period: ChallengePeriod, n: number, s: Readonly<DigSave>): string[] {
  const pool = CHALLENGES.filter((c) => c.period === period && challengeFits(c, s));
  const key = period === 'day' ? s.challenges.day : s.challenges.week;
  const rng = createRng(hashSeed(`fosil-${period}-${key}`));
  const picked: string[] = [];
  const left = [...pool];
  while (picked.length < n && left.length > 0) {
    const i = Math.floor(rng.next() * left.length);
    const [c] = left.splice(i, 1);
    if (c) picked.push(c.id);
  }
  return picked;
}

/** Add each counter's growth since it was last looked at (absolute goals read the counter itself). */
export function trackChallenges(c: ChallengeSave, m: Readonly<Record<ChallengeMetric, number>>): void {
  for (const k of CHALLENGE_METRICS) {
    const now = m[k];
    const before = c.last[k];
    const grew = before === undefined ? 0 : Math.max(0, now - before);
    c.last[k] = now;
    for (const slot of [...c.daily, ...c.weekly]) {
      const def = CHALLENGE_BY_ID.get(slot.id);
      if (!def || def.metric !== k || slot.claimed) continue;
      slot.progress = def.absolute ? Math.max(slot.progress, Math.min(def.target, now)) : Math.min(def.target, slot.progress + grew);
    }
  }
}

/**
 * Bring the challenges up to date for `day`: a new day (or week) draws new goals counted from
 * now; then every goal takes the counters' growth. Returns true when new goals were drawn.
 */
export function refreshChallenges(s: DigSave, day: number): boolean {
  const c = s.challenges;
  const m = challengeMetrics(s, day);
  let rolled = false;
  if (Number.isInteger(day) && day > 0) {
    // a clock wound back keeps the goals it has (a day only ever moves forward)
    if (day > c.day) {
      c.day = day;
      c.dayBonus = false;
      c.daily = pickChallenges('day', CHALLENGE_RULES.perDay, s).map((id) => ({ id, progress: 0, claimed: false }));
      rolled = true;
    }
    const w = weekOf(day);
    if (w > c.week) {
      c.week = w;
      c.weekBonus = false;
      c.weekly = pickChallenges('week', CHALLENGE_RULES.perWeek, s).map((id) => ({ id, progress: 0, claimed: false }));
      rolled = true;
    }
  }
  if (rolled) {
    // fresh goals count from now: forget earlier growth (absolute ones still read the counter)
    for (const k of CHALLENGE_METRICS) c.last[k] = m[k];
  }
  trackChallenges(c, m);
  return rolled;
}

export function slotDone(slot: Readonly<ChallengeSlot>): boolean {
  const def = CHALLENGE_BY_ID.get(slot.id);
  return !!def && slot.progress >= def.target;
}

/** Goals finished but not claimed yet, plus an open bonus chest (for the menu badge). */
export function claimableCount(c: Readonly<ChallengeSave>): number {
  const slots = [...c.daily, ...c.weekly].filter((x) => !x.claimed && slotDone(x)).length;
  return slots + (bonusOpen(c, 'day') ? 1 : 0) + (bonusOpen(c, 'week') ? 1 : 0);
}

export function bonusOpen(c: Readonly<ChallengeSave>, period: ChallengePeriod): boolean {
  const list = period === 'day' ? c.daily : c.weekly;
  const taken = period === 'day' ? c.dayBonus : c.weekBonus;
  return !taken && list.length > 0 && list.every((x) => x.claimed);
}

/** Mark a finished goal claimed. Returns its definition (the sim pays it), or null. */
export function claimSlot(c: ChallengeSave, id: string): ChallengeDef | null {
  const slot = [...c.daily, ...c.weekly].find((x) => x.id === id);
  const def = CHALLENGE_BY_ID.get(id);
  if (!slot || !def || slot.claimed || slot.progress < def.target) return null;
  slot.claimed = true;
  c.total += 1;
  return def;
}

/** Take a period's bonus chest. Returns its reward, or null if it is not open. */
export function claimBonus(c: ChallengeSave, period: ChallengePeriod): { reward: number; boost: number } | null {
  if (!bonusOpen(c, period)) return null;
  if (period === 'day') c.dayBonus = true;
  else c.weekBonus = true;
  return period === 'day' ? CHALLENGE_RULES.dayBonus : CHALLENGE_RULES.weekBonus;
}

const intOf = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** Repair loaded challenges: unknown goals dropped, numbers clamped. */
export function sanitizeChallenges(raw: unknown): ChallengeSave {
  const d = defaultChallenges();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<ChallengeSave>;
  const slots = (list: unknown, period: ChallengePeriod): ChallengeSlot[] =>
    (Array.isArray(list) ? list : [])
      .filter((x): x is ChallengeSlot => !!x && typeof x === 'object' && CHALLENGE_BY_ID.get((x as ChallengeSlot).id)?.period === period)
      .slice(0, 6)
      .map((x) => ({ id: x.id, progress: Math.min(CHALLENGE_BY_ID.get(x.id)?.target ?? 0, intOf(x.progress)), claimed: x.claimed === true }));
  d.day = intOf(r.day);
  d.week = intOf(r.week);
  d.daily = slots(r.daily, 'day');
  d.weekly = slots(r.weekly, 'week');
  for (const k of CHALLENGE_METRICS) {
    const v = (r.last as Record<string, unknown> | undefined)?.[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) d.last[k] = v;
  }
  d.dayBonus = r.dayBonus === true;
  d.weekBonus = r.weekBonus === true;
  d.total = intOf(r.total);
  return d;
}
