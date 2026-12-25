/**
 * The 7-day login calendar shared by the games (pure). One reward per local calendar day, seven
 * in a row, then the week starts again. A missed day costs nothing: the calendar waits on the
 * day it reached. Each game brings its own seven rewards; this module only says which one is due.
 *
 * Days are whole numbers (local days since 1970, `localDay`). A clock turned back never pays
 * twice: a day counts only when it is later than the last one claimed.
 */
export const WEEK = 7;
/** A last claim this many days ahead of today was made on a wrong clock (see `settleWeek`). */
export const WEEK_CLOCK_SLACK = 7;

export interface WeekState {
  /** Day number of the last claim (0 = never). */
  last: number;
  /** Rewards claimed so far; the next one is `claimed % 7`. */
  claimed: number;
}

export const freshWeek = (): WeekState => ({ last: 0, claimed: 0 });

/** Local calendar day number of a date. */
export function localDay(d: Date = new Date()): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/** A saved state, repaired. */
export function sanitizeWeek(raw: unknown): WeekState {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof WeekState, unknown>>;
  const int = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return { last: int(r.last), claimed: int(r.claimed) };
}

/**
 * A claim made while the clock ran far ahead would lock the calendar until that date. Such a claim
 * counts as today's instead: nothing is paid now, and tomorrow is open again.
 */
export function settleWeek(s: WeekState, today: number): WeekState {
  return s.last > today + WEEK_CLOCK_SLACK ? { ...s, last: today } : s;
}

export function weekOpen(s: WeekState, today: number): boolean {
  return Number.isInteger(today) && today > s.last;
}

/** Take today's reward: its index (0 … 6) and the new state, or null when it is already taken. */
export function claimWeek(s: WeekState, today: number): { index: number; state: WeekState } | null {
  if (!weekOpen(s, today)) return null;
  return { index: s.claimed % WEEK, state: { last: today, claimed: s.claimed + 1 } };
}

export type WeekCell = 'taken' | 'today' | 'next' | 'later';

/**
 * The seven cells as shown. `today` is open to claim; once taken, the coming one is `next`. On the
 * day the seventh is taken the whole week stays ticked; the new one shows from the next day on.
 */
export function weekCells(s: WeekState, today: number): WeekCell[] {
  const open = weekOpen(s, today);
  const done = !open && s.claimed > 0 && s.claimed % WEEK === 0 ? WEEK : s.claimed % WEEK;
  return Array.from({ length: WEEK }, (_, i) => (i < done ? 'taken' : i > done ? 'later' : open ? 'today' : 'next'));
}
