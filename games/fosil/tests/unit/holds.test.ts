import { describe, expect, it } from 'vitest';
import { Holds, type HoldWorld } from '../../src/input/Holds';
import { DRILL, FEVER, VEIN } from '../../src/sim/data';
import { DigSim, defaultSave } from '../../src/sim/dig';

const plain: HoldWorld = { drill: false, vein: false, blocked: false };
const fever: HoldWorld = { ...plain, drill: true };
const vein: HoldWorld = { ...plain, vein: true };
const feverVein: HoldWorld = { ...fever, vein: true };

describe('held fingers', () => {
  it('a press is a tap, except on a hard vein outside fever', () => {
    expect(new Holds().press(1, 0, 0, 0, plain)).toBe(true);
    expect(new Holds().press(1, 0, 0, 0, fever)).toBe(true);
    expect(new Holds().press(1, 0, 0, 0, feverVein)).toBe(true);
    expect(new Holds().press(1, 0, 0, 0, vein)).toBe(false);
  });

  it('quick taps in fever stay taps; a hold becomes the drill', () => {
    const h = new Holds();
    h.press(1, 0, 0, 0, fever);
    expect(h.update(DRILL.delay - 0.01, fever).mode).toBeNull();
    expect(h.update(DRILL.delay, fever).mode).toBe('drill');
  });

  it('a vein arriving mid-drill does not stop the drill', () => {
    const h = new Holds();
    h.press(1, 0, 0, 0, fever);
    expect(h.update(1, fever).mode).toBe('drill');
    expect(h.update(1.1, feverVein).mode).toBe('drill');
    // letting go there is not a charged strike
    expect(h.release(1, 1.2, feverVein)).toBeNull();
  });

  it('another finger coming or going does not stop the drill, and it takes over at the end', () => {
    const h = new Holds();
    h.press(1, 10, 10, 0, fever);
    h.press(2, 90, 90, 0.5, fever);
    expect(h.update(1, fever).finger?.id).toBe(1);
    h.release(2, 1, fever);
    expect(h.update(1.1, fever).finger?.id).toBe(1);
    h.press(3, 50, 50, 1.2, fever);
    h.release(1, 1.6, fever);
    expect(h.update(1.6, fever)).toMatchObject({ mode: 'drill', finger: { id: 3 } });
  });

  it('a finger already down joins the drill when fever starts', () => {
    const h = new Holds();
    h.press(1, 0, 0, 0, plain);
    expect(h.update(3, plain).mode).toBeNull();
    expect(h.update(3.01, fever).mode).toBe('drill');
  });

  it('charges a vein from the press, and strikes on release only', () => {
    const h = new Holds();
    h.press(1, 5, 6, 1, vein);
    expect(h.update(1.4, vein)).toMatchObject({ mode: 'charge', charged: expect.closeTo(0.4) as number });
    expect(h.release(2, 1.5, vein)).toBeNull(); // some other finger
    expect(h.release(1, 1.8, vein)).toEqual({ x: 5, y: 6, held: expect.closeTo(0.8) as number });
  });

  it('a finger held from the block before charges after a short wait, also once the fuel is gone', () => {
    const h = new Holds();
    h.press(1, 0, 0, 0, fever);
    h.update(1, feverVein);
    expect(h.update(1.3, vein).mode).toBe('charge');
    const g = new Holds();
    g.press(1, 0, 0, 0, plain);
    g.update(1, vein);
    expect(g.update(1 + VEIN.join - 0.01, vein).mode).toBeNull();
    expect(g.update(1 + VEIN.join, vein).mode).toBe('charge');
  });

  it('a card over the dig, or the vein breaking, drops the charge without a strike', () => {
    for (const w of [{ ...vein, blocked: true }, plain]) {
      const h = new Holds();
      h.press(1, 0, 0, 0, vein);
      expect(h.update(0.5, w).mode).toBeNull();
      expect(h.release(1, 0.6, w)).toBeNull();
    }
    // released in the very frame the card opened, before any update
    const h = new Holds();
    h.press(1, 0, 0, 0, vein);
    expect(h.release(1, 0.5, { ...vein, blocked: true })).toBeNull();
  });

  it('forgets a finger whose release never came', () => {
    const h = new Holds();
    h.press(1, 0, 0, 0, fever);
    h.prune(() => false);
    expect(h.size).toBe(0);
    expect(h.update(5, fever).mode).toBeNull();
  });
});

describe('the drill on a hard vein', () => {
  it('strikes at full strength, where a tap does ×0.25', () => {
    const s = defaultSave();
    s.layer = 4;
    s.unlocked = 4;
    s.block = { kind: 'vein', timer: -1 };
    s.fever = FEVER.seconds;
    s.drill = { fuel: DRILL.fuel, ext: 0 };
    const d = new DigSim(3, s);
    const r = d.drill(0.11)[0]!;
    expect(r.damage).toBeCloseTo(d.digPower * FEVER.damage, 6);
  });
});
