// The poster cut-outs of Fossil Odds (store/tools/heroes.mjs): the game's own fossils, pickaxes and
// assistant, drawn as vectors at poster size.
const fossil = (id, size = 1200) => ({ w: size, h: size, relief: [1, 0.075], items: [{ kind: 'fossil', id, scale: size / 170 }] });
/** a finished giant of the hall; its picture is the giant's box (art/giants.ts) with 30 units round it */
const giant = (id, w, h, k) => ({ w: Math.ceil(w * k), h: Math.ceil(h * k), items: [{ kind: 'giant', id, k }] });
/** the poster fossils: name → id in the museum */
const FOSSILS = {
  crown: 'topsoil-12', ember: 'magma-09', gold: 'cretaceous-08', prism: 'rift-10', skullfire: 'magma-12', skullsea: 'firstseas-12', kingrift: 'crater-11',
  wolf: 'trench-12', amberskull: 'amberforest-12', violet: 'geode-09', trilo: 'firstseas-10', triloblue: 'iceage-10', leaf: 'amberforest-07', bone: 'topsoil-03',
  paw: 'magma-03', claw: 'cretaceous-11', star: 'crater-07', angler: 'rift-11', tooth: 'cretaceous-10', fernblue: 'trench-11', horned: 'iceage-08', geode: 'geode-08', snow: 'saltcaves-01', shell: 'topsoil-10', jade: 'cretaceous-12', bluestar: 'trench-09', greenswirl: 'coalswamp-12', greenskull: 'coalswamp-10',
};
export const heroes = {
  ...Object.fromEntries(Object.entries(FOSSILS).map(([k, id]) => [k, fossil(id, ['crown', 'ember', 'prism', 'skullsea', 'kingrift'].includes(k) ? 1400 : 700)])),
  rex: giant('rex', 806, 560, 3),
  visitor: { w: 660, h: 1060, items: [{ kind: 'visitor', k: 3.33333 }] },
  pick: { w: 1400, h: 1400, relief: [0.8, 0.02], items: [{ kind: 'tex', key: 'pick-4', scale: 11 }] },
  pickgold: { w: 1400, h: 1400, relief: [0.8, 0.02], items: [{ kind: 'tex', key: 'pick-3', scale: 11 }] },
  helper: { w: 1300, h: 1300, relief: [0.5, 0.012], items: [{ kind: 'helper', tier: 4, y: 700, scale: 8.6, arm: 0.35 }] },
  helperup: { w: 1300, h: 1300, relief: [0.5, 0.012], items: [{ kind: 'helper', tier: 4, y: 700, scale: 8.6, arm: -0.9 }] },
};
