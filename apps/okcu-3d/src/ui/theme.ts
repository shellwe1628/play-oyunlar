/**
 * The look of every menu: a tournament ground on the floating islands. This file is the one place
 * for its colours and materials; the screens import the recipes and only lay things out.
 *
 * - Boards (cards, sheets, the tab beam) are oak: grain, a bevelled edge, a thick side, iron bolts.
 * - Navy is cloth: banners and the pavilion wall behind the tab pages, woven, with a stitched hem.
 * - Gold leaf is for the one thing that matters most on a screen. The other buttons are painted
 *   wood; green paint always means "watch an ad".
 * - Red and white belong to targets, awnings and the wax seals (badges, counts).
 *
 * Light falls from the top left everywhere. The textures (--grain, --planks, --weave, --leaf) come
 * from texture.ts; the small drawn pieces (bolt, rope, stitch, seal) are inline SVG below.
 */

export const CREAM = '#fff3d6';
export const CREAM_DIM = '#d9c7a4';
export const GOLD_TEXT = '#ffd568';
export const ON_GOLD = '#3b1f05';
export const TARGET_RED = '#cf2b3a';
export const GOOD = '#a4ec8a';

/** Wood tones, lit edge to shaded edge, then the side of the board. */
const OAK = ['#8a5932', '#6a4022', '#4c2b14', '#2b160a'] as const;
const WALNUT = ['#5d3a20', '#472a16', '#331c0d', '#1c0e06'] as const;
const BLUE = ['#5577d6', '#3a58b4', '#294292', '#152456'] as const;
const GREEN = ['#5cae5e', '#3d8c47', '#2a6b35', '#133a1c'] as const;
const RED = ['#e05a55', '#c1303b', '#98202f', '#4f0d18'] as const;
type Tone = readonly [string, string, string, string];

const svg = (w: number, h: number, body: string): string => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;

const BOLT = svg(24, 24, `<defs><radialGradient id='a' cx='.36' cy='.3' r='.8'><stop offset='0' stop-color='#d9dbe6'/><stop offset='.35' stop-color='#8b8d9e'/><stop offset='1' stop-color='#2c2b38'/></radialGradient></defs><circle cx='12' cy='13.5' r='10' fill='#120804' opacity='.55'/><circle cx='12' cy='12' r='9' fill='url(#a)'/><circle cx='12' cy='12' r='8.4' fill='none' stroke='#1a1620' stroke-width='1.2'/><path d='M8 14l8-4' stroke='#22202c' stroke-width='2' stroke-linecap='round'/>`);
const ROPE_X = svg(28, 14, `<rect y='1' width='28' height='12' fill='#a97f49'/><path d='M-6 14 6 0h8L2 14zM8 14 20 0h8L16 14zM22 14 34 0h8L30 14z' fill='#e6c78d'/><path d='M2 14 14 0M16 14 28 0' stroke='#5d3f1d' stroke-width='1.6'/><path d='M0 1.4h28' stroke='#fff0c9' stroke-width='1.2' opacity='.5'/><path d='M0 12.6h28' stroke='#3a230c' stroke-width='1.8' opacity='.7'/>`);
const ROPE_Y = svg(14, 28, `<rect x='1' width='12' height='28' fill='#a97f49'/><path d='M14-6 0 6v8L14 2zM14 8 0 20v8l14-12zM14 22 0 34v8l14-12z' fill='#e6c78d'/><path d='M14 2 0 14M14 16 0 28' stroke='#5d3f1d' stroke-width='1.6'/><path d='M1.4 0v28' stroke='#fff0c9' stroke-width='1.2' opacity='.5'/><path d='M12.6 0v28' stroke='#3a230c' stroke-width='1.8' opacity='.7'/>`);
/** Two scallops of the pavilion's awning: cream and red, a gold braid along the hem. */
const AWNING = svg(120, 64, `<defs><linearGradient id='s' x2='0' y2='1'><stop offset='0' stop-color='#1a0820' stop-opacity='.5'/><stop offset='.45' stop-color='#1a0820' stop-opacity='.05'/><stop offset='1' stop-color='#1a0820' stop-opacity='.28'/></linearGradient></defs><path d='M0 0h60v38a30 22 0 0 1-60 0z' fill='#f4e6c6'/><path d='M60 0h60v38a30 22 0 0 1-60 0z' fill='#bf2c39'/><path d='M0 0h60v38a30 22 0 0 1-60 0zM60 0h60v38a30 22 0 0 1-60 0z' fill='url(#s)'/><path d='M2 38a28 20 0 0 0 56 0M62 38a28 20 0 0 0 56 0' fill='none' stroke='#e9b84a' stroke-width='4'/><path d='M2 38a28 20 0 0 0 56 0M62 38a28 20 0 0 0 56 0' fill='none' stroke='#8a5a14' stroke-width='1.2' stroke-dasharray='3 4'/>`);
/** A wax seal: an uneven blob with a pressed rim. */
const SEAL = svg(64, 64, `<defs><radialGradient id='w' cx='.36' cy='.28' r='.85'><stop offset='0' stop-color='#ff7a72'/><stop offset='.4' stop-color='#d32c3a'/><stop offset='1' stop-color='#7f1021'/></radialGradient></defs><path d='M33 3c8-1 12 5 18 9s10 9 9 18 0 14-6 20-11 11-20 10-15 1-21-5S3 43 4 34 3 19 10 12 24 4 33 3z' fill='#3d0711' transform='translate(0 2.5)' opacity='.75'/><path d='M33 2c8-1 12 5 18 9s10 9 9 18 0 14-6 20-11 11-20 10-15 1-21-5S3 42 4 33 3 18 10 11 24 3 33 2z' fill='url(#w)'/><circle cx='32' cy='31' r='20.5' fill='none' stroke='#6f0d1c' stroke-width='2.4' opacity='.65'/><path d='M14 26a19 19 0 0 1 17-14' fill='none' stroke='#ffc0b4' stroke-width='2.4' stroke-linecap='round' opacity='.75'/>`);

const sides = (t: Tone, deep: number): string => `0 ${deep}px 0 ${t[3]},0 ${deep + 1}px 0 1px rgba(10,5,16,.55),0 ${deep + 9}px 18px rgba(8,6,30,.42)`;
const bevel = 'inset 0 2px 0 rgba(255,232,190,.42),inset 2px 0 0 rgba(255,232,190,.14),inset 0 -3px 0 rgba(20,8,2,.42),inset -2px 0 0 rgba(20,8,2,.22)';

const paint = (t: Tone, tex = 'var(--grain)'): string => `${tex},linear-gradient(180deg,${t[0]} 0%,${t[1]} 30%,${t[2]} 100%)`;
const bolted = (inset = 11): string => {
  const c = `var(--bolt) no-repeat`;
  return `${c} left ${inset}px top ${inset}px/18px 18px,${c} right ${inset}px top ${inset}px/18px 18px,${c} left ${inset}px bottom ${inset}px/18px 18px,${c} right ${inset}px bottom ${inset}px/18px 18px`;
};

/** An oak board, plain (small plates) or built of planks with iron bolts (cards and sheets). */
export const OAK_BG = paint(OAK);
export const BOARD_BG = `${bolted()},${paint(OAK, 'var(--planks)')}`;
export const PLANK_BG = paint(OAK, 'var(--planks)');
export const WALNUT_BG = paint(WALNUT);
export const boardShadow = (deep = 8): string => `${bevel},${sides(OAK, deep)}`;
/** Something sunk into a board: a tray, a track, a slot. */
export const SLOT_BG = 'var(--grain),linear-gradient(180deg,#22120a,#38200f)';
export const SLOT_SHADOW = 'inset 0 3px 7px rgba(0,0,0,.6),inset 0 0 0 2px rgba(18,8,3,.6),0 1.5px 0 rgba(255,226,178,.26)';

/** Navy cloth, its hem stitched in gold (`outline` keeps it off the layout). */
export const CLOTH_BG = 'var(--weave),linear-gradient(100deg,rgba(255,255,255,.07) 0 7%,rgba(0,0,20,.13) 16%,rgba(255,255,255,.06) 31%,rgba(0,0,20,.11) 48%,rgba(255,255,255,.07) 63%,rgba(0,0,20,.14) 82%,rgba(255,255,255,.04)),linear-gradient(180deg,#31479f,#22337c 55%,#18255f)';
export const RED_CLOTH_BG = 'var(--weave),linear-gradient(100deg,rgba(255,255,255,.1) 0 8%,rgba(40,0,10,.16) 19%,rgba(255,255,255,.08) 36%,rgba(40,0,10,.14) 55%,rgba(255,255,255,.08) 74%,rgba(40,0,10,.16)),linear-gradient(180deg,#d33d47,#b02533 60%,#8b1828)';
export const HEM = 'outline:2px dashed rgba(255,213,104,.72);outline-offset:-9px';
export const CLOTH_SHADOW = 'inset 0 2px 0 rgba(200,214,255,.25),inset 0 -3px 0 rgba(4,6,34,.4),0 3px 0 #0d163f,0 12px 20px rgba(6,8,36,.42)';

/** Gold leaf over carved wood: hammered, lit from above, with a dark gilded side. */
export const GOLD_BG = 'var(--leaf),linear-gradient(180deg,#fff0ae 0%,#ffd75c 26%,#f3ae2b 66%,#d58716 100%)';
export const goldShadow = (deep = 9): string => `inset 0 3px 0 rgba(255,252,226,.85),inset 0 -4px 0 rgba(140,72,4,.42),inset 0 0 0 2px rgba(255,238,170,.5),0 ${deep}px 0 #8a4f0c,0 ${deep + 1}px 0 2px rgba(40,18,4,.6),0 ${deep + 10}px 20px rgba(20,8,20,.4)`;
export const paintShadow = (tone: 'blue' | 'green' | 'red' | 'walnut', deep = 7): string => `${bevel},${sides({ blue: BLUE, green: GREEN, red: RED, walnut: WALNUT }[tone], deep)}`;
export const BLUE_BG = paint(BLUE);
export const GREEN_BG = paint(GREEN);
export const RED_BG = paint(RED);

/** Carved text: a dark cut under light letters. */
export const CARVED = 'text-shadow:0 2px 0 rgba(20,8,14,.75),0 0 5px rgba(20,8,14,.35)';
/** Gold leaf laid on raised letters (big names and scores only). */
export const LEAF_TEXT = 'background:var(--leaf),linear-gradient(180deg,#fff6cf 8%,#ffdf79 40%,#f0a828 72%,#ffd66b 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 #fff3c0) drop-shadow(0 4px 0 #6e3a08) drop-shadow(0 7px 7px rgba(10,6,30,.55))';

/** Canvas colours for drawings that sit on the boards. */
export const CANVAS = { oak: 0x6a4022, oakDark: 0x4c2b14, slot: 0x2a170b, navy: 0x22337c, cream: 0xfff3d6, gold: 0xf3ae2b } as const;

/** The pavilion behind the tab pages: hanging navy cloth, lit by the sky from the top. */
const PAVILION = 'var(--weave),radial-gradient(ellipse 620px 760px at 50% 34%,rgba(126,160,255,.3),rgba(126,160,255,0)),repeating-linear-gradient(90deg,rgba(4,8,46,.34) 0,rgba(4,8,46,.04) 34px,rgba(170,190,255,.1) 62px,rgba(4,8,46,.02) 92px,rgba(4,8,46,.34) 120px),linear-gradient(180deg,#2c4096,#22327d 45%,#18235c)';

export const THEME_CSS = `
:root{--bolt:${BOLT};--rope-x:${ROPE_X};--rope-y:${ROPE_Y};--awning:${AWNING};--seal:${SEAL}}

/* ---------------- materials, as classes ---------------- */
.ok-oak{background:${BOARD_BG};box-shadow:${boardShadow()};color:${CREAM}}
.ok-cloth{background:${CLOTH_BG};box-shadow:${CLOTH_SHADOW};${HEM};color:${CREAM}}
.ok-slot{background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-rope{position:absolute;width:14px;background:var(--rope-y) repeat-y center top;filter:drop-shadow(0 3px 2px rgba(10,6,24,.45));pointer-events:none}
.ok-rule{height:14px;background:var(--rope-x) repeat-x left center;filter:drop-shadow(0 2px 1px rgba(10,6,24,.45))}

/* ---------------- buttons: gold leaf, painted wood ---------------- */
.ok-face{--deep:7px;isolation:isolate;border:0;color:${CREAM};background:${BLUE_BG};box-shadow:${paintShadow('blue')};${CARVED};transition:transform .11s cubic-bezier(.3,0,.2,1),box-shadow .11s cubic-bezier(.3,0,.2,1),filter .15s}
.ok-face.gold{background:${GOLD_BG};color:${ON_GOLD};box-shadow:${goldShadow(8)};text-shadow:0 1px 0 rgba(255,248,210,.75)}
.ok-face.green{background:${GREEN_BG};box-shadow:${paintShadow('green')}}
.ok-face.red{background:${RED_BG};box-shadow:${paintShadow('red')}}
.ok-face.oak{background:${OAK_BG};box-shadow:${boardShadow(7)}}
.ok-face.down{transform:translateY(6px)!important;box-shadow:${bevel},0 1px 0 #150a10,0 3px 6px rgba(8,6,30,.4)!important}
.ok-face.gold.down{box-shadow:inset 0 3px 0 rgba(255,252,226,.6),inset 0 -4px 0 rgba(140,72,4,.42),0 2px 0 #8a4f0c,0 4px 8px rgba(20,8,20,.4)!important}
.ok-face.off{background:${SLOT_BG};color:#b7a283;box-shadow:${SLOT_SHADOW};text-shadow:none;opacity:1}
.ok-face.done{background:${SLOT_BG};color:${GOOD};box-shadow:${SLOT_SHADOW};text-shadow:none}

/* ---------------- a wax seal: counts and "look here" marks ---------------- */
.ok-seal{display:flex;align-items:center;justify-content:center;min-width:46px;height:46px;background:var(--seal) center/100% 100% no-repeat;color:#fff;font-size:25px;line-height:1;text-shadow:0 -1px 0 rgba(90,6,18,.9);pointer-events:none}

/* ---------------- the pavilion behind the tab pages ---------------- */
.ok-layer .ok-s-pane{isolation:isolate}
.ok-layer .ok-s-pane:not(:empty)::before{content:'';position:absolute;left:-600px;right:-600px;top:-900px;bottom:-900px;background:${PAVILION};background-position:0 0,center,center,center;pointer-events:none;z-index:-1}
`;
