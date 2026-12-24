/**
 * The arena (pure): the online match. Two archers far apart, one turn each, a new wind every turn, and
 * power-ups bought with energy. This file is the referee: the phone and the server run the same code
 * on the same numbers and must get the same answer to the last bit. So:
 *
 * - it uses only + − × ÷, Math.sqrt, Math.floor, Math.abs, min and max, which IEEE 754 fixes exactly.
 *   No Math.sin, cos, hypot or pow: engines may differ in their last digit. Angles are whole
 *   milliradians and go through `sincos` below.
 * - a target is a fixed set of capsules on its feet, not the ragdoll (which only plays the result).
 * - a state is plain JSON, and a match is its seed plus the list of actions: `replay` rebuilds it.
 *
 * Rules
 * - 1000 health. A turn: walk up to WALK px, choose power-ups, pull and let go. Energy grows by
 *   ENERGY.turn a turn up to ENERGY.max; four power-ups out of eight are on offer, others next turn.
 * - Damage dealt and taken fills the rage; full, the comet arrow can be shot once, for no energy.
 * - The first arrow of a match counts half (ARENA.opening), and the second to shoot starts with more energy.
 * - Whoever falls off the island or runs out of health loses. From shot STORM on, damage grows, and
 *   after LAST shots the healthier one wins (a tie: the one who shot second).
 * - A turn not played in CLOCK seconds passes; MISSED turns passed in a row lose the match.
 */
import { createRng, type Rng } from '@oyun/core/rng';

export type Side = 0 | 1;
export type PowerId = 'power' | 'triple' | 'again' | 'bomb' | 'shield' | 'calm' | 'heal' | 'ice' | 'comet';
export type HitKind = 'head' | 'body' | 'leg' | 'blast';
export type EndCause = 'hp' | 'fall' | 'points' | 'missed' | 'left';

export const ARENA = {
  /** raise when a rule changes: phone and server must agree on it before a match */
  version: 1,
  hp: 1000,
  damage: { head: 260, body: 170, leg: 125 },
  /** the match's first arrow counts this much: shooting first must be worth nothing */
  opening: 0.5,
  clock: 25,
  missed: 2,
  walk: 60,
  ledgeW: 330,
  ledgeH: 110,
  baseY: 700,
  centre: 360,
  gravity: 1500,
  speedMin: 700,
  speedMax: 1900,
  /** aim limits in the shooter's own terms, milliradians up */
  aimMin: -350,
  aimMax: 1450,
  storm: 14,
  last: 32,
  dt: 1 / 120,
  /** an arrow lives this many steps */
  steps: 660,
  shove: { head: 14, body: 24, leg: 34, blast: 46 },
} as const;
export const ENERGY = { first: [1, 3], turn: 2, max: 6 } as const;
export const RAGE = { max: 100, dealt: 0.06, taken: 0.11 } as const;

export interface Power {
  id: PowerId;
  cost: number;
}
export const POWERS: readonly Power[] = [
  { id: 'power', cost: 2 },
  { id: 'triple', cost: 3 },
  { id: 'again', cost: 4 },
  { id: 'bomb', cost: 3 },
  { id: 'shield', cost: 2 },
  { id: 'calm', cost: 1 },
  { id: 'heal', cost: 3 },
  { id: 'ice', cost: 3 },
];
export const costOf = (id: PowerId): number => POWERS.find((p) => p.id === id)?.cost ?? 0;
/** these change the arrow itself: one of them a turn */
const HEADS: readonly PowerId[] = ['triple', 'bomb', 'ice', 'comet'];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Fighter {
  /** where it stands (its ledge's top is its floor) */
  x: number;
  hp: number;
  energy: number;
  rage: number;
  shield: boolean;
  frozen: boolean;
  missed: number;
  shots: number;
  landed: number;
  dealt: number;
}
export interface ArenaState {
  v: number;
  seed: number;
  theme: number;
  ledges: [Box, Box];
  rocks: Box[];
  f: [Fighter, Fighter];
  side: Side;
  first: Side;
  /** turns begun, from 1; and shots loosed by both */
  turn: number;
  shots: number;
  wind: number;
  offer: PowerId[];
  /** this turn is the second shot 'again' bought */
  bonus: boolean;
  winner: -1 | Side;
  cause: EndCause | null;
}

/** What a player sends: whole numbers only. `a` aim in milliradians up, `p` power 0 … 1000, `m` steps walked, px. */
export interface ShotAction {
  a: number;
  p: number;
  m: number;
  use: PowerId[];
}
export type Action = ShotAction | { pass: true };

export interface FlightEnd {
  kind: 'hit' | 'ground' | 'out';
  part: HitKind | null;
  x: number;
  y: number;
}
export interface Flight {
  /** the path, x0, y0, x1, y1 … one pair per 1/120 s; it ends at `end` */
  path: number[];
  end: FlightEnd;
  dmg: number;
  /** a blast's reach, 0 for a plain arrow; and what it did to the shooter itself */
  blast: number;
  self: number;
}
export interface TurnResult {
  side: Side;
  pass: boolean;
  from: number;
  to: number;
  use: PowerId[];
  aim: number;
  power: number;
  wind: number;
  flights: Flight[];
  heal: number;
  /** px each side was shoved (+ = right) */
  shove: [number, number];
  fell: Side | -1;
  frozen: boolean;
}

// ---------------------------------------------------------------- exact arithmetic

/** sin and cos of whole milliradians by their series: the same bits on every engine. */
export function sincos(mrad: number): [number, number] {
  const x = mrad / 1000;
  const q = x * x;
  let s = x;
  let c = 1;
  let ts = x;
  let tc = 1;
  for (let k = 1; k <= 12; k++) {
    tc = (-tc * q) / ((2 * k - 1) * (2 * k));
    ts = (-ts * q) / (2 * k * (2 * k + 1));
    c += tc;
    s += ts;
  }
  return [s, c];
}
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const other = (s: Side): Side => (s === 0 ? 1 : 0);
const facing = (s: Side): number => (s === 0 ? 1 : -1);

// ---------------------------------------------------------------- a match

const rngFor = (s: { seed: number }, what: string): Rng => createRng(s.seed).fork(`arena:${what}`);
const THEMES = [0, 1, 2, 5, 6, 9] as const;

export function newArena(seed: number): ArenaState {
  const base = { seed: seed >>> 0 };
  const r = rngFor(base, 'ground');
  const dist = r.int(1080, 1300);
  const high = r.chance(0.5) ? r.int(-130, 130) : 0;
  const x: [number, number] = [Math.floor(ARENA.centre - dist / 2), Math.floor(ARENA.centre + dist / 2)];
  const y: [number, number] = [ARENA.baseY + Math.floor(high / 2), ARENA.baseY - Math.floor(high / 2)];
  const ledge = (i: Side): Box => ({ x: x[i] - ARENA.ledgeW / 2, y: y[i], w: ARENA.ledgeW, h: ARENA.ledgeH });
  // nothing, one island in the middle, or two
  const rocks: Box[] = [];
  const kind = r.int(0, 3);
  if (kind === 1 || kind === 2) rocks.push({ x: ARENA.centre - 80 + r.int(-90, 90), y: ARENA.baseY - r.int(120, 230), w: 160, h: 90 });
  else if (kind === 3) for (const side of [-1, 1]) rocks.push({ x: ARENA.centre - 60 + side * 190, y: ARENA.baseY - r.int(60, 210), w: 120, h: 80 });
  const first: Side = r.chance(0.5) ? 1 : 0;
  const fighter = (i: Side): Fighter => ({ x: x[i], hp: ARENA.hp, energy: ENERGY.first[i === first ? 0 : 1], rage: 0, shield: false, frozen: false, missed: 0, shots: 0, landed: 0, dealt: 0 });
  const s: ArenaState = {
    v: ARENA.version, seed: base.seed, theme: THEMES[r.int(0, THEMES.length - 1)]!, ledges: [ledge(0), ledge(1)], rocks, f: [fighter(0), fighter(1)],
    side: first, first, turn: 0, shots: 0, wind: 0, offer: [], bonus: false, winner: -1, cause: null,
  };
  beginTurn(s);
  return s;
}

function beginTurn(s: ArenaState): void {
  s.turn += 1;
  const r = rngFor(s, `turn:${s.turn}`);
  // calm to stormy; a little wind is the usual thing
  const sign = r.chance(0.5) ? 1 : -1;
  s.wind = sign * Math.floor((r.int(0, 100) * r.int(20, 100)) / 100) * (s.shots >= ARENA.storm ? 4 : 3);
  const deck = POWERS.map((p) => p.id);
  s.offer = [];
  while (s.offer.length < 4) s.offer.push(deck.splice(r.int(0, deck.length - 1), 1)[0]!);
}

/** What this side may choose right now (the comet joins when the rage is full). */
export function powersOf(s: ArenaState): PowerId[] {
  const f = s.f[s.side];
  if (s.bonus || f.frozen) return [];
  return f.rage >= RAGE.max ? [...s.offer, 'comet'] : [...s.offer];
}
/** The shield, health and rage this choice needs; false when it cannot be played together. */
export function canUse(s: ArenaState, use: readonly PowerId[]): boolean {
  const open = powersOf(s);
  if (new Set(use).size !== use.length || use.some((id) => !open.includes(id))) return false;
  if (use.filter((id) => HEADS.includes(id)).length > 1) return false;
  return use.reduce((sum, id) => sum + costOf(id), 0) <= s.f[s.side].energy;
}
/** How far this side can walk now, [left, right] px. */
export function walkRange(s: ArenaState): [number, number] {
  const f = s.f[s.side];
  if (s.bonus || f.frozen) return [0, 0];
  const L = s.ledges[s.side];
  return [-Math.max(0, Math.min(ARENA.walk, Math.floor(f.x - L.x - 22))), Math.max(0, Math.min(ARENA.walk, Math.floor(L.x + L.w - 22 - f.x)))];
}

/** Anything from outside → an action that may be played on this state, or null. */
export function readAction(s: ArenaState, v: unknown): Action | null {
  if (s.winner >= 0 || typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (o.pass === true) return { pass: true };
  const { a, p, m } = o;
  const use = o.use as unknown[];
  if (!Number.isInteger(a) || !Number.isInteger(p) || !Number.isInteger(m) || !Array.isArray(use) || use.length > 5) return null;
  const [lo, hi] = walkRange(s);
  if ((a as number) < ARENA.aimMin || (a as number) > ARENA.aimMax || (p as number) < 0 || (p as number) > 1000 || (m as number) < lo || (m as number) > hi) return null;
  if (use.some((id) => typeof id !== 'string') || !canUse(s, use as PowerId[])) return null;
  return { a: (a as number) + 0, p: (p as number) + 0, m: (m as number) + 0, use: [...(use as PowerId[])] };
}

// ---------------------------------------------------------------- flight

/** Where the arrow leaves the bow (ragdoll.ts bowOrigin at the archers' size, in this file's own numbers). */
export function muzzle(s: ArenaState, side: Side, mrad: number): { x: number; y: number } {
  const [sin, cos] = sincos(mrad);
  const up = Math.abs(sin);
  return { x: s.f[side].x + facing(side) * cos * 70, y: s.ledges[side].y - 121.25 + up * 2.5 + 3.75 - sin * 65 };
}
const SHAPE: readonly { part: 'head' | 'body' | 'leg'; y0: number; y1: number; r: number }[] = [
  { part: 'head', y0: -158, y1: -158, r: 34 },
  { part: 'body', y0: -122, y1: -66, r: 25 },
  { part: 'leg', y0: -66, y1: -12, r: 19 },
];

/** Closest squared distance of the step (x0,y0)→(x1,y1), looked at in quarters, to an upright capsule. */
function touches(x0: number, y0: number, x1: number, y1: number, cx: number, ya: number, yb: number, r: number): number {
  for (let i = 0; i <= 4; i++) {
    const k = i / 4;
    const x = x0 + (x1 - x0) * k;
    const y = y0 + (y1 - y0) * k;
    const dx = x - cx;
    const dy = y - clamp(y, ya, yb);
    if (dx * dx + dy * dy <= r * r) return k;
  }
  return -1;
}
const inBox = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/** The arrow's way through the air. `ghost`: it goes through the rocks (the comet). */
export function fly(s: ArenaState, side: Side, mrad: number, power: number, wind: number, ghost = false): { path: number[]; end: FlightEnd } {
  const [sin, cos] = sincos(mrad);
  const v = ARENA.speedMin + ((ARENA.speedMax - ARENA.speedMin) * power) / 1000;
  const o = muzzle(s, side, mrad);
  let { x, y } = o;
  let vx = facing(side) * cos * v;
  let vy = -sin * v;
  const { dt, gravity } = ARENA;
  const path = [x, y];
  const foe = s.f[other(side)];
  const floor = s.ledges[other(side)].y;
  for (let i = 0; i < ARENA.steps; i++) {
    const x0 = x;
    const y0 = y;
    x += vx * dt + 0.5 * wind * dt * dt;
    y += vy * dt + 0.5 * gravity * dt * dt;
    vx += wind * dt;
    vy += gravity * dt;
    let k = 2;
    let end: FlightEnd | null = null;
    for (const c of SHAPE) {
      const t = touches(x0, y0, x, y, foe.x, floor + c.y0, floor + c.y1, c.r);
      if (t >= 0 && t < k) {
        k = t;
        end = { kind: 'hit', part: c.part, x: x0 + (x - x0) * t, y: y0 + (y - y0) * t };
      }
    }
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      if (t >= k) break;
      const px = x0 + (x - x0) * t;
      const py = y0 + (y - y0) * t;
      if (s.ledges.some((b) => inBox(b, px, py)) || (!ghost && s.rocks.some((b) => inBox(b, px, py)))) {
        end = { kind: 'ground', part: null, x: px, y: py };
        break;
      }
    }
    if (!end && (y > ARENA.baseY + 700 || x < -1400 || x > 2120)) end = { kind: 'out', part: null, x, y };
    if (end) {
      path.push(end.x, end.y);
      return { path, end };
    }
    path.push(x, y);
  }
  return { path, end: { kind: 'out', part: null, x, y } };
}

const BLAST = 150;
/** How much of a blast at (x, y) reaches this side's body, 0 … 1. */
function blastAt(s: ArenaState, side: Side, x: number, y: number): number {
  const top = s.ledges[side].y;
  const dx = x - s.f[side].x;
  const dy = y - clamp(y, top - 170, top - 10);
  const d = Math.max(0, Math.sqrt(dx * dx + dy * dy) - 20);
  return d >= BLAST ? 0 : 1 - d / BLAST;
}

// ---------------------------------------------------------------- a turn

/** Plays a checked action (readAction) on the state and says what happened. */
export function play(s: ArenaState, action: Action): TurnResult {
  const side = s.side;
  const foe = other(side);
  const me = s.f[side];
  const you = s.f[foe];
  const res: TurnResult = { side, pass: true, from: me.x, to: me.x, use: [], aim: 0, power: 0, wind: s.wind, flights: [], heal: 0, shove: [0, 0], fell: -1, frozen: false };
  if ('pass' in action) {
    me.missed += 1;
    me.frozen = false;
    if (me.missed >= ARENA.missed) finish(s, foe, 'missed');
    else nextTurn(s, false);
    return res;
  }
  const has = (id: PowerId): boolean => action.use.includes(id);
  const bonus = s.bonus;
  me.missed = 0;
  me.shield = false;
  me.frozen = false;
  me.energy -= action.use.reduce((sum, id) => sum + costOf(id), 0);
  if (has('comet')) me.rage = 0;
  if (has('shield')) me.shield = true;
  if (has('heal')) {
    const to = Math.min(ARENA.hp, me.hp + 170);
    res.heal = to - me.hp;
    me.hp = to;
  }
  me.x += action.m;
  Object.assign(res, { pass: false, to: me.x, use: [...action.use], aim: action.a, power: action.p, wind: has('calm') ? 0 : s.wind });

  const storm = s.shots < ARENA.storm ? 1 : 1 + Math.min(1, 0.1 * (s.shots - ARENA.storm + 1));
  let k = storm * (s.shots === 0 ? ARENA.opening : 1) * (has('power') ? 1.5 : 1) * (bonus ? 0.7 : 1);
  if (has('triple')) k *= 0.55;
  if (has('ice')) k *= 0.8;
  if (has('comet')) k *= 1.8;
  const guard = you.shield ? 0.5 : 1;
  let hits = 0;
  for (const spread of has('triple') ? [0, 45, -45] : [0]) {
    const { path, end } = fly(s, side, action.a + spread, action.p, res.wind, has('comet'));
    const f: Flight = { path, end, dmg: 0, blast: 0, self: 0 };
    let shove = 0;
    if (end.kind === 'hit') {
      f.dmg = ARENA.damage[end.part as 'head' | 'body' | 'leg'] * k * (has('bomb') ? 0.5 : 1);
      shove = ARENA.shove[end.part as 'head' | 'body' | 'leg'];
    }
    if (has('bomb') && end.kind !== 'out') {
      f.blast = BLAST;
      const near = blastAt(s, foe, end.x, end.y);
      f.dmg += 170 * near * k;
      shove = Math.max(shove, ARENA.shove.blast * near);
      f.self = Math.floor(120 * blastAt(s, side, end.x, end.y));
    }
    f.dmg = Math.floor(f.dmg * guard);
    if (f.dmg > 0) {
      hits += 1;
      res.shove[foe] += facing(side) * Math.floor(shove * (you.shield ? 0.5 : 1) * (has('triple') ? 0.5 : 1));
    }
    res.flights.push(f);
  }
  const dmg = Math.min(you.hp, res.flights.reduce((sum, f) => sum + f.dmg, 0));
  const self = Math.min(me.hp - 1, res.flights.reduce((sum, f) => sum + f.self, 0));
  you.hp -= dmg;
  me.hp -= self;
  me.shots += 1;
  s.shots += 1;
  me.dealt += dmg;
  if (hits > 0) {
    me.landed += 1;
    if (has('ice')) res.frozen = you.frozen = true;
  }
  me.rage = Math.min(RAGE.max, Math.floor(me.rage + dmg * RAGE.dealt));
  you.rage = Math.min(RAGE.max, Math.floor(you.rage + dmg * RAGE.taken));
  you.x += res.shove[foe];
  const L = s.ledges[foe];
  if (you.x < L.x + 4 || you.x > L.x + L.w - 4) res.fell = foe;

  if (you.hp <= 0) finish(s, side, 'hp');
  else if (res.fell === foe) finish(s, side, 'fall');
  else if (has('again')) nextTurn(s, true);
  else if (s.shots >= ARENA.last && side !== s.first) finish(s, me.hp > you.hp ? side : you.hp > me.hp ? foe : other(s.first), 'points');
  else nextTurn(s, false);
  return res;
}

function nextTurn(s: ArenaState, again: boolean): void {
  s.bonus = again;
  if (!again) {
    s.side = other(s.side);
    const f = s.f[s.side];
    f.energy = Math.min(ENERGY.max, f.energy + (s.turn < 2 ? 0 : ENERGY.turn));
    beginTurn(s);
  }
}

function finish(s: ArenaState, winner: Side, cause: EndCause): void {
  s.winner = winner;
  s.cause = cause;
}
/** A player gave up or stayed away. */
export function forfeit(s: ArenaState, loser: Side): void {
  if (s.winner < 0) finish(s, other(loser), 'left');
}

/** The match a seed and a list of actions describe; null when an action could not have been played. */
export function replay(seed: number, actions: readonly unknown[]): ArenaState | null {
  const s = newArena(seed);
  for (const raw of actions) {
    const a = readAction(s, raw);
    if (!a) return null;
    play(s, a);
  }
  return s;
}

/** How long the phones take to show a turn, seconds: the server's clock for the next one starts after it. */
export const SHOW = { turn: 0.8, cast: 0.6, use: 0.9, settle: 0.8, settleHit: 1.5 } as const;
export function showTime(r: TurnResult): number {
  if (r.pass) return SHOW.settle + SHOW.turn;
  const air = Math.max(...r.flights.map((f) => f.path.length / 2)) * ARENA.dt;
  return SHOW.cast + (r.use.length > 0 ? SHOW.use : 0) + air + SHOW.settleHit + SHOW.turn;
}

/** A short fingerprint of a state, to see that both ends agree. */
export function digest(s: ArenaState): string {
  const text = JSON.stringify([s.v, s.seed, s.f, s.side, s.turn, s.shots, s.wind, s.offer, s.bonus, s.winner, s.cause]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

// ---------------------------------------------------------------- the computer

/** How good a computer opponent is: the error of its hand (milliradians, power) and its sense for power-ups. */
export interface BotSkill {
  aim: number;
  power: number;
  wits: number;
}
export const BOTS: readonly BotSkill[] = [
  { aim: 85, power: 62, wits: 0.3 },
  { aim: 52, power: 38, wits: 0.6 },
  { aim: 30, power: 22, wits: 0.85 },
  { aim: 15, power: 12, wits: 1 },
];

/** The pull that would hit (px over the foe's floor), found by trying; null when nothing gets there. */
export function solve(s: ArenaState, use: readonly PowerId[] = [], aims: readonly number[] = [620, 780, 940, 480, 1100, 340]): { a: number; p: number } | null {
  const side = s.side;
  const wind = use.includes('calm') ? 0 : s.wind;
  const ghost = use.includes('comet');
  const tx = s.f[other(side)].x;
  const ty = s.ledges[other(side)].y - 100;
  for (const a of aims) {
    let lo = 0;
    let hi = 1000;
    for (let i = 0; i < 11; i++) {
      const p = Math.floor((lo + hi) / 2);
      const { path, end } = fly(s, side, a, p, wind, ghost);
      if (end.kind === 'hit') return { a, p };
      // where it comes down through the target's height
      let x = end.x;
      for (let j = path.length - 2; j >= 2; j -= 2) if (path[j - 1]! <= ty && path[j + 1]! >= ty) { x = path[j]!; break; }
      if ((x - tx) * facing(side) < 0) lo = p;
      else hi = p;
      if (hi - lo < 2) break;
    }
  }
  return null;
}

export function botAction(s: ArenaState, skill: BotSkill, rng: Rng): Action {
  const me = s.f[s.side];
  const use: PowerId[] = [];
  const want: PowerId[] = ['comet', ...(me.hp < 600 ? (['heal'] as const) : []), ...(s.wind * s.wind > 14400 ? (['calm'] as const) : []), 'power', 'triple', 'bomb', 'ice', 'shield', 'again'];
  for (const id of want) if (rng.chance(skill.wits) && canUse(s, [...use, id])) use.push(id);
  const gauss = (): number => (rng.next() + rng.next() + rng.next() - 1.5) * 2;
  const best = solve(s, use) ?? { a: 780, p: 620 };
  // (it walks after it has looked: a small error more)
  const [lo, hi] = walkRange(s);
  const m = rng.chance(0.4) ? rng.int(Math.floor(lo / 2), Math.floor(hi / 2)) : 0;
  return {
    a: clamp(Math.round(best.a + gauss() * skill.aim), ARENA.aimMin, ARENA.aimMax),
    p: clamp(Math.round(best.p + gauss() * skill.power), 0, 1000),
    m: m + 0,
    use,
  };
}
