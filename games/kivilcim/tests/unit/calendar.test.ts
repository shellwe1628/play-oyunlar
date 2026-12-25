import { createSaveStore, localDay, memoryStorage, WEEK } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { saveOptions } from '../../src/save';
import { calendarView, claimCalendar, WEEK_GEMS, WEEK_TRAIL, WEEK_TRAIL_GEMS } from '../../src/sim/calendar';
import { settle } from '../../src/sim/meta';
import { buySkin, defaults, equipSkin, type SaveData } from '../../src/sim/progress';
import { TRAILS } from '../../src/sim/skins';

const DAY = localDay(new Date(2026, 11, 22));
const owns = (d: SaveData): boolean => (d.skin.ownedTrails & (1 << WEEK_TRAIL)) !== 0;
const cells = (d: SaveData, today: number): string[] => calendarView(d, today).days.map((x) => x.cell);

describe('weekly gifts', () => {
  it('six days of gems, rising, then the trail that comes from nowhere else', () => {
    const d = defaults();
    const got = Array.from({ length: WEEK }, (_, i) => claimCalendar(d, DAY + i));
    expect(got.slice(0, 6)).toEqual(WEEK_GEMS.map((gems, index) => ({ index, gems, trail: null })));
    expect(got[6]).toEqual({ index: 6, gems: 0, trail: WEEK_TRAIL });
    for (let i = 1; i < WEEK_GEMS.length; i++) expect(WEEK_GEMS[i]!).toBeGreaterThan(WEEK_GEMS[i - 1]!);
    expect(d.gems).toBe(WEEK_GEMS.reduce((a, b) => a + b, 0));
    expect(owns(d)).toBe(true);
    expect(d.skin.trail).toBe(0); // it is not put on by itself
    expect(equipSkin(d, 'trail', WEEK_TRAIL)).toBe(true);
  });

  it('the second week pays gems on day seven instead, and says so beforehand', () => {
    const d = defaults();
    for (let i = 0; i < 7; i++) claimCalendar(d, DAY + i);
    // The day the trail was won, its cell still shows the trail.
    expect(calendarView(d, DAY + 6)).toMatchObject({ open: false });
    expect(calendarView(d, DAY + 6).days[6]).toEqual({ cell: 'taken', gems: 0, trail: WEEK_TRAIL });
    expect(calendarView(d, DAY + 7).days[6]).toEqual({ cell: 'later', gems: WEEK_TRAIL_GEMS, trail: null });
    for (let i = 7; i < 13; i++) claimCalendar(d, DAY + i);
    expect(claimCalendar(d, DAY + 13)).toEqual({ index: 6, gems: WEEK_TRAIL_GEMS, trail: null });
    expect(calendarView(d, DAY + 13).days[6]).toEqual({ cell: 'taken', gems: WEEK_TRAIL_GEMS, trail: null });
    expect(d.gems).toBe(2 * WEEK_GEMS.reduce((a, b) => a + b, 0) + WEEK_TRAIL_GEMS);
  });

  it('pays once a day; a missed day costs nothing', () => {
    const d = defaults();
    expect(cells(d, DAY)).toEqual(['today', 'later', 'later', 'later', 'later', 'later', 'later']);
    expect(claimCalendar(d, DAY)!.index).toBe(0);
    expect(claimCalendar(d, DAY)).toBeNull();
    expect(d.gems).toBe(WEEK_GEMS[0]);
    expect(cells(d, DAY).slice(0, 3)).toEqual(['taken', 'next', 'later']);
    expect(claimCalendar(d, DAY + 9)!.index).toBe(1);
  });

  it('a clock turned back pays nothing; a claim from a far future day does not lock the calendar', () => {
    const d = defaults();
    claimCalendar(d, DAY);
    expect(claimCalendar(d, DAY - 1)).toBeNull();
    expect(claimCalendar(d, DAY - 400)).toBeNull();
    const e = defaults();
    claimCalendar(e, DAY + 900);
    const gems = e.gems;
    expect(claimCalendar(e, DAY)).toBeNull();
    expect(e.gems).toBe(gems);
    expect(calendarView(e, DAY + 1).open).toBe(true);
    expect(claimCalendar(e, DAY + 1)!.index).toBe(1);
  });

  it('the trail cannot be bought, and neither rank nor feats give it', () => {
    expect(TRAILS[WEEK_TRAIL]).toMatchObject({ id: 'seventh', tier: 'earned', price: 0, unlock: { calendar: true } });
    const d = defaults();
    d.gems = 1e6;
    expect(buySkin(d, 'trail', WEEK_TRAIL)).toBe('earned');
    d.levels.forEach((l) => Object.assign(l, { done: true, stars: 7, best: 100 }));
    d.endlessBest = d.diveBest = 1e5;
    d.daily.bestStreak = 60;
    d.stats = { attempts: 1e4, bestEdge: 50, bestFlow: 5, meters: 1e6, cleans: 50 };
    settle(d);
    // Every other earned trail came with it.
    TRAILS.forEach((t, i) => {
      if (t.unlock) expect((d.skin.ownedTrails & (1 << i)) !== 0, t.id).toBe(i !== WEEK_TRAIL);
    });
  });
});

/**
 * A version 3 save exactly as the build before power-ups and weekly gifts wrote it (quests are
 * there, `power` and `week` are not), cut to its first two levels: the rest are blank.
 */
const V3_BEFORE_POWERS =
  '{"v":3,"data":{"unlocked":3,"levels":[{"best":100,"attempts":4,"gemMask":7,"done":true,"stars":7,"bestDate":"2026-12-01"},' +
  '{"best":100,"attempts":9,"gemMask":3,"done":true,"stars":1,"bestDate":"2026-12-02"}],"gems":41,' +
  '"skin":{"shape":1,"trail":22,"ownedShapes":3,"ownedTrails":4194311},"endlessBest":812,"endlessDate":"2026-12-10","diveBest":230,"diveDate":"2026-12-11",' +
  '"daily":{"date":"2026-12-20","best":120,"streak":2,"lastDate":"2026-12-20","gems":[1],"bestStreak":4,"days":6,"paid":"2026-12-20","history":[{"date":"2026-12-20","best":120}]},' +
  '"finishes":5,"played":true,"tutorial":true,"achievements":1025,"rankSeen":1,"cues":3,"stats":{"attempts":40,"bestEdge":3,"bestFlow":2,"meters":5200,"cleans":1},' +
  '"quests":{"date":"2026-12-20","slots":[{"id":"k-runs","progress":4,"claimed":false}],"last":{"runs":40},"bonus":false,"total":7}}}';

describe('saves', () => {
  const load = (text: string): ReturnType<typeof createSaveStore<SaveData>> => createSaveStore(saveOptions(memoryStorage({ 'oyun:test:save': text }), 'test'));

  it('a save from before this update loads as it is and gains the new fields at zero', () => {
    const s = load(V3_BEFORE_POWERS);
    expect(s.status).toBe('loaded');
    const old = (JSON.parse(V3_BEFORE_POWERS) as { data: Partial<SaveData> }).data;
    for (const k of Object.keys(old) as (keyof SaveData)[]) if (k !== 'levels') expect(s.data[k], k).toEqual(old[k]);
    expect(s.data.levels.slice(0, 2)).toEqual(old.levels);
    expect(s.data.power).toEqual({ shield: 0, magnet: 0, slow: 0 });
    expect(s.data.week).toEqual({ last: 0, claimed: 0 });
    expect(owns(s.data)).toBe(false);
    expect(claimCalendar(s.data, DAY)).toMatchObject({ index: 0, gems: WEEK_GEMS[0] });
  });

  it('upgrades, the calendar and its trail survive a save and a reload', () => {
    const storage = memoryStorage({ 'oyun:test:save': V3_BEFORE_POWERS });
    const a = createSaveStore(saveOptions(storage, 'test'));
    a.update((d) => {
      d.power = { shield: 1, magnet: 3, slow: 2 };
      for (let i = 0; i < 7; i++) claimCalendar(d, DAY + i);
      equipSkin(d, 'trail', WEEK_TRAIL);
    });
    const b = createSaveStore(saveOptions(storage, 'test')).data;
    expect(b.power).toEqual({ shield: 1, magnet: 3, slow: 2 });
    expect(b.week).toEqual({ last: DAY + 6, claimed: 7 });
    expect([owns(b), b.skin.trail]).toEqual([true, WEEK_TRAIL]);
  });

  it('broken values are repaired, not trusted', () => {
    const o = JSON.parse(V3_BEFORE_POWERS) as { v: number; data: Record<string, unknown> };
    o.data.power = { shield: 99, magnet: -2, slow: 'x' };
    o.data.week = { last: 'soon', claimed: -4 };
    const d = load(JSON.stringify(o)).data;
    expect(d.power).toEqual({ shield: 3, magnet: 0, slow: 0 });
    expect(d.week).toEqual({ last: 0, claimed: 0 });
    o.data.power = null;
    o.data.week = [];
    expect(load(JSON.stringify(o)).data.power).toEqual({ shield: 0, magnet: 0, slow: 0 });
  });
});
