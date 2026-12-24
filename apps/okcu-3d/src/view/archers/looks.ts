/**
 * How each archer is dressed and painted, and the one material they are all drawn with.
 *
 * The model (art/archer.py) is a box of parts whose faces carry colour SLOTS (skin, dye, steel …).
 * A `Look` picks the parts and paints the slots; `buildBody` joins them into a single mesh, so an
 * archer in full plate costs the same one draw call as a bare one. The painted meshes are cached:
 * a wave of the same archers shares one.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Eyes, Mouth } from '@okcu/anim/anim';
import { PALETTE } from '@okcu/textures';
import type { Archer } from '@sim/world';
import type { Assets } from '../../assets';

type Slot =
  | 'skin' | 'blush' | 'hair' | 'ink' | 'white' | 'mouth' | 'tongue'
  | 'dye' | 'dye2' | 'trim' | 'accent' | 'accent2'
  | 'leather' | 'leather2' | 'pants'
  | 'steel' | 'steel2' | 'gold' | 'bone' | 'wood' | 'leaf' | 'glow';
type Paint = Partial<Record<Slot, number>>;

/** colour, metalness, roughness, self-light */
const BASE: Record<Slot, readonly [number, number, number, number]> = {
  skin: [0xf6b88c, 0, 0.62, 0],
  blush: [0xe98269, 0, 0.7, 0],
  hair: [0x7d4424, 0, 0.6, 0],
  ink: [0x24161f, 0, 0.35, 0],
  white: [0xffffff, 0, 0.35, 0.12],
  mouth: [0x7a2230, 0, 0.6, 0],
  tongue: [0xf0707a, 0, 0.5, 0],
  dye: [0xffffff, 0, 0.82, 0],
  dye2: [0xaaaaaa, 0, 0.82, 0],
  trim: [0xfff0cf, 0, 0.8, 0],
  accent: [0xd8343f, 0, 0.78, 0],
  accent2: [0x9c1f30, 0, 0.78, 0],
  leather: [0x84502c, 0, 0.6, 0],
  leather2: [0x563120, 0, 0.62, 0],
  pants: [0x5e4c46, 0, 0.85, 0],
  steel: [0xc9d3e4, 0.88, 0.32, 0],
  steel2: [0x76829a, 0.85, 0.42, 0],
  gold: [0xffbf45, 0.88, 0.3, 0],
  bone: [0xf1e3c4, 0, 0.6, 0],
  wood: [0xa0673a, 0, 0.75, 0],
  leaf: [0x55b83f, 0, 0.7, 0],
  glow: [0xffd84a, 0, 0.5, 0.85],
};

export interface Look {
  /** rim light */
  rim: number;
  bow: number;
  /** parts worn, on top of the plain body */
  parts: readonly string[];
  /** instead of a hat that is knocked off with it (`Archer.helmet`) */
  capped: readonly string[] | null;
  paint: Paint;
  /** the brow (null: none shows) */
  brow: 'hero' | 'foe' | 'boss' | null;
  /** eyes that burn in a visor: no face is drawn but these */
  glare: boolean;
  /** the mouth is under a cloth or a beard */
  noMouth: boolean;
  /** a boss: its head is the weak spot */
  boss: boolean;
}

const BODY = ['head', 'tunic', 'collar', 'armF', 'armB', 'handF', 'handB', 'legF', 'legB', 'bootF', 'bootB', 'footF', 'footB'];
const pair = (n: string): string[] => [`${n}F`, `${n}B`];
const PLATE = [...pair('bracer'), ...pair('greave'), ...pair('sabaton'), ...pair('pauldron'), 'cuirass', 'tassets'];
const BOWS = { wood: 0xb9713a, leaf: 0x58c947, dark: 0x6a4a8c, gold: 0xffc93c, ice: 0x9fe6ff } as const;

const shade = (hex: number, k: number): number => new THREE.Color(hex).multiplyScalar(k).getHex();
/** cloth in the archer's colour, its hems a deeper shade of it */
const cloth = (dye: number, dye2 = shade(dye, 0.5)): Paint => ({ dye, dye2 });

/** The hero: tunic and feathered cap; every level of Tough Noodle is one more piece of plate. */
export function heroLook(armour: number): Look {
  const parts = ['blush', 'freckles', 'quiver', 'scarf', 'scarftail'];
  parts.push(...(armour >= 7 ? ['helm', 'crest'] : ['hair', 'hat_hero']));
  if (armour >= 1) parts.push(...pair('bracer'));
  if (armour >= 2) parts.push(...pair('greave'), ...pair('sabaton'));
  if (armour >= 3) parts.push(...pair('pauldron'));
  parts.push(armour >= 4 ? 'cuirass' : 'strap');
  if (armour >= 5) parts.push('tassets');
  if (armour >= 6) parts.push('gorget');
  if (armour >= 8) parts.push('cape');
  const paint: Paint = { ...cloth(PALETTE.player, 0xb9651a), accent: 0xd93643, accent2: 0x9e2033 };
  // Tough Noodle 10 … 12 gilds the plate, its edges go white
  if (armour >= 10) Object.assign(paint, { steel: 0xffd355, steel2: 0xd08a20, gold: 0xfff6dc });
  return {
    rim: 0xfff0c0,
    bow: BOWS.wood,
    parts: armour >= 6 ? parts.filter((p) => p !== 'scarf') : parts,
    capped: null,
    paint,
    brow: 'hero',
    glare: false,
    noMouth: false,
    boss: false,
  };
}

const foe = (l: Partial<Look> & Pick<Look, 'parts' | 'paint' | 'rim'>): Look => ({ bow: BOWS.wood, capped: null, brow: 'foe', glare: false, noMouth: false, boss: false, ...l });
const boss = (l: Partial<Look> & Pick<Look, 'parts' | 'paint' | 'rim'>): Look =>
  foe({ brow: 'boss', boss: true, ...l, parts: ['mantle', 'cape', ...PLATE, ...pair('spikes'), ...l.parts] });

function bossLook(kind: string | null): Look {
  switch (kind) {
    case 'giant':
      return boss({ rim: 0xffffff, bow: BOWS.ice, parts: ['hair', 'hat_horns', 'beard'], noMouth: true, paint: { ...cloth(0x6fb2f2, 0x2d62b0), skin: 0xb9dcf5, blush: 0x86b6e4, hair: 0xf4fbff, accent: 0x2f5fae, accent2: 0x1d3f7c, trim: 0xf4fbff, bone: 0xe6f3ff, steel: 0xbfe0ff, gold: 0xe8f4ff } });
    case 'summoner':
      return boss({ rim: 0xffe0a0, bow: BOWS.gold, parts: ['hat_turban', 'beard'], noMouth: true, paint: { ...cloth(0xe8a33c, 0x8e4cb8), skin: 0xc98a5a, hair: 0x33202c, accent: 0x8e4cb8, accent2: 0x5c2a80, steel: 0xffc558, trim: 0xf6e6c8, bone: 0xf6e6c8, glow: 0xff5a6e } });
    case 'warden':
      return boss({ rim: 0xb9c4ff, bow: BOWS.dark, parts: ['hat_lantern', 'gorget'], glare: true, paint: { ...cloth(0x4b4fa8, 0x2a2c6a), skin: 0x1e1c38, accent: 0x343a8c, accent2: 0x22265e, steel: 0x8f9cd6, trim: 0x8790c8, bone: 0xb9c4ff, glow: 0xffd976 } });
    case 'magma':
      return boss({ rim: 0xff8a3a, bow: BOWS.dark, parts: ['hat_ember'], glare: true, paint: { ...cloth(0x5a3a3c, 0x33191c), skin: 0x3a2a30, accent: 0xc2371c, accent2: 0x7c1d12, steel: 0x6e5a62, steel2: 0x42343c, gold: 0xff8a2a, trim: 0x5a4148, bone: 0xffa04a, glow: 0xff7a22, pants: 0x33252a } });
    case 'tempest':
      return boss({ rim: 0xfff6c8, bow: BOWS.ice, parts: ['hair', 'hat_halo'], paint: { ...cloth(0x5fb4e8, 0x2c78bc), skin: 0xe6cdbc, hair: 0xf2f7ff, accent: 0x3a86d0, accent2: 0x235a9c, steel: 0xd8ecff, trim: 0xffffff, bone: 0xffffff } });
    case 'thorn':
      return boss({ rim: 0xffb0d8, bow: BOWS.leaf, parts: ['hair', 'hat_leafcrown', 'pod'], paint: { ...cloth(0x3f8a3a, 0x24581f), skin: 0xb4d68c, blush: 0xe888a8, hair: 0xe2609c, accent: 0xff6eb2, accent2: 0xb63a78, steel: 0x7fae4a, steel2: 0x567e2e, gold: 0xffc6dc, trim: 0x86c25a, bone: 0xffd9ea, leaf: 0x66c24a } });
    case 'prism':
      return boss({ rim: 0x9ef0ff, bow: BOWS.ice, parts: ['hat_lantern', 'gorget'], glare: true, paint: { ...cloth(0x7a6ad8, 0x43389a), skin: 0x2a2458, accent: 0x5b4cc0, accent2: 0x3a2f88, steel: 0xb4e6ff, steel2: 0x7f9ee6, trim: 0xc8ecff, bone: 0x9ef0ff, glow: 0x9ef0ff } });
    case 'clock':
      return boss({ rim: 0xffe08a, bow: BOWS.gold, parts: ['helm', 'plume', 'sash', 'gorget'], paint: { ...cloth(0x9a6f36, 0x5e3f1c), skin: 0xe8b184, hair: 0x5a3620, accent: 0xa8322e, accent2: 0x6e1c1e, steel: 0xd9a04a, steel2: 0x8e6426, gold: 0xfff0b8, trim: 0xe8d4a4, bone: 0xf0dcae } });
    default:
      return boss({ rim: PALETTE.bossPlate, bow: BOWS.dark, parts: ['helm', 'hat_horns', 'fangs'], paint: { ...cloth(PALETTE.boss, 0x8c1f30), skin: 0xe9a078, hair: 0x7a1c1c, accent: PALETTE.bossScarf, accent2: 0x4e0c18, steel: 0xd6404c, steel2: 0x86202e, gold: PALETTE.bossPlate, trim: 0x6a3a34, bone: 0xf4e4c2 } });
  }
}

const HAIRS = [0x6b3a22, 0x2f2028, 0xc2703a, 0xd9a648, 0x8a8f9c];
const SKINS = [0xf6b88c, 0xeda876, 0xd29160, 0xa86c45];

/** How an archer is dressed; `armour` = the player's pieces of plate. */
export function lookFor(a: Archer, armour: number): Look {
  // a crowd is not one person: skin and hair vary with the archer
  const who: Paint = { skin: SKINS[(a.id * 7) % SKINS.length]!, hair: HAIRS[(a.id * 5) % HAIRS.length]!, blush: shade(SKINS[(a.id * 7) % SKINS.length]!, 0.72) };
  const cap = ['hair', 'cap_steel'];
  switch (a.type) {
    case 'player':
      return heroLook(armour);
    case 'archer':
      return foe({ rim: 0xd9b8ff, parts: ['hood', 'hood_trim', 'quiver', 'strap'], capped: [...cap, 'quiver', 'strap'], paint: { ...who, ...cloth(PALETTE.archer, 0x5a2f9c), accent: 0xffd36a } });
    case 'shield':
      return foe({ rim: 0xbcd6ff, parts: [...cap, 'gorget', ...pair('bracer')], paint: { ...who, ...cloth(PALETTE.shield, 0x274f9e) } });
    case 'jumper':
      return foe({ rim: 0xd2ffd8, parts: ['hair', 'band', 'mask'], capped: [...cap, 'mask'], noMouth: true, paint: { ...who, ...cloth(PALETTE.jumper, 0x1c7a44), accent: 0xffb52e, accent2: 0xc97a12, pants: 0x2f4a3c } });
    case 'bomber':
      return foe({ rim: PALETTE.bomberGoggle, parts: ['hat_goggles', 'pouch', 'scarf'], capped: ['hair', 'cap_steel', 'pouch', 'scarf'], paint: { ...who, ...cloth(0x6c6e8c, 0x3f4058), accent: 0xf08a30, accent2: 0xa8521a, glow: PALETTE.bomberGoggle } });
    case 'boss':
      return bossLook(a.bossKind);
    case 'healer':
      return foe({ rim: PALETTE.leaf, bow: BOWS.leaf, parts: ['hair', 'hat_leafcrown', 'robe'], capped: [...cap, 'robe'], paint: { ...who, ...cloth(PALETTE.healer, 0x2c8a62), hair: 0xf4ead2, accent: 0xf26d8c } });
    case 'cover':
      return foe({ rim: PALETTE.cream, parts: ['hat_turban', 'mask', 'strap'], capped: [...cap, 'mask', 'strap'], noMouth: true, paint: { ...who, ...cloth(PALETTE.cover, 0x9a5424), accent: 0xf6e9cc, accent2: 0xd8b98a, glow: 0x3ecfc4 } });
    case 'catcher':
      return foe({ rim: 0xffffff, parts: ['hair', 'hat_cap', 'mitt'], capped: [...cap, 'mitt'], paint: { ...who, ...cloth(PALETTE.catcher, 0xb23a24), accent: 0xffffff } });
    case 'ward':
      return foe({ rim: PALETTE.wardGlow, bow: BOWS.dark, parts: ['hat_lantern', 'gorget', ...pair('bracer')], glare: true, paint: { ...cloth(PALETTE.ward, 0x343f94), skin: 0x23234a, steel: 0x9aa8dc, glow: 0xffd976 } });
    case 'elite':
      return foe({ rim: PALETTE.gold, bow: BOWS.gold, parts: ['helm', 'plume', 'sash', 'gorget', ...pair('pauldron'), ...pair('bracer')], paint: { ...who, ...cloth(PALETTE.elite, 0x156a66), accent: 0xe0435a, steel: 0xffc552, gold: 0xfff3cf } });
    case 'imp':
      return foe({ rim: PALETTE.pink, bow: BOWS.dark, parts: ['hat_imphorns', 'impears', 'fangs'], capped: ['cap_steel', 'impears', 'fangs'], paint: { ...cloth(0x6a3a94, 0x43215f), skin: PALETTE.imp, blush: 0xf08ad0, hair: 0x4a2368, accent: 0xffd0e6 } });
    case 'volley':
      return foe({ rim: PALETTE.volleyBand, parts: ['hair', 'band', 'bandolier', 'quiver'], capped: [...cap, 'bandolier', 'quiver'], paint: { ...who, ...cloth(PALETTE.volley, 0x74371a), accent: PALETTE.volleyBand, accent2: 0xc99416 } });
    case 'mage':
      return foe({ rim: PALETTE.mageStar, bow: BOWS.dark, parts: ['hat_wizard', 'beard', 'robe'], capped: ['cap_steel', 'beard', 'robe'], noMouth: true, paint: { ...who, ...cloth(PALETTE.mage, 0x35206e), hair: 0xe9e4f4, accent: 0xe2b53e, glow: PALETTE.mageStar } });
    case 'armored':
      return foe({ rim: 0xcfe2ff, bow: BOWS.dark, parts: ['helm_great', 'gorget', ...PLATE], glare: true, paint: { ...cloth(0x4a5368, 0x2c3344), glow: 0xff8a3a } });
    case 'splitter':
      return foe({ rim: 0xffd84a, bow: BOWS.leaf, parts: ['hair', 'hat_leafcrown', 'pod'], capped: [...cap, 'pod'], paint: { ...cloth(0x7cc24a, 0x43801f), skin: 0xcfe39a, blush: 0xe0a860, hair: 0x4f8f2c, accent: 0xffc933 } });
    case 'turtle':
      return foe({ rim: 0xd8f0a0, parts: ['band', 'shell'], capped: ['cap_steel', 'shell'], paint: { ...cloth(0x4c9a6c, 0x2a6a48), skin: 0xa5d67c, blush: 0x7cb45a, accent: 0xff9a3c, accent2: 0xc0621a, leather: 0x7a5a32 } });
  }
}

// ---------------------------------------------------------------- joining and painting

const cache = new Map<string, THREE.BufferGeometry>();

/** Join parts into one mesh with colour (occlusion baked in), material and skinning per vertex. */
function join(assets: Assets, names: readonly string[], paint: Paint): THREE.BufferGeometry {
  const key = `${names.join()}|${JSON.stringify(paint)}`;
  const known = cache.get(key);
  if (known) return known;
  let nv = 0;
  let ni = 0;
  for (const n of names) {
    for (const p of assets.parts.get(n) ?? []) {
      nv += p.geometry.getAttribute('position').count;
      ni += p.geometry.index!.count;
    }
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const col = new Float32Array(nv * 3);
  const mat = new Float32Array(nv * 3);
  const si = new Uint8Array(nv * 4);
  const sw = new Float32Array(nv * 4);
  const idx = new Uint32Array(ni);
  const c = new THREE.Color();
  const dark = new THREE.Color();
  let v = 0;
  let k = 0;
  for (const n of names) {
    for (const piece of assets.parts.get(n) ?? []) {
      const g = piece.geometry;
      const base = BASE[piece.slot as Slot];
      c.setHex(paint[piece.slot as Slot] ?? base[0]);
      // shade falls into a deeper, warmer tone of the colour, not into grey
      dark.copy(c).multiply(c).multiplyScalar(0.55).lerp(c, 0.12);
      const P = g.getAttribute('position');
      const N = g.getAttribute('normal');
      const S = g.getAttribute('_seg');
      const A = g.getAttribute('_ao');
      const I = g.index!;
      for (let i = 0; i < I.count; i++) idx[k++] = v + I.getX(i);
      for (let i = 0; i < P.count; i++, v++) {
        pos.set([P.getX(i), P.getY(i), P.getZ(i)], v * 3);
        nor.set([N.getX(i), N.getY(i), N.getZ(i)], v * 3);
        const ao = base[3] > 0.5 ? 1 : Math.pow(A.getX(i), 1.35);
        col.set([dark.r + (c.r - dark.r) * ao, dark.g + (c.g - dark.g) * ao, dark.b + (c.b - dark.b) * ao], v * 3);
        mat.set([base[1], base[2], base[3]], v * 3);
        si.set([Math.round(S.getX(i)), Math.round(S.getY(i)), 0, 0], v * 4);
        const w = S.getZ(i);
        sw.set([1 - w, w, 0, 0], v * 4);
      }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
  out.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  cache.set(key, out);
  return out;
}

const NO_EARS = ['hood', 'helm', 'helm_great', 'hat_lantern', 'hat_goggles', 'impears'];
const NO_FRINGE = ['hat_hero', 'cap_steel', 'hat_cap', 'helm'];

/** The body in its clothes; `capped`: the steel cap of a veteran is still on. */
export function buildBody(assets: Assets, look: Look, capped: boolean): THREE.BufferGeometry {
  const worn = capped && look.capped ? look.capped : look.parts;
  const has = (list: readonly string[]): boolean => worn.some((n) => list.includes(n));
  const parts = [...BODY, ...worn];
  if (!has(NO_EARS)) parts.push('ears');
  if (has(['hair']) && !has(NO_FRINGE)) parts.push('hairtop');
  if (!has(['cuirass'])) parts.push('belt');
  return join(assets, parts, look.paint);
}

/** The face for an expression of the animation layer. */
export function buildFace(assets: Assets, look: Look, eyes: Eyes, mouth: Mouth): THREE.BufferGeometry {
  const shut = eyes === 'blink' || eyes === 'closed';
  if (look.glare) return join(assets, [shut || eyes === 'dizzy' ? 'eyes_glowshut' : 'eyes_glow'], look.paint);
  const names = [`eyes_${eyes === 'closed' ? 'blink' : eyes}`];
  if (!look.noMouth) names.push(`mouth_${mouth}`);
  if (look.brow) names.push(`brow_${look.brow}`);
  return join(assets, names, look.paint);
}

// ---------------------------------------------------------------- the material

export interface BodyUniforms {
  uRim: { value: THREE.Color };
  uFlash: { value: number };
  uFlashCol: { value: THREE.Color };
}

export function newBodyUniforms(): BodyUniforms {
  return { uRim: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 1, 1) } };
}

let env: THREE.Texture | null = null;
/** metal needs something to reflect: a small studio of its own, whatever the stage does */
export function studio(renderer: THREE.WebGLRenderer): THREE.Texture {
  if (!env) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }
  return env;
}

const HEAD = /* glsl */ `
uniform vec3 uRim;
uniform float uFlash;
uniform vec3 uFlashCol;
varying vec3 vMat;
`;
const FINISH = /* glsl */ `
{
  float fres = 1.0 - saturate(dot(normalize(vViewPosition), normal));
  // a little light of its own, a rim in the archer's colour, then the hit flash
  outgoingLight += diffuseColor.rgb * (0.1 + 0.9 * vMat.z) + uRim * (fres * fres * fres) * 0.38 * (1.0 - vMat.z);
  outgoingLight = mix(outgoingLight, uFlashCol, uFlash);
}
#include <opaque_fragment>
`;

export function archerMaterial(renderer: THREE.WebGLRenderer, uniforms: BodyUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, envMap: studio(renderer), envMapIntensity: 0.9 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec3 aMat;\nvarying vec3 vMat;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;')}`;
    // the studio lights only metal: cloth and skin take the stage's own light
    const maps = THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', 'iblIrradiance += getIBLIrradiance( geometryNormal ) * vMat.x;');
    shader.fragmentShader =
      HEAD +
      shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.y;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;')
        .replace('#include <lights_fragment_maps>', maps)
        .replace('#include <opaque_fragment>', FINISH);
  };
  m.customProgramCacheKey = () => 'okcu-archer';
  return m;
}
