import { describe, expect, it } from 'vitest';
import { DRILL, FEVER, LAYERS, at } from '../../src/sim/data';
import { DigSim, defaultSave, sanitizeSave, type DigSave } from '../../src/sim/dig';

function sim(mut: (s: DigSave) => void = () => {}): DigSim {
  const s = defaultSave();
  s.stats.rolls = 100;
  s.block = { kind: 'normal', timer: -1 };
  s.counts['topsoil-01'] = [0, 0, 0, Math.ceil(at(LAYERS, 0).hp / 64 / 4)];
  mut(s);
  return new DigSim(7, s);
}

/** Tap until fever starts. */
function toFever(d: DigSim): void {
  for (let i = 0; i < FEVER.charge * 2; i++) if (d.tap().events.some((e) => e.kind === 'fever')) return;
  throw new Error('no fever');
}

describe('Fever Drill', () => {
  it('does nothing outside fever', () => {
    const d = sim();
    expect(d.drillFuel).toBe(0);
    expect(d.drill(1)).toEqual([]);
    expect(d.stats.taps).toBe(0);
  });

  it(`fever fills ${DRILL.fuel} s of drill that strikes ${DRILL.rate} times a second`, () => {
    const d = sim((s) => (s.combo = 1));
    toFever(d);
    expect(d.drillFuel).toBe(DRILL.fuel);
    const taps = d.stats.taps;
    let hits = 0;
    for (let i = 0; i < 100; i++) hits += d.drill(0.05).length;
    expect(hits).toBe(Math.round(DRILL.fuel * DRILL.rate));
    expect(d.stats.taps - taps).toBe(hits);
    expect(d.drillFuel).toBe(0);
    expect(d.drill(1)).toEqual([]);
  });

  it('caps the hits of one long frame', () => {
    const d = sim((s) => (s.combo = 1));
    toFever(d);
    expect(d.drill(2).length).toBe(DRILL.maxHits);
  });

  it('drill breaks are counted, and blocks broken in fever add fever up to the cap', () => {
    const d = sim((s) => (s.combo = 1));
    toFever(d);
    const before = d.feverSeconds;
    let broke = 0;
    let heat = 0;
    for (let i = 0; i < 100; i++) {
      for (const r of d.drill(0.05)) {
        if (r.broke) broke++;
        heat += r.heat;
      }
    }
    expect(broke).toBeGreaterThan(0);
    expect(d.stats.drills).toBe(broke);
    expect(heat).toBeCloseTo(Math.min(DRILL.extMax, broke * DRILL.ext), 6);
    expect(d.feverSeconds).toBeCloseTo(before + heat, 6);
    expect(d.feverExt).toBeLessThanOrEqual(DRILL.extMax);
  });

  it('fuel and the chain reset when fever ends; the next fever refills', () => {
    const d = sim((s) => (s.combo = 1));
    toFever(d);
    d.drill(0.5);
    const end = d.tick(FEVER.seconds + DRILL.extMax + 1);
    expect(end.events.some((e) => e.kind === 'feverEnd')).toBe(true);
    expect(d.drillFuel).toBe(0);
    expect(d.feverExt).toBe(0);
    toFever(d);
    expect(d.drillFuel).toBe(DRILL.fuel);
  });

  it('save keeps drill state in fever, drops it outside, and old saves load', () => {
    const d = sim((s) => (s.combo = 1));
    toFever(d);
    d.drill(0.5);
    const raw = JSON.parse(JSON.stringify(d.toSave())) as DigSave;
    const back = sanitizeSave(raw);
    expect(back.drill.fuel).toBeCloseTo(DRILL.fuel - 0.5, 6);
    expect(sanitizeSave({ ...raw, fever: 0 }).drill).toEqual({ fuel: 0, ext: 0 });
    expect(sanitizeSave({ ...raw, drill: { fuel: 99, ext: 99 } }).drill).toEqual({ fuel: DRILL.fuel, ext: DRILL.extMax });
    const old = { ...raw, drill: undefined, stats: { ...raw.stats, drills: undefined } } as unknown as Partial<DigSave>;
    const o = sanitizeSave(old);
    expect(o.stats.drills).toBe(0);
    expect(o.drill.fuel).toBe(0);
  });
});
