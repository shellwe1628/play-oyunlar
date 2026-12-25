/**
 * Weekly gifts (pure): the rewards on the shared 7-day calendar (core weekly.ts decides which day
 * is due). Gems for six days, a trail found nowhere else on the seventh; a player who already has
 * it gets gems instead. `today` is a local day number (`localDay()`); nothing here reads the clock.
 */
import { claimWeek, settleWeek, WEEK, weekCells, weekOpen, type WeekCell } from '@oyun/core/pure';
import type { SaveData } from './progress';
import { TRAILS } from './skins';

/** Gems of days 1 to 6. */
export const WEEK_GEMS = [5, 6, 8, 10, 12, 15] as const;
/** Day 7 for a player who already owns the trail. */
export const WEEK_TRAIL_GEMS = 40;
/** The seventh day's trail (index in TRAILS). */
export const WEEK_TRAIL = TRAILS.findIndex((t) => t.unlock !== undefined && 'calendar' in t.unlock);

export interface Gift {
  gems: number;
  /** Trail index, or null. */
  trail: number | null;
}

const ownsTrail = (d: Readonly<SaveData>): boolean => (d.skin.ownedTrails & (1 << WEEK_TRAIL)) !== 0;

/** The gift of a day (0..6) as this save would get it. */
export function giftFor(d: Readonly<SaveData>, index: number): Gift {
  if (index < WEEK - 1) return { gems: WEEK_GEMS[index]!, trail: null };
  return ownsTrail(d) ? { gems: WEEK_TRAIL_GEMS, trail: null } : { gems: 0, trail: WEEK_TRAIL };
}

export interface CalendarView {
  /** Today's gift is waiting. */
  open: boolean;
  days: (Gift & { cell: WeekCell })[];
}

/** The seven cells as shown. */
export function calendarView(d: Readonly<SaveData>, today: number): CalendarView {
  const s = settleWeek(d.week, today);
  const days = weekCells(s, today).map((cell, i) => ({ ...giftFor(d, i), cell }));
  // The week the trail was won in: its last cell still shows the trail, not the gems of the next.
  if (days[WEEK - 1]!.cell === 'taken' && s.claimed === WEEK) days[WEEK - 1] = { gems: 0, trail: WEEK_TRAIL, cell: 'taken' };
  return { open: weekOpen(s, today), days };
}

/** Take today's gift. Mutates d; null (and nothing paid) when it was already taken. */
export function claimCalendar(d: SaveData, today: number): (Gift & { index: number }) | null {
  d.week = settleWeek(d.week, today);
  const r = claimWeek(d.week, today);
  if (!r) return null;
  const gift = giftFor(d, r.index);
  d.week = r.state;
  d.gems += gift.gems;
  if (gift.trail !== null) d.skin.ownedTrails = (d.skin.ownedTrails | (1 << gift.trail)) >>> 0;
  return { index: r.index, ...gift };
}
