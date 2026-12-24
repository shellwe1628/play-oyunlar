import { stageOf } from '../sim/chapters';
/** Arena themes: data and the pure rule that picks one (drawing lives in src/scenes/worlds.ts). */

export type AmbientKind = 'meadow' | 'snow' | 'sand' | 'fireflies' | 'embers' | 'wisps';

export interface Theme {
  id: 'meadow' | 'snow' | 'desert' | 'night' | 'volcano' | 'sky' | 'jungle' | 'crystal' | 'clock';
  skyTop: number;
  skyBottom: number;
  far: number;
  farShade: number;
  near: number;
  nearShade: number;
  sun: number;
  moon: boolean;
  stars: boolean;
  /** ledge: cap (grass/snow/sand/moss), cap highlight, body, body dark, underside, underside dark */
  cap: number;
  capLight: number;
  body: number;
  bodyDark: number;
  under: number;
  underDark: number;
  ambient: AmbientKind;
  /** debris colour for arrows hitting a ledge */
  debris: number;
  /** cloud tint and alpha */
  cloud: number;
  cloudAlpha: number;
  /** dark theme: arrows get a light halo so they read against the sky */
  dark: boolean;
}

export const THEMES: readonly Theme[] = [
  {
    id: 'meadow',
    skyTop: 0x3fb4ff,
    skyBottom: 0xc8f2ff,
    far: 0x9fd8f0,
    farShade: 0x8cc8e4,
    near: 0x7ac7a0,
    nearShade: 0x5fa985,
    sun: 0xfff2a8,
    moon: false,
    stars: false,
    cap: 0x6fdc4f,
    capLight: 0xa6f06e,
    body: 0xa8683a,
    bodyDark: 0x7b4626,
    under: 0x8d7b9c,
    underDark: 0x5f4f70,
    ambient: 'meadow',
    debris: 0xa8683a,
    cloud: 0xffffff,
    cloudAlpha: 0.75,
    dark: false,
  },
  {
    id: 'snow',
    skyTop: 0x6fa6e6,
    skyBottom: 0xeaf6ff,
    far: 0xb4c6e4,
    farShade: 0x93a9d0,
    near: 0x6a8cb8,
    nearShade: 0x3f5f8c,
    sun: 0xfffbe0,
    moon: false,
    stars: false,
    cap: 0xf4fbff,
    capLight: 0xffffff,
    body: 0x8aa3c4,
    bodyDark: 0x627ea6,
    under: 0xb6daf2,
    underDark: 0x7fb0d6,
    ambient: 'snow',
    debris: 0xf4fbff,
    cloud: 0xffffff,
    cloudAlpha: 0.85,
    dark: false,
  },
  {
    id: 'desert',
    skyTop: 0x5a3d8f,
    skyBottom: 0xffa25e,
    far: 0xc8644a,
    farShade: 0xa54d3c,
    near: 0xe39a55,
    nearShade: 0xc27a3e,
    sun: 0xffd88a,
    moon: false,
    stars: false,
    cap: 0xf4c77c,
    capLight: 0xffe2a6,
    body: 0xd98c4a,
    bodyDark: 0xb0613a,
    under: 0x9c5233,
    underDark: 0x7a3d28,
    ambient: 'sand',
    debris: 0xf4c77c,
    cloud: 0xffd2b0,
    cloudAlpha: 0.55,
    dark: false,
  },
  {
    id: 'night',
    skyTop: 0x101640,
    skyBottom: 0x3e4486,
    far: 0x262d63,
    farShade: 0x1e2452,
    near: 0x1a1f45,
    nearShade: 0x12163a,
    sun: 0xf6f1cf,
    moon: true,
    stars: true,
    cap: 0x58b77a,
    capLight: 0x86d89c,
    body: 0x6a6d92,
    bodyDark: 0x4c4f74,
    under: 0x555878,
    underDark: 0x3b3d5c,
    ambient: 'fireflies',
    debris: 0x9a9dc0,
    cloud: 0x6a74b8,
    cloudAlpha: 0.45,
    dark: true,
  },
  {
    // chapter 5: a smoky caldera, a red sun through the ash, lava glowing under the basalt
    id: 'volcano',
    skyTop: 0x2b1022,
    skyBottom: 0xff7a3a,
    far: 0x5a2434,
    farShade: 0x3e1726,
    near: 0x3a2226,
    nearShade: 0x26161a,
    sun: 0xffb05a,
    moon: false,
    stars: false,
    cap: 0x5b4e52,
    capLight: 0x8f7a74,
    body: 0x4a3c40,
    bodyDark: 0x2c2226,
    under: 0x8a3420,
    underDark: 0x4a1a12,
    ambient: 'embers',
    debris: 0x6e5e5e,
    cloud: 0x6a4248,
    cloudAlpha: 0.6,
    dark: true,
  },
  {
    // chapter 6: a citadel above a sea of clouds at sunrise, marble islands with gold seams
    id: 'sky',
    skyTop: 0x3f86f0,
    skyBottom: 0xffe7cc,
    far: 0xe4ecff,
    farShade: 0xc4d2f2,
    near: 0xfafcff,
    nearShade: 0xd8e2f6,
    sun: 0xfff3c4,
    moon: false,
    stars: false,
    cap: 0xf6f9ff,
    capLight: 0xffffff,
    body: 0xe6dcc6,
    bodyDark: 0xc0ae8a,
    under: 0xd9c27e,
    underDark: 0xa48a4c,
    ambient: 'wisps',
    debris: 0xf2eee4,
    cloud: 0xffffff,
    cloudAlpha: 0.92,
    dark: false,
  },
  {
    // chapter 7: a steamy jungle under a green-gold haze, mossy islands hung with vines
    id: 'jungle',
    skyTop: 0x2f8e78,
    skyBottom: 0xdaf3b4,
    far: 0x6fb47e,
    farShade: 0x4b9264,
    near: 0x2f7a4c,
    nearShade: 0x1d5836,
    sun: 0xfff2a0,
    moon: false,
    stars: false,
    cap: 0x52c449,
    capLight: 0x94e26a,
    body: 0x7a5636,
    bodyDark: 0x513822,
    under: 0x4f6e3c,
    underDark: 0x2f4a26,
    ambient: 'meadow',
    debris: 0x6a8a3a,
    cloud: 0xe8ffd8,
    cloudAlpha: 0.6,
    dark: false,
  },
  {
    // chapter 8: a violet cavern lit by glowing crystals, glints drifting in the dark
    id: 'crystal',
    skyTop: 0x140b2c,
    skyBottom: 0x4c2c7e,
    far: 0x2f205c,
    farShade: 0x201544,
    near: 0x27194c,
    nearShade: 0x170f31,
    sun: 0xd6c6ff,
    moon: false,
    stars: true,
    cap: 0x7ee6ff,
    capLight: 0xc6f8ff,
    body: 0x5a4a8c,
    bodyDark: 0x3a2e64,
    under: 0x8c5ad2,
    underDark: 0x4a2e82,
    ambient: 'fireflies',
    debris: 0xa0e8ff,
    cloud: 0x5c3c8c,
    cloudAlpha: 0.4,
    dark: true,
  },
  {
    // chapter 9: a clockwork keep at dusk, brass platforms on great turning wheels
    id: 'clock',
    skyTop: 0x4a3a6c,
    skyBottom: 0xf2b26e,
    far: 0x8c6a6c,
    farShade: 0x6a4a5c,
    near: 0x5a4a4c,
    nearShade: 0x3a2e36,
    sun: 0xffd88e,
    moon: false,
    stars: false,
    cap: 0xc99a48,
    capLight: 0xf2ca72,
    body: 0x7a6a64,
    bodyDark: 0x4e4242,
    under: 0x9a7a3a,
    underDark: 0x5e4a26,
    ambient: 'wisps',
    debris: 0xc8a060,
    cloud: 0xf2b8a0,
    cloudAlpha: 0.55,
    dark: false,
  },
];

/** Theme of a wave: changes every five waves; the daily run starts from a date-picked one. */
/** World theme of a wave: each chapter is its own world; endless changes world every chapter-length. */
export function themeIndex(wave: number): number {
  return stageOf(wave).theme;
}

