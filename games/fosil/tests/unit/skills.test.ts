import { memoryStorage, createSaveStore } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, SAVE_VERSION, saveOptions } from '../../src/save';
import { DRILL, FEVER, FOSSILS, GOLDEN, LAYERS, PITY } from '../../src/sim/data';
import { DigSim, defaultSave, type DigSave } from '../../src/sim/dig';
import { effectiveLuck } from '../../src/sim/loot';
import { branchSkills, coresEarned, coresSpent, CORES, SKILL_BRANCHES, SKILLS, skillStep, type SkillId } from '../../src/sim/skills';
import { SKILL_TEXT_KEYS } from '../../src/scenes/skillText';
import { STRINGS } from '../../src/strings';

/** A dig with `cores` to spend and the changes `edit` makes. */
function withCores(cores: number, edit: (s: DigSave) => void = () => undefined): DigSim {
  const s = defaultSave();
  s.coreGifts = cores;
  edit(s);
  return new DigSim(5, s);
}
const max = (...ids: SkillId[]) => Object.fromEntries(ids.map((id) => [id, SKILLS.find((k) => k.id === id)!.cost.length]));

describe('fossil cores', () => {
  it('follow from the museum, so an older save has them waiting', () => {
    const s = defaultSave();
    s.discovered = FOSSILS.filter((f) => f.layer === 0).map((f) => f.id);
    s.expedition.count = 2;
    s.rank = 3;
    const sim = new DigSim(1, s);
    expect(sim.cores).toBe(s.discovered.length * CORES.species + CORES.set + 3 * CORES.rank + 2 * CORES.expedition);
  });

  it('are spent by learning and all come back on a free reset', () => {
    const sim = withCores(9);
    expect(sim.learn('drill-fuel')).toBe(true);
    expect(sim.cores).toBe(7);
    expect(sim.learn('drill-rate')).toBe(true);
    expect(sim.cores).toBe(4);
    expect(sim.resetSkills()).toBe(true);
    expect(sim.cores).toBe(9);
    expect(sim.resetSkills()).toBe(false);
  });

  it('a node opens after the one above it, and nothing is learned on credit', () => {
    const sim = withCores(4);
    expect(sim.learn('luck-glint')).toBe(false);
    expect(sim.learn('luck-base')).toBe(true);
    expect(sim.learn('luck-pity')).toBe(false);
    expect(sim.learn('luck-base')).toBe(false); // 2 left, the second level costs 3
  });

  it('the whole tree is a long goal: a full museum at the top rank does not pay for all of it', () => {
    const all = coresSpent(max(...SKILLS.map((k) => k.id)));
    const museum = coresEarned({ discovered: FOSSILS.map((f) => f.id), sets: LAYERS.map((_, i) => i), rank: 14, expedition: { count: 0 }, coreGifts: 0 });
    expect(all).toBeGreaterThan(museum);
    for (const b of SKILL_BRANCHES) expect(branchSkills(b)).toHaveLength(5);
  });
});

describe('what the tree does', () => {
  it('the luck it adds is the luck shown and the luck rolled', () => {
    const plain = withCores(200);
    const sim = withCores(200, (s) => (s.skills = max('luck-base')));
    expect(sim.baseLuck).toBeCloseTo(plain.baseLuck * 1.09, 9);
    expect(sim.luck).toBe(effectiveLuck(0, sim.baseLuck * sim.comboMult));
    const shown = sim.luck;
    let find = null;
    let at = shown;
    while (!find) {
      at = sim.luck;
      find = sim.tap().find;
    }
    expect(find.luck).toBe(at);
    expect(sim.offlineLuck).toBeCloseTo(effectiveLuck(0, sim.baseLuck), 9);
  });

  it('the guarantee comes exactly when the gauge says', () => {
    const sim = withCores(200, (s) => {
      s.skills = max('luck-base', 'luck-glint', 'luck-pity');
      s.dry = PITY - 30;
    });
    expect(sim.pityAt).toBe(PITY - 30);
    let f = sim.tap().find;
    while (!f) f = sim.tap().find;
    expect(f.pity).toBe(true);
  });

  it('golden blocks give the number of fossils they name', () => {
    for (const top of [false, true]) {
      const sim = withCores(300, (s) => {
        s.block = { kind: 'golden', timer: -1 };
        if (top) s.skills = max(...branchSkills('luck').map((k) => k.id));
      });
      expect(sim.goldenRolls).toBe(GOLDEN.rolls + (top ? 1 : 0));
      let r = sim.tap();
      while (!r.broke) r = sim.tap();
      expect(1 + r.extra.length).toBe(sim.goldenRolls);
    }
  });

  it('a longer, faster drill that finds the weak spot by itself', () => {
    const sim = withCores(300, (s) => {
      s.skills = max(...branchSkills('drill').map((k) => k.id));
      s.fever = FEVER.seconds;
      s.drill = { fuel: 99, ext: 0 };
      s.weak.spot = { x: 0.3, y: 0.3, life: 2 };
    });
    expect(sim.drillFuel).toBeCloseTo(DRILL.fuel + 0.9, 9);
    const hits = sim.drill(0.2, { x: 0.9, y: 0.9 });
    expect(hits).toHaveLength(2); // 13 a second
    expect(hits[0]!.precise).toBe(true);
  });

  it('the helper learns special blocks, the time away and the rush', () => {
    const sim = withCores(300, (s) => {
      s.skills = max(...branchSkills('helper').map((k) => k.id));
      s.levels.assistant = 10;
      s.discovered = FOSSILS.filter((f) => f.layer === 0).map((f) => f.id);
    });
    const plain = withCores(300, (s) => {
      s.levels.assistant = 10;
      s.discovered = FOSSILS.filter((f) => f.layer === 0).map((f) => f.id);
    });
    expect(sim.assistantRate / plain.assistantRate).toBeCloseTo(1.12, 9);
    expect(sim.offlineEfficiency).toBeCloseTo(0.65, 9);
    expect(sim.offlineCap - plain.offlineCap).toBe(1800);
    for (const d of [sim, plain]) {
      d.setClock(1e12);
      expect(d.startRush()).toBe(true);
      for (let t = 0; t < 30; t += 0.1) d.tick(0.1);
    }
    expect(plain.rushBlocks).toBe(0);
    expect(sim.rushBlocks).toBeGreaterThan(0);
  });

  it('survives an expedition', () => {
    const sim = withCores(300, (s) => {
      s.skills = max('luck-base');
      s.unlocked = LAYERS.length - 1;
    });
    expect(sim.expedition()).toBe(true);
    expect(sim.skills['luck-base']).toBe(3);
  });
});

describe('saves', () => {
  it('v3 → v4 keeps the last claim and goes on from the streak', () => {
    const storage = memoryStorage({ 'oyun:fosil:save': JSON.stringify({ v: 3, data: { ...defaultSave(), week: undefined, daily: { day: 20_000, streak: 4 } } }) });
    const sim = new DigSim(1, createSaveStore(saveOptions(storage, 'fosil')).data);
    expect(SAVE_VERSION).toBe(5);
    expect(Object.keys(MIGRATIONS)).toEqual(['1', '2', '3', '4']);
    expect(sim.claimDaily(20_000)).toBeNull();
    expect(sim.claimDaily(20_001)!.index).toBe(4);
  });

  it('drops levels that are out of range, unreachable or never paid for', () => {
    expect(withCores(100, (s) => (s.skills = { 'drill-fuel': 9, 'luck-golden': 1 })).skills).toEqual({ 'drill-fuel': 3 });
    expect(withCores(1, (s) => (s.skills = { 'drill-fuel': 3 })).skills).toEqual({});
  });
});

it('every node has a name and a line in both languages', () => {
  for (const k of SKILLS)
    for (const key of SKILL_TEXT_KEYS(k.id)) {
      expect(STRINGS.en, key).toHaveProperty([key]);
      expect(STRINGS.tr, key).toHaveProperty([key]);
    }
  expect(skillStep({ 'luck-base': 2 }, 'luck-base')).toBeCloseTo(0.06, 9);
});
