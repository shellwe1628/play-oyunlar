// The poster cut-outs of Noodle Archers (store/tools/heroes.mjs): the game's own 3D archers, bosses,
// weapons and islands, seen from cameras the game never takes. Units: px of the simulation (80 = 1 m).
const warm = { rim: 0xffe0a0, rimI: 2.5 };
const world = (theme, o = {}) => ({ w: 1320, h: 2868, backdrop: { theme, span: 720, y: 640, ...o } });
const BOSSES = [
  // [kind, x, y (feet), z, scale, facing, yaw]: 1 + 2 + 3 + 3, bows to the outside
  ['shields', 0, 0, 120, 1.3, 1, 0],
  ['giant', -92, 52, 20, 1.36, -1, -10],
  ['magma', 92, 52, 20, 1.36, 1, 10],
  ['summoner', -138, 156, -110, 1.36, -1, -14],
  ['clock', 0, 150, -90, 1.36, 1, 0],
  ['thorn', 138, 156, -110, 1.36, 1, 14],
  ['warden', -118, 266, -230, 1.4, -1, -10],
  ['tempest', 4, 272, -230, 1.4, -1, 0],
  ['prism', 122, 266, -230, 1.4, 1, 10],
];

export const heroes = {
  meadow: world(0),
  snow: world(1, { y: 560 }),
  dunes: world(2),
  night: world(3),
  lava: world(4),
  castle: world(5),
  jungle: world(6),
  crystal: world(7),
  canyon: world(9),

  // 1: the shot
  aim: { w: 1500, h: 1900, cam: { x: 22, y: 46, span: 262, yaw: 22, pitch: -5, fov: 34 }, light: warm, archers: [{ type: 'player', armour: 3, aim: 40, draw: 0.95, face: ['open', 'grin'] }], props: [{ kind: 'ledge', theme: 0, w: 170, h: 74, seed: 3, x: -22 }] },
  foeA: { w: 1200, h: 1200, cam: { x: 0, y: 52, span: 190, yaw: -16, fov: 34 }, light: warm, archers: [{ type: 'archer', facing: -1, ko: { spin: 40 }, face: ['wide', 'o'] }] },
  foeB: { w: 1000, h: 1000, cam: { x: 0, y: 52, span: 190, yaw: 12, fov: 34 }, light: warm, archers: [{ type: 'jumper', facing: -1, ko: { spin: -70 }, face: ['dizzy', 'o'] }] },
  isle: { w: 1000, h: 800, cam: { x: 0, y: -40, span: 230, yaw: -10, pitch: 6, fov: 24 }, props: [{ kind: 'ledge', theme: 0, w: 190, h: 90, seed: 8 }] },

  // 2: the duel, red against blue
  red: { w: 1500, h: 1600, cam: { x: 14, y: 78, span: 176, yaw: 24, pitch: -5, fov: 38 }, light: { rim: 0xffc0a0, rimI: 5 }, archers: [{ type: 'player', duel: 0, aim: 26, draw: 0.95, face: ['open', 'grin'] }] },
  blue: { w: 1500, h: 1600, cam: { x: -14, y: 78, span: 176, yaw: -24, pitch: -5, fov: 38 }, light: { rim: 0xb8d8ff, rimI: 5 }, archers: [{ type: 'archer', duel: 1, facing: -1, aim: -14, draw: 0.95, face: ['open', 'grin'] }] },

  // 3: the headshot, seen from the one who takes it
  victim: { w: 1500, h: 1500, cam: { x: 0, y: 78, span: 168, yaw: -14, pitch: -6, fov: 46 }, light: { rim: 0xbfe4ff, rimI: 3 }, archers: [{ type: 'shield', facing: -1, ko: { spin: 28, limbs: 1.05 }, face: ['wide', 'o'], id: 14 }] },
  shooter: { w: 1000, h: 1200, cam: { x: 6, y: 22, span: 270, yaw: 14, pitch: 2, fov: 28 }, archers: [{ type: 'player', armour: 5, aim: -30, draw: 0, face: ['happy', 'laugh'], hideArrow: true }], props: [{ kind: 'ledge', theme: 1, w: 130, h: 74, seed: 5 }] },

  // 4: all nine bosses
  bosses: {
    w: 1900, h: 2100, cam: { x: 0, y: 200, span: 580, yaw: 0, pitch: 4, fov: 30 }, light: { rim: 0xff9a5a, rimI: 3 },
    archers: BOSSES.map(([boss, x, y, z, scale, facing, yaw], i) => ({ type: 'boss', boss, x, y, z, scale, facing, yaw, aim: i ? 24 : 12, draw: i < 3 ? 0.7 : 0.35, id: 20 + i, face: ['magma', 'warden', 'prism'].includes(boss) ? undefined : ['open', i % 3 ? 'grin' : 'roar'] })),
  },

  // 5: the weapons
  armed: { w: 1500, h: 1900, cam: { x: 12, y: 66, span: 218, yaw: 24, pitch: -6, fov: 36 }, light: warm, archers: [{ type: 'player', armour: 7, weapon: 'firework', aim: 28, draw: 0.6, face: ['open', 'grin'] }] },
  wCrossbow: { w: 800, h: 800, cam: { x: 0, y: 0, span: 118, yaw: 0, pitch: 0, fov: 24 }, props: [{ kind: 'crossbow', rot: [0, 0, 32], x: 0 }] },
  wSpear: { w: 800, h: 800, cam: { x: 0, y: 0, span: 150, fov: 24 }, props: [{ kind: 'spear', rot: [0, 0, 48], x: 44, y: 49 }] },
  wBoomerang: { w: 800, h: 800, cam: { x: 0, y: 0, span: 72, yaw: 0, pitch: 0, fov: 24 }, props: [{ kind: 'boomerang', rot: [0, 0, 20] }] },
  wSling: { w: 800, h: 800, cam: { x: 0, y: 0, span: 66, yaw: 0, pitch: 0, fov: 24 }, props: [{ kind: 'sling', rot: [0, 0, 12] }] },
  wBow: { w: 800, h: 800, cam: { x: 44, y: 88, span: 96, fov: 20 }, archers: [{ type: 'player', aim: 38, draw: 0.75, gearOnly: true }] },
  wRocket: { w: 800, h: 800, cam: { x: 0, y: 0, span: 100, yaw: 0, fov: 24 }, props: [{ kind: 'rocket', rot: [0, 0, 48] }] },

  // 6: the fork in the road
  scout: { w: 1300, h: 1700, cam: { x: 4, y: 74, span: 205, yaw: -8, pitch: -4, fov: 34 }, light: warm, archers: [{ type: 'player', armour: 4, aim: -34, draw: 0, face: ['open', 'smile'], hideArrow: true }] },

  // 7: the chest's lucky owner
  joy: { w: 1300, h: 1500, cam: { x: 0, y: 62, span: 235, yaw: 8, pitch: -6, fov: 34 }, light: { rim: 0xffd257, rimI: 5, from: [2, 10, 12] }, archers: [{ type: 'player', armour: 2, aim: 40, draw: 0, ko: { spin: -8, limbs: 0.95 }, face: ['happy', 'laugh'] }] },

  // 8: fireworks over the caldera
  blaster: { w: 1500, h: 1800, cam: { x: 12, y: 42, span: 250, yaw: 20, pitch: -7, fov: 36 }, light: { sun: 0xffc48a, sunI: 3, sky: 0xffb08a, ground: 0x6a2a22, hemiI: 1.3, rim: 0xff7a2a, rimI: 6 }, archers: [{ type: 'player', armour: 8, weapon: 'firework', aim: 44, draw: 0.5, face: ['open', 'laugh'], hideArrow: true }], props: [{ kind: 'ledge', theme: 4, w: 160, h: 74, seed: 4, x: -18 }] },
  foeC: { w: 1100, h: 1100, cam: { x: 0, y: 52, span: 190, yaw: -10, fov: 34 }, light: { sun: 0xffc48a, sky: 0xffb08a, ground: 0x6a2a22, rim: 0xff7a2a, rimI: 6 }, archers: [{ type: 'armored', facing: -1, ko: { spin: 70 } }] },
  foeD: { w: 1100, h: 1100, cam: { x: 0, y: 52, span: 190, yaw: 16, fov: 34 }, light: { sun: 0xffc48a, sky: 0xffb08a, ground: 0x6a2a22, rim: 0xff7a2a, rimI: 6 }, archers: [{ type: 'imp', facing: 1, ko: { spin: 150 }, face: ['wide', 'o'] }] },
};
