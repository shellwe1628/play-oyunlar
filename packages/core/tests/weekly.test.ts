import { describe, expect, it } from 'vitest';
import { claimWeek, freshWeek, localDay, sanitizeWeek, settleWeek, weekCells, weekOpen, type WeekState } from '../src/weekly';

const claim = (s: WeekState, day: number): WeekState => claimWeek(s, day)!.state;

describe('the 7-day calendar', () => {
  it('pays once a day, in order, and starts again after the seventh', () => {
    let s = freshWeek();
    const seen: number[] = [];
    for (let d = 100; d < 109; d++) {
      const r = claimWeek(s, d)!;
      seen.push(r.index);
      s = r.state;
      expect(claimWeek(s, d)).toBeNull();
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 0, 1]);
  });

  it('waits for a player who missed days', () => {
    const s = claim(claim(freshWeek(), 100), 101);
    expect(claimWeek(s, 160)!.index).toBe(2);
  });

  it('never pays twice for a clock turned back', () => {
    const s = claim(freshWeek(), 100);
    for (const d of [100, 99, 50]) expect(claimWeek(s, d)).toBeNull();
    expect(claimWeek(settleWeek(s, 99), 99)).toBeNull();
  });

  it('recovers from a claim made on a clock far ahead, without paying for it', () => {
    const s = settleWeek(claim(freshWeek(), 9000), 100);
    expect(weekOpen(s, 100)).toBe(false);
    expect(claimWeek(s, 101)!.index).toBe(1);
  });

  it('shows what is taken, open and still to come', () => {
    let s = freshWeek();
    expect(weekCells(s, 100)).toEqual(['today', 'later', 'later', 'later', 'later', 'later', 'later']);
    s = claim(s, 100);
    expect(weekCells(s, 100).slice(0, 3)).toEqual(['taken', 'next', 'later']);
    expect(weekCells(s, 101).slice(0, 3)).toEqual(['taken', 'today', 'later']);
    for (let d = 101; d < 107; d++) s = claim(s, d);
    expect(weekCells(s, 106).every((c) => c === 'taken')).toBe(true);
    expect(weekCells(s, 107)[0]).toBe('today');
  });

  it('repairs a broken save', () => {
    expect(sanitizeWeek(null)).toEqual(freshWeek());
    expect(sanitizeWeek({ last: 'x', claimed: -4 })).toEqual(freshWeek());
    expect(sanitizeWeek({ last: 12.7, claimed: 3 })).toEqual({ last: 12, claimed: 3 });
  });

  it('counts local days', () => {
    expect(localDay(new Date(2026, 0, 2, 0, 1)) - localDay(new Date(2026, 0, 1, 23, 59))).toBe(1);
  });
});
