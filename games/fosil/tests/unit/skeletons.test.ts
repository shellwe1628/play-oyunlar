import { createRng } from '@oyun/core/pure';
import { describe, expect, it } from 'vitest';
import { GIANTS } from '../../src/art/giants';
import { MIGRATIONS } from '../../src/save';
import { LAYERS, RUSH, WEAK } from '../../src/sim/data';
import { defaultSave, DigSim, sanitizeSave as sanitize, type DigSave } from '../../src/sim/dig';
import { luckCap } from '../../src/sim/loot';
import { DUEL } from '../../src/sim/duel';
import { BONES, BONE_TOTAL, bonesFound, bonesLoose, bonesMissing, defaultBones, giantBonus, rollBone, sanitizeBones, SKELETONS, skeletonDone, skeletonOf, TRACE_FULL, traceIn, type BoneSave, type SkeletonId } from '../../src/sim/skeletons';
import { STRINGS } from '../../src/strings';

/** A save with these skeletons finished. */
function built(...ids: SkeletonId[]): BoneSave {
  const b = defaultBones();
  for (const s of SKELETONS) if (ids.includes(s.id)) b.giants[s.id] = { bones: [...s.bones], placed: [...s.bones], awake: true };
  return b;
}
const simWith = (bones: BoneSave, more: Partial<DigSave> = {}): DigSim => new DigSim(5, { ...defaultSave(), ...more, bones });

describe('what there is', () => {
  it('six skeletons of 6 to 9 bones, every layer belongs to exactly one', () => {
    expect(SKELETONS).toHaveLength(6);
    for (const s of SKELETONS) {
      expect(s.bones.length).toBeGreaterThanOrEqual(6);
      expect(s.bones.length).toBeLessThanOrEqual(9);
      expect(new Set(s.bones).size).toBe(s.bones.length);
    }
    LAYERS.forEach((_, l) => expect(SKELETONS.filter((s) => s.layers.includes(l)).map((s) => s.id)).toEqual([skeletonOf(l).id]));
    expect(BONE_TOTAL).toBe(SKELETONS.reduce((n, s) => n + s.bones.length, 0));
  });

  it('every bone is drawn, has a name in both languages, and no drawn piece is an orphan', () => {
    for (const s of SKELETONS) {
      const parts = GIANTS[s.id].parts;
      for (const b of s.bones) {
        expect(parts.some((p) => p.bone === b), `${s.id} ${b}`).toBe(true);
        for (const l of ['en', 'tr'] as const) expect((STRINGS[l] as Record<string, string>)[`bone.${b}`], b).toBeTruthy();
      }
      const ids = new Set(parts.map((p) => p.id));
      expect(ids.size).toBe(parts.length);
      for (const p of parts) {
        expect(s.bones, `${s.id} ${p.id}`).toContain(p.bone);
        if (p.parent) expect(ids.has(p.parent), `${s.id} ${p.id} on ${p.parent}`).toBe(true);
      }
      expect((STRINGS.tr as Record<string, string>)[`giant.${s.id}`]).toBeTruthy();
    }
  });
});

describe('honesty', () => {
  it('with a trace in the ground every block has the printed chance, whatever the luck', () => {
    const rng = createRng(9).fork('t');
    let hits = 0;
    const n = 60_000;
    for (let i = 0; i < n; i++) {
      const b = defaultBones();
      b.since = TRACE_FULL;
      if (rollBone(b, i % LAYERS.length, rng)) hits++;
    }
    const p = 1 / BONES.odds;
    const z = (hits - n * p) / Math.sqrt(n * p * (1 - p));
    expect(Math.abs(z)).toBeLessThan(3.5);
    // and in the running game, at a luck of hundreds
    let blocks = 0;
    let found = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const s = defaultSave();
      s.levels.pick = 40;
      s.levels.luck = 60;
      s.bones.since = TRACE_FULL;
      const sim = new DigSim(seed, s);
      for (let i = 0; i < 200; i++) {
        const r = sim.tap();
        if (r.broke) blocks++;
        if (r.events.some((e) => e.kind === 'bone')) {
          found++;
          break;
        }
      }
    }
    expect(found).toBeGreaterThan(390);
    const z2 = (found - blocks * p) / Math.sqrt(blocks * p * (1 - p));
    expect(Math.abs(z2)).toBeLessThan(3.5);
  });

  it('only missing bones come up, each equally likely; when all are found nothing is rolled', () => {
    const rng = createRng(3).fork('t');
    const first: Record<string, number> = {};
    const runs = 7000;
    for (let i = 0; i < runs; i++) {
      const b = defaultBones();
      const seen: string[] = [];
      while (bonesMissing(b, 'mammoth').length) {
        b.since = TRACE_FULL;
        const f = rollBone(b, 0, rng);
        if (f) seen.push(f.bone);
      }
      expect(new Set(seen).size).toBe(7);
      first[seen[0]!] = (first[seen[0]!] ?? 0) + 1;
      b.since = TRACE_FULL;
      expect(traceIn(b, 0)).toBe(false);
      expect(rollBone(b, 0, { int: () => { throw new Error('rolled for nothing'); } })).toBeNull();
    }
    const e = runs / 7;
    const chi = Object.values(first).reduce((s, x) => s + (x - e) ** 2 / e, 0);
    expect(chi).toBeLessThan(22.5); // six degrees of freedom, 1 in 1,000
  });

  it('between bones the wait is played time, exactly as long as shown', () => {
    const sim = simWith(defaultBones());
    const t = sim.boneTrace(0);
    expect(t).toEqual({ state: 'wait', wait: skeletonOf(0).gap - BONES.headStart, odds: BONES.odds });
    for (let left = t.wait - 1; left > 0; left -= 0.5) sim.tick(Math.min(0.5, left));
    expect(sim.boneTrace(0).state).toBe('wait');
    sim.tick(1.01);
    expect(sim.boneTrace(0).state).toBe('trace');
  });

  it('time away finds no bones and does not shorten the wait', () => {
    const s = defaultSave();
    s.levels.assistant = 30;
    s.levels.pick = 30;
    s.bones.since = TRACE_FULL;
    const sim = new DigSim(4, s);
    const haul = sim.claimOffline(1800);
    expect(haul.blocks).toBeGreaterThan(100);
    expect(bonesFound(sim.bones, 'mammoth')).toHaveLength(0);
    const w = simWith(defaultBones(), { levels: { ...s.levels } });
    const before = w.bones.since;
    w.claimOffline(1800);
    expect(w.bones.since).toBe(before);
  });

  it('the bones have their own rng stream: with and without them the loot is the same', () => {
    const run = (since: number): { ids: string[]; rng: number; bones: number } => {
      const s = defaultSave();
      s.levels.assistant = 6;
      s.bones.since = since;
      const sim = new DigSim(77, s);
      const ids: string[] = [];
      for (let i = 0; i < 3000; i++) {
        const r = sim.tap();
        if (r.find) ids.push(r.find.fossil.id);
        for (const f of sim.tick(0.02).finds) ids.push(f.fossil.id);
      }
      return { ids, rng: sim.toSave().rng, bones: bonesFound(sim.bones, 'mammoth').length };
    };
    const without = run(0);
    const withBones = run(TRACE_FULL);
    expect(withBones.bones).toBeGreaterThan(without.bones);
    expect(withBones.ids).toEqual(without.ids);
    expect(withBones.rng).toBe(without.rng);
  });

  it('the luck printed in the 60 second challenge is never above what a layer`s table allows', () => {
    LAYERS.forEach((_, l) => expect(luckCap(l)).toBeGreaterThanOrEqual(DUEL.luckMax));
  });
});

describe('placing', () => {
  it('takes only a found bone, once, and says when the skeleton is whole', () => {
    const b = defaultBones();
    b.giants.rex = { bones: [...SKELETONS[1]!.bones], placed: [], awake: false };
    const sim = simWith(b);
    expect(sim.looseBones).toBe(8);
    expect(sim.placeBone('mammoth', 'skull')).toBeNull();
    SKELETONS[1]!.bones.forEach((bone, i) => {
      expect(sim.placeBone('rex', bone)).toEqual({ done: i === 7 });
      expect(sim.placeBone('rex', bone)).toBeNull();
    });
    expect(sim.looseBones).toBe(0);
    expect(skeletonDone(sim.bones, 'rex')).toBe(true);
  });
});

describe('bonuses are real', () => {
  it('each changes the number the game uses, by the printed amount, and only that', () => {
    const none = simWith(defaultBones());
    const of = (id: SkeletonId): DigSim => simWith(built(id));
    expect(of('mammoth').offlineEfficiency - none.offlineEfficiency).toBeCloseTo(0.1);
    expect(of('rex').rushSeconds).toBe(RUSH.seconds + 10);
    expect(of('plesio').offlineCap - none.offlineCap).toBe(20 * 60);
    expect(of('longneck').weakStart).toBe(WEAK.mult + 1);
    expect(of('longneck').weakMult - none.weakMult).toBe(1);
    expect(of('flyer').rushEvery).toBe(RUSH.cooldown - 30 * 60);
    expect(of('mammoth').rushEvery).toBe(RUSH.cooldown);
    expect(of('serpent').baseLuck / none.baseLuck).toBeCloseTo(1.1);
    // luck reaches both diggers through baseLuck: the chip on screen stays true
    expect(of('serpent').luck / none.luck).toBeCloseTo(1.1);
    expect(of('serpent').assistantLuck / none.assistantLuck).toBeCloseTo(1.1);
    for (const id of ['mammoth', 'rex', 'plesio', 'longneck', 'flyer'] as const) {
      expect(of(id).baseLuck).toBe(none.baseLuck);
      expect(of(id).digPower).toBe(none.digPower);
    }
    expect(giantBonus(defaultBones(), 'luck')).toBe(1);
  });

  it('a rush runs for the longer time, and an unfinished skeleton gives nothing', () => {
    const b = built('rex');
    const sim = simWith(b);
    const s = SKELETONS[1]!;
    const half = simWith({ ...b, giants: { rex: { bones: [...s.bones], placed: s.bones.slice(1), awake: false } } });
    expect(half.rushSeconds).toBe(RUSH.seconds);
    expect(sim.rushSeconds).toBe(55);
  });
});

describe('the save', () => {
  it('bones and skeletons survive an expedition', () => {
    const s = defaultSave();
    s.unlocked = LAYERS.length - 1;
    s.bones = built('mammoth', 'rex');
    s.bones.giants.plesio = { bones: ['skull', 'tail'], placed: ['tail'], awake: false };
    const sim = new DigSim(8, s);
    const before = structuredClone(sim.bones.giants);
    expect(sim.canExpedition).toBe(true);
    sim.expedition();
    expect(sim.unlocked).toBe(0);
    expect(sim.bones.giants).toEqual(before);
    expect(sim.rushSeconds).toBe(55);
  });

  it('comes back as it was, the bone stream included', () => {
    const s = defaultSave();
    s.bones.since = TRACE_FULL;
    s.levels.pick = 20;
    const a = new DigSim(31, s);
    for (let i = 0; i < 40; i++) a.tap();
    const b = new DigSim(999, JSON.parse(JSON.stringify(a.toSave())) as DigSave);
    const play = (x: DigSim): string[] => {
      const out: string[] = [];
      for (let i = 0; i < 3000; i++) {
        for (const e of x.tap().events) if (e.kind === 'bone') out.push(`${i}:${e.bone.bone}`);
        for (const e of x.tick(0.2).events) if (e.kind === 'bone') out.push(`${i}:${e.bone.bone}`);
      }
      return out;
    };
    const got = play(a);
    expect(got.length).toBeGreaterThan(0);
    expect(play(b)).toEqual(got);
  });

  it('a damaged save is repaired: unknown bones go, placed ones count as found', () => {
    const b = sanitizeBones({ since: NaN, rng: -1.5, giants: { mammoth: { bones: ['skull', 'skull', 'wing', 4], placed: ['tail'], awake: true }, dodo: { bones: ['skull'] }, rex: null } } as never);
    expect(b.since).toBe(BONES.headStart);
    expect(b.rng).toBe(0);
    expect(b.giants).toEqual({ mammoth: { bones: ['skull', 'tail'], placed: ['tail'], awake: false } });
    expect(bonesLoose(b, 'mammoth')).toEqual(['skull']);
    expect(sanitizeBones(undefined)).toEqual(defaultBones());
    expect(sanitizeBones({ since: 1e9 }).since).toBe(TRACE_FULL);
    const d = sanitize({ duel: { best: 5e9, plays: -3 } });
    expect(d.duel).toEqual({ best: 0xfffff, plays: 0 });
  });

  it('a save from before the giants keeps everything and has a trace waiting at once; a new one waits a little', () => {
    const old = defaultSave() as Partial<DigSave>;
    delete old.bones;
    delete old.duel;
    old.dust = 1234;
    old.counts = { 'topsoil-01': [3, 1, 0, 0] };
    old.unlocked = 5;
    old.stats = { ...defaultSave().stats, taps: 900, rolls: 300, playSeconds: 4000 };
    const now = sanitize(MIGRATIONS[4]!(old) as Partial<DigSave>);
    expect(now.dust).toBe(1234);
    expect(now.counts).toEqual(old.counts);
    expect(now.unlocked).toBe(5);
    expect(now.bones).toEqual({ since: TRACE_FULL, giants: {}, rng: 0 });
    expect(new DigSim(1, now).boneTrace(0).state).toBe('trace');
    // an untouched save is a new game
    const fresh = defaultSave() as Partial<DigSave>;
    delete fresh.bones;
    expect(sanitize(MIGRATIONS[4]!(fresh) as Partial<DigSave>).bones.since).toBe(BONES.headStart);
  });
});
