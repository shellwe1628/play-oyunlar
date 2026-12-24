/**
 * The duel (pure): two archers on two islands, one shot each in turn, best of three rounds.
 * `createWorld({ duel })` builds a duel world: `w.player` is the left archer (side 0, red),
 * `w.enemies[0]` the right one (side 1, blue), and world.ts hands the tick, the arrows' hits, the
 * aim and the release over to this file. Nothing here runs, draws from an rng or changes a number
 * in any other world.
 *
 * Rules
 * - Both sides have the same bow (the plain one, no upgrades), the same health and the same damage
 *   table (DUEL.damage), against the computer too: only the hand decides. A hit on an arm makes the
 *   next pull sway; a hit on a leg shoves the archer toward its island's back edge, and two of
 *   them push it off.
 * - The first arrow of a round hits for less (DUEL.opening): that takes away what the first shot is
 *   worth. The starter alternates (the other side opens round 2) and a toss opens the last round, so
 *   beginning the match is worth nothing at any skill; what is uneven about a ground (high ground, a
 *   headwind) falls to either side by the seed. Measured in
 *   tests/unit/duel.test.ts.
 * - After DUEL.shots shots each the golden arrow begins: any hit is a knockout, and the islands
 *   drift closer with every shot. The healthier archer shoots first, a tie goes to the round's second
 *   shooter. After DUEL.golden more shots each the healthier archer takes the round (a tie: the
 *   second shooter), so no round goes on for ever.
 * - A shot not loosed in DUEL.clock seconds is lost.
 *
 * Grounds (`groundFor`): the first round is an open field; the second brings wind, high ground or a
 * long shot; the third an island in the middle, drifting islands or a strong wind.
 *
 * The computer (RIVALS, `planRival`) aims at a point it could hit and misses it by a hand's error:
 * each round it starts off by some angle and power, sees where the arrow went and takes a share of
 * that error back (`learn`), with a jitter it never loses. It uses the player's own arcs and bow.
 */
import { createRng, type Rng } from '@oyun/core/pure';
import { newArenaPlay, spawnArena, tickArena, type ArenaPlay, type ArenaSetup } from './arenaplay';
import type { DuelSave } from './arsenal';
import { addVelocity, translateBody } from './body';
import type { HitPart } from './combat';
import { clamp, minLaunchSpeed } from './geom';
import type { SaveData } from './meta';
import { hitParts } from './arrow';
import { bowOrigin, PARTS, PT } from './ragdoll';
import { storedDayHolds } from './shop';
import { TUNING } from './tuning';
import {
  arcClear,
  arrowSpeed,
  knockOut,
  ledgeHit,
  makeArcher,
  pushBody,
  setFeetPinned,
  solveWithWind,
  spawnArrow,
  stickTo,
  targetPoint,
  trimStuck,
  updateArcher,
  updateArrows,
  type Archer,
  type Arrow,
  type KoCause,
  type World,
} from './world';

export type Side = 0 | 1;
/** 'arena': the online match (arena.ts) played on the duel's stage (arenaplay.ts). */
export type DuelKind = 'rival' | 'two' | 'arena';
export type DuelStage = 'lobby' | 'intro' | 'round' | 'turn' | 'aim' | 'cast' | 'fly' | 'settle' | 'down' | 'won';
export type GroundId = 'open' | 'wind' | 'high' | 'far' | 'tower' | 'drift' | 'storm';

export const other = (s: Side): Side => (s === 0 ? 1 : 0);

/** Every number of the duel's rules in one place. */
export const DUEL = {
  hp: 100,
  /** damage by the part hit: a head and anything else, or three body hits, are a knockout */
  damage: { head: 75, body: 45, arm: 30, leg: 30, weak: 75 } as Record<HitPart, number>,
  /** the round's first arrow counts this much (damage and shove) */
  opening: 0.7,
  /** px a hit shoves the archer toward the edge behind it (two leg hits push it off) */
  shove: { head: 6, body: 12, arm: 6, leg: 40, weak: 6 } as Record<HitPart, number>,
  /** arm hit: how far the next pull sways, rad, and how fast, rad/s */
  sway: 0.05,
  swaySpeed: 4.2,
  /** rounds to win, and shots each before the golden arrow */
  wins: 2,
  shots: 3,
  /** golden arrow: shots each at most, px the islands close in per shot, and the nearest they come */
  golden: 6,
  closeIn: 70,
  nearest: 270,
  /** seconds to loose a shot */
  clock: 15,
  /** an arrow that ends this close to the head without a hit is a near miss, px */
  near: 62,
  /** stage lengths, seconds */
  intro: 1.6,
  round: 1.5,
  turn: 0.7,
  settle: 0.75,
  settleHit: 1.25,
  down: 2.7,
  won: 2.4,
  /** the islands: size, and how far the archer stands from the edge behind it */
  ledgeW: 190,
  ledgeH: 96,
  backEdge: 78,
  leftX: 130,
  baseY: 700,
} as const;

export interface Ground {
  id: GroundId;
  /** px between the two archers */
  dist: number;
  /** px the right archer stands above the left one (negative: below) */
  high: number;
  /** wind, px/s² (+ = to the right) */
  wind: number;
  /** drifting islands: how far they bob up and down, px (opposite ways) */
  bob: number;
  /** an island floats in the middle */
  tower: boolean;
}

export interface DuelState {
  kind: DuelKind;
  /** index in RIVALS, -1 with two players */
  rival: number;
  stage: DuelStage;
  /** seconds in this stage */
  t: number;
  /** 0 … 2 */
  round: number;
  /** rounds won, [left, right] */
  wins: [number, number];
  ground: Ground;
  /** who shot first in the match's first round, and in this one */
  starter: Side;
  first: Side;
  /** who shoots now */
  side: Side;
  /** shots taken in this round */
  shots: [number, number];
  golden: boolean;
  /** golden arrow: shots taken since it began, and who began it */
  goldenShots: number;
  goldenFirst: Side;
  /** seconds left to loose the shot */
  clock: number;
  /** the arrow in the air (`seq`), -1 none; what it did */
  arrow: number;
  hit: boolean;
  /** its closest pass by the other's head, px */
  closest: number;
  /** winner of the round just ended, and of the match (-1: not yet) */
  roundWinner: -1 | Side;
  winner: -1 | Side;
  /** how the last round ended */
  cause: KoCause | 'points' | null;
  /** an arm hit: this side's next pull sways */
  shaky: [boolean, boolean];
  /** each side's last shot this round (the HUD marks it on the pull) */
  last: [{ angle: number; power: number } | null, { angle: number; power: number } | null];
  /** the match's numbers for the result, [left, right] */
  loosed: [number, number];
  landed: [number, number];
  heads: [number, number];
  /** drifting islands: phase, and the height each ledge bobs about */
  theta: number;
  homeY: [number, number];
  /** golden arrow: px each island still has to glide inward */
  glide: number;
  rng: Rng;
  ai: RivalMind;
  /** the online match this world shows, null in a duel */
  arena: ArenaPlay | null;
}

/** What the computer is up to: its hand's error this round and the shot it is drawing. */
export interface RivalMind {
  errA: number;
  errP: number;
  /** the shot being drawn */
  angle: number;
  power: number;
  think: number;
  draw: number;
  from: number;
}

export interface DuelOptions {
  kind: DuelKind;
  /** index in RIVALS (kind 'rival') */
  rival?: number;
  /** wait on the field until `beginDuel` (the menu's rival picker shows the two of them there) */
  lobby?: boolean;
  /** kind 'arena': the match to show, and the side this phone plays */
  arena?: ArenaSetup;
}

// ---------------------------------------------------------------- rivals

export type RivalId = 'pip' | 'lokum' | 'gale' | 'pan' | 'altay';

export interface Rival {
  id: RivalId;
  /** the world the duel is fought in (theme index) */
  theme: number;
  /** its first shot of a round is off by about this, rad, and by this share of the power */
  angle: number;
  power: number;
  /** the share of its error it takes back after seeing an arrow land */
  learn: number;
  /** what never goes away, rad and power share */
  jitter: number;
  jitterP: number;
  /** how often it goes for the head */
  heads: number;
  /** how much of the wind it reads */
  wind: number;
  /** seconds it looks before it draws, and how long the pull takes */
  think: readonly [number, number];
  draw: readonly [number, number];
  /** coins a win pays (DUEL_PAID_PER_DAY a day) */
  coins: number;
}

export const RIVALS: readonly Rival[] = [
  { id: 'pip', theme: 0, angle: 0.28, power: 0.18, learn: 0.25, jitter: 0.12, jitterP: 0.085, heads: 0, wind: 0.1, think: [0.7, 1.3], draw: [0.9, 1.4], coins: 20 },
  { id: 'lokum', theme: 1, angle: 0.23, power: 0.15, learn: 0.35, jitter: 0.09, jitterP: 0.065, heads: 0.1, wind: 0.4, think: [0.7, 1.2], draw: [0.9, 1.3], coins: 25 },
  { id: 'gale', theme: 5, angle: 0.19, power: 0.125, learn: 0.45, jitter: 0.066, jitterP: 0.048, heads: 0.2, wind: 0.9, think: [0.6, 1.1], draw: [0.8, 1.2], coins: 30 },
  { id: 'pan', theme: 4, angle: 0.15, power: 0.1, learn: 0.55, jitter: 0.046, jitterP: 0.034, heads: 0.35, wind: 0.8, think: [0.5, 1], draw: [0.7, 1.1], coins: 35 },
  { id: 'altay', theme: 9, angle: 0.105, power: 0.07, learn: 0.65, jitter: 0.027, jitterP: 0.021, heads: 0.5, wind: 0.95, think: [0.5, 0.9], draw: [0.7, 1], coins: 40 },
];

/** Arenas of a two-player duel, drawn by the seed: the worlds in which both sides read well. */
const TWO_THEMES = [0, 1, 2, 5, 6, 9] as const;

const mind = (): RivalMind => ({ errA: 0, errP: 0, angle: 0, power: 0, think: 0, draw: 1, from: 0 });

function gauss(r: Rng): number {
  const u = Math.max(1e-9, r.next());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r.next());
}

// ---------------------------------------------------------------- grounds

const SECOND: readonly GroundId[] = ['wind', 'high', 'far'];
const THIRD: readonly GroundId[] = ['tower', 'drift', 'storm'];

export function groundFor(rng: Rng, round: number): Ground {
  const id: GroundId = round <= 0 ? 'open' : (round === 1 ? SECOND : THIRD)[rng.int(0, 2)]!;
  const g: Ground = { id, dist: rng.int(450, 520), high: 0, wind: 0, bob: 0, tower: false };
  const sign = rng.chance(0.5) ? 1 : -1;
  if (id === 'wind') g.wind = sign * rng.int(150, 210);
  else if (id === 'high') {
    g.high = sign * rng.int(130, 190);
    g.dist = rng.int(430, 500);
  } else if (id === 'far') g.dist = rng.int(580, 620);
  else if (id === 'tower') {
    g.tower = true;
    g.dist = rng.int(540, 600);
  } else if (id === 'drift') {
    g.bob = rng.int(55, 80);
    g.dist = rng.int(480, 560);
  } else if (id === 'storm') {
    g.wind = sign * rng.int(240, 290);
    g.dist = rng.int(520, 580);
  }
  return g;
}

// ---------------------------------------------------------------- the world

export function newDuel(opts: DuelOptions, seed: number): DuelState {
  const rng = createRng(seed).fork('duel');
  const two = opts.kind !== 'rival';
  // the player opens against the computer; two players leave it to the toss
  const starter: Side = two && rng.chance(0.5) ? 1 : 0;
  return {
    kind: opts.kind,
    rival: two ? -1 : clamp(Math.floor(opts.rival ?? 0), 0, RIVALS.length - 1),
    stage: opts.lobby ? 'lobby' : 'intro',
    t: 0,
    round: 0,
    wins: [0, 0],
    ground: groundFor(rng, 0),
    starter,
    first: starter,
    side: starter,
    shots: [0, 0],
    golden: false,
    goldenShots: 0,
    goldenFirst: 0,
    clock: DUEL.clock,
    arrow: -1,
    hit: false,
    closest: Infinity,
    roundWinner: -1,
    winner: -1,
    cause: null,
    shaky: [false, false],
    last: [null, null],
    loosed: [0, 0],
    landed: [0, 0],
    heads: [0, 0],
    theta: 0,
    homeY: [0, 0],
    glide: 0,
    rng,
    ai: mind(),
    arena: opts.arena ? newArenaPlay(opts.arena) : null,
  };
}

export const duelArcher = (w: World, s: Side): Archer => (s === 0 ? w.player : w.enemies[0]!);
export const sideOf = (w: World, a: Archer): Side => (a === w.player ? 0 : 1);
/** The archer whose turn it is. */
export const shooter = (w: World): Archer => duelArcher(w, w.duel!.side);
/** A person aims this side (the computer's side is never theirs). */
export const human = (d: DuelState, s: Side): boolean => d.kind === 'two' || s === 0;

/** Sets the field for the match's first round (createWorld calls it once, instead of a wave). */
export function spawnDuel(w: World): void {
  const d = w.duel!;
  if (d.arena) return spawnArena(w, d.arena);
  w.phase = 'play';
  w.theme = d.rival >= 0 ? RIVALS[d.rival]!.theme : TWO_THEMES[d.rng.int(0, TWO_THEMES.length - 1)]!;
  setGround(w);
}

/** Two fresh archers on this round's ground. */
function setGround(w: World): void {
  const d = w.duel!;
  const g = d.ground;
  const y: [number, number] = [DUEL.baseY + g.high / 2, DUEL.baseY - g.high / 2];
  const x: [number, number] = [DUEL.leftX, DUEL.leftX + g.dist];
  const front = DUEL.ledgeW - DUEL.backEdge;
  w.ledges.length = 0;
  w.ledges.push({ x: x[0] - DUEL.backEdge, y: y[0], w: DUEL.ledgeW, h: DUEL.ledgeH }, { x: x[1] - front, y: y[1], w: DUEL.ledgeW, h: DUEL.ledgeH });
  if (g.tower) w.ledges.push({ x: (x[0] + x[1]) / 2 - 55, y: DUEL.baseY - 262, w: 110, h: 120 });
  w.layout = w.ledges.slice(1);
  w.span = Math.max(1, Math.min(1.3, (x[1] + 126) / 720));
  w.wind = g.wind;
  w.wave = d.round + 1;
  for (const a of w.arrows) a.active = false;
  w.player = makeArcher(w, 'player', x[0], y[0], 1, 0);
  w.enemies.length = 0;
  w.enemies.push(makeArcher(w, 'player', x[1], y[1], -1, 1));
  for (const s of [0, 1] as const) {
    const a = duelArcher(w, s);
    a.hp = a.maxHp = DUEL.hp;
    d.homeY[s] = y[s];
    d.shaky[s] = false;
    d.last[s] = null;
    d.shots[s] = 0;
  }
  d.side = d.first;
  d.golden = false;
  d.goldenShots = 0;
  d.theta = 0;
  d.glide = 0;
  d.arrow = -1;
  d.hit = false;
  d.roundWinner = -1;
  d.cause = null;
  // the computer's hand is cold again on every new ground: short one time, long the other
  if (d.rival >= 0) {
    const r = RIVALS[d.rival]!;
    const sign = d.rng.chance(0.5) ? 1 : -1;
    d.ai.errA = sign * r.angle * d.rng.range(0.55, 1.25);
    d.ai.errP = (d.rng.chance(0.5) ? 1 : -1) * r.power * d.rng.range(0.4, 1.25);
  }
}

function go(w: World, stage: DuelStage): void {
  const d = w.duel!;
  d.stage = stage;
  d.t = 0;
  w.phaseT = 0;
}

/** Out of the lobby: the versus intro starts. False when the duel is not waiting. */
export function beginDuel(w: World): boolean {
  if (w.duel?.stage !== 'lobby') return false;
  go(w, 'intro');
  return true;
}

/** A tap: past the versus intro and the round's banner. False when there is nothing to skip. */
export function skipDuel(w: World): boolean {
  const d = w.duel;
  if (!d || d.arena || w.phase !== 'play') return false;
  if (d.stage === 'intro') startRound(w);
  else if (d.stage === 'round' && d.t > 0.25) startTurn(w);
  else return false;
  return true;
}

function startRound(w: World): void {
  const d = w.duel!;
  go(w, 'round');
  w.events.push({ t: 'duelRound', round: d.round, ground: d.ground.id, first: d.first });
}

function startTurn(w: World): void {
  const d = w.duel!;
  go(w, 'turn');
  d.arrow = -1;
  d.hit = false;
  d.closest = Infinity;
  d.clock = DUEL.clock;
  w.events.push({ t: 'duelTurn', side: d.side, golden: d.golden, shot: d.shots[d.side] + 1 });
}

/** One tick of a duel (world.ts `tick` hands over here after its clocks). */
export function tickDuel(w: World): void {
  const d = w.duel!;
  if (d.arena) return tickArena(w, d.arena);
  const dt = TUNING.dt;
  d.t += dt;
  driftLedges(w, dt);
  for (const s of [0, 1] as const) {
    const a = duelArcher(w, s);
    // the sway of a hurt arm lasts until that side has shot
    if (d.shaky[s] && a.alive) a.wobble = 1;
    updateArcher(w, a);
  }
  updateArrows(w);
  if (w.phase !== 'play') return;
  switch (d.stage) {
    case 'intro':
      if (d.t >= DUEL.intro) startRound(w);
      break;
    case 'round':
      if (d.t >= DUEL.round) startTurn(w);
      break;
    case 'turn':
      if (d.t >= DUEL.turn) {
        go(w, 'aim');
        if (!human(d, d.side)) planRival(w);
      }
      break;
    case 'aim':
      if (!human(d, d.side)) playRival(w);
      else {
        d.clock -= dt;
        if (d.clock <= 0) {
          d.clock = 0;
          shooter(w).draw = 0;
          d.shots[d.side] += 1;
          w.events.push({ t: 'duelLate', side: d.side });
          go(w, 'settle');
        }
      }
      break;
    case 'fly': {
      const a = w.arrows.find((x) => x.active && x.seq === d.arrow);
      if (a && a.state === 0) {
        const h = duelArcher(w, other(d.side)).body;
        d.closest = Math.min(d.closest, Math.hypot(a.x - h.x[PT.head]!, a.y - h.y[PT.head]!));
      } else {
        if (!d.hit && d.closest < DUEL.near) {
          const h = duelArcher(w, other(d.side)).body;
          w.events.push({ t: 'duelNear', side: other(d.side), x: h.x[PT.head]!, y: h.y[PT.head]! });
        }
        go(w, 'settle');
      }
      break;
    }
    case 'settle': {
      // somebody going over the edge is waited for
      const falling = !d.golden && (w.player.falling > 0 || w.enemies[0]!.falling > 0);
      if (d.roundWinner < 0 && !falling && d.t >= (d.hit ? DUEL.settleHit : DUEL.settle)) nextTurn(w);
      break;
    }
    case 'down':
      if (d.t >= DUEL.down) {
        if (d.winner >= 0) go(w, 'won');
        else {
          d.round += 1;
          // the other side opens round 2; a toss opens the last one, so whoever began has no edge
          d.first = d.round === 1 ? other(d.starter) : d.rng.chance(0.5) ? 1 : 0;
          d.ground = groundFor(d.rng, d.round);
          setGround(w);
          startRound(w);
        }
      }
      break;
    case 'won':
      if (d.t >= DUEL.won) {
        w.phase = 'over';
        w.phaseT = 0;
      }
      break;
  }
}

function nextTurn(w: World): void {
  const d = w.duel!;
  if (d.golden) {
    d.goldenShots += 1;
    if (d.goldenShots >= DUEL.golden * 2) {
      const a = w.player.hp;
      const b = w.enemies[0]!.hp;
      endRound(w, a > b ? 0 : b > a ? 1 : other(d.first), 'points');
      return;
    }
    d.side = other(d.side);
    closeIn(w);
  } else if (d.shots[0] >= DUEL.shots && d.shots[1] >= DUEL.shots) {
    d.golden = true;
    const a = w.player.hp;
    const b = w.enemies[0]!.hp;
    d.side = a > b ? 0 : b > a ? 1 : other(d.first);
    d.goldenFirst = d.side;
    // the island in the middle is gone, and nothing bobs any more
    w.ledges.length = 2;
    w.layout = w.ledges.slice(1);
    w.events.push({ t: 'duelGolden', side: d.side });
    closeIn(w);
  } else d.side = other(d.side);
  startTurn(w);
}

/** Golden arrow: both islands glide toward each other. */
function closeIn(w: World): void {
  const d = w.duel!;
  const gap = w.enemies[0]!.anchorX - w.player.anchorX - 2 * d.glide;
  d.glide += Math.max(0, Math.min(DUEL.closeIn, gap - DUEL.nearest)) / 2;
}

function endRound(w: World, winner: Side, cause: KoCause | 'points'): void {
  const d = w.duel!;
  if (d.roundWinner >= 0) return;
  d.roundWinner = winner;
  d.cause = cause;
  d.wins[winner] += 1;
  if (d.wins[winner] >= DUEL.wins) d.winner = winner;
  go(w, 'down');
  w.events.push({ t: 'duelDown', winner, cause, match: d.winner >= 0 });
}

/** Moves a ledge and everything that stands or sticks on it. */
function moveLedge(w: World, i: number, dx: number, dy: number): void {
  const L = w.ledges[i];
  if (!L || (dx === 0 && dy === 0)) return;
  L.x += dx;
  L.y += dy;
  const a = duelArcher(w, i as Side);
  if (a.alive && a.falling <= 0) {
    a.anchorX += dx;
    a.stanceX += dx;
    a.anchorY += dy;
    translateBody(a.body, dx, dy);
  }
  for (const ar of w.arrows) {
    if (ar.active && ar.state === 1 && ar.host === i) {
      ar.x += dx;
      ar.y += dy;
    }
  }
}

function driftLedges(w: World, dt: number): void {
  const d = w.duel!;
  if (d.glide > 0) {
    const step = Math.min(d.glide, 70 * dt);
    d.glide -= step;
    moveLedge(w, 0, step, 0);
    moveLedge(w, 1, -step, 0);
  }
  if (d.ground.bob <= 0 || d.stage === 'lobby' || d.stage === 'intro' || d.stage === 'down' || d.stage === 'won') return;
  // (the golden arrow's islands come to rest where they started)
  if (!d.golden) d.theta += 1.35 * dt;
  for (const s of [0, 1] as const) {
    const goal = d.golden ? d.homeY[s] : d.homeY[s] + (s === 0 ? 1 : -1) * d.ground.bob * Math.sin(d.theta);
    const dy = goal - w.ledges[s]!.y;
    moveLedge(w, s, 0, d.golden ? dy * Math.min(1, dt * 3) : dy);
  }
}

// ---------------------------------------------------------------- aiming and loosing

/** An angle in the shooter's own terms: 0 = straight at the other side, negative = up. */
export function ownAngle(a: Archer, angle: number): number {
  const m = a.facing > 0 ? angle : Math.PI - angle;
  return Math.atan2(Math.sin(m), Math.cos(m));
}

/** The same limits for both sides, mirrored (world.ts `aimAt`). */
function clampAngle(a: Archer, angle: number): number {
  const own = clamp(ownAngle(a, angle), -Math.PI * 0.62, Math.PI * 0.3);
  return a.facing > 0 ? own : Math.PI - own;
}

/** A person may pull the string now (the hand-over already shows the pull). */
export function duelCanAim(w: World): boolean {
  const d = w.duel!;
  // (the arena's screen pulls the string itself: arenaplay.ts arenaAim)
  return !d.arena && w.phase === 'play' && human(d, d.side) && (d.stage === 'turn' || d.stage === 'aim') && shooter(w).alive;
}

export function duelCanShoot(w: World): boolean {
  return w.duel!.stage === 'aim' && duelCanAim(w);
}

export function duelAim(w: World, angle: number, power: number): void {
  if (!duelCanAim(w)) return;
  const a = shooter(w);
  a.aim = clampAngle(a, angle);
  a.draw = clamp(power, 0, 1);
}

/** The angle a pull really looses at: a hurt arm sways, slowly enough to wait for the moment. */
export function duelAngle(w: World, angle: number): number {
  const d = w.duel!;
  const a = shooter(w);
  const own = clampAngle(a, angle);
  return d.shaky[d.side] ? own + a.facing * Math.sin(w.time * DUEL.swaySpeed) * DUEL.sway : own;
}

export function duelOrigin(w: World, angle: number): { x: number; y: number } {
  const a = shooter(w);
  return bowOrigin(a.stanceX, a.anchorY, angle, a.scale);
}

export function duelShoot(w: World, angle: number, power: number): boolean {
  if (!duelCanShoot(w)) return false;
  loose(w, angle, power);
  return true;
}

function loose(w: World, angle: number, power: number): void {
  const d = w.duel!;
  const a = shooter(w);
  const own = duelAngle(w, angle);
  const speed = arrowSpeed(power);
  const o = duelOrigin(w, own);
  a.aim = own;
  a.draw = 0;
  d.shaky[d.side] = false;
  a.wobble = 0;
  const ar = spawnArrow(w, d.side === 0 ? 'player' : 'enemy', 'arrow', o.x, o.y, Math.cos(own) * speed, Math.sin(own) * speed);
  if (ar) {
    ar.by = a.id;
    ar.primary = true;
    ar.soft = d.shots[0] + d.shots[1] === 0;
    ar.focus = d.golden;
    d.arrow = ar.seq;
  }
  d.shots[d.side] += 1;
  d.loosed[d.side] += 1;
  d.last[d.side] = { angle, power };
  d.hit = false;
  d.closest = Infinity;
  if (d.side === 0) w.events.push({ t: 'shot', x: o.x, y: o.y, angle: own, power, arrows: 1, over: false });
  else w.events.push({ t: 'enemyShot', id: a.id, kind: 'arrow', x: o.x, y: o.y });
  go(w, 'fly');
}

/** The arrow of one side against the other archer and the islands (world.ts `updateArrows`). */
export function duelArrowHits(w: World, a: Arrow, x0: number, y0: number): void {
  const d = w.duel!;
  const e = duelArcher(w, a.owner === 'player' ? 1 : 0);
  // the ledges first: an island in between stops it
  const h = hitParts(e.body, e.scale, PARTS, x0, y0, a.x, a.y);
  if (h) {
    const at = { t: h.t, x: h.x, y: h.y, part: h.part };
    const tip = { x: a.x, y: a.y };
    a.x = at.x;
    a.y = at.y;
    if (ledgeHit(w, a, x0, y0)) return;
    a.x = tip.x;
    a.y = tip.y;
    strike(w, d, a, e, at.part, at.x, at.y);
    return;
  }
  ledgeHit(w, a, x0, y0);
}

function strike(w: World, d: DuelState, a: Arrow, e: Archer, index: number, hx: number, hy: number): void {
  const part = PARTS[index]!;
  const { vx, vy } = a;
  const dt = TUNING.dt;
  const share = a.soft ? DUEL.opening : 1;
  const k = TUNING.impulse;
  pushBody(e.body, hx, hy, vx, vy, k, 70 * e.scale);
  addVelocity(e.body, part.b, vx * k * 0.6, vy * k * 0.6, dt);
  a.scored = true;
  if (!e.alive) {
    stickTo(a, e, e.body, part, hx, hy, 2);
    trimStuck(w, e.id);
    w.events.push({ t: 'bodyThunk', id: e.id, x: hx, y: hy });
    return;
  }
  const from: Side = a.owner === 'player' ? 0 : 1;
  const to = other(from);
  const kind = part.kind;
  d.hit = true;
  d.landed[from] += 1;
  if (kind === 'head') d.heads[from] += 1;
  e.hurt = 0;
  e.body.muscle = Math.min(e.body.muscle, TUNING.hitMuscle);
  if (kind === 'arm') d.shaky[to] = true;
  const dmg = d.golden ? e.hp : DUEL.damage[kind] * share;
  e.hp = Math.max(0, e.hp - dmg);
  const ko = e.hp <= 0;
  // toward the edge behind it; past it there is nothing to stand on
  if (!ko) {
    e.anchorX += Math.sign(vx || 1) * DUEL.shove[kind] * share;
    const L = w.ledges[to]!;
    if (e.anchorX < L.x + 6 || e.anchorX > L.x + L.w - 6) {
      setFeetPinned(e, false);
      e.falling = dt;
      addVelocity(e.body, PT.pelvis, Math.sign(vx || 1) * 150, -90, dt);
    }
  }
  w.events.push({ t: 'hit', id: e.id, part: kind, x: hx, y: hy, dmg: Math.round(dmg), ko, slowmo: kind === 'head' || ko, vx, vy, fire: false, enemy: 'archer', crit: false });
  if (ko) {
    knockOut(w, e, kind === 'head' ? 'head' : 'shot');
    // thrown along the arrow with a hop: it tumbles, and often over the edge behind it
    const kick = TUNING.koKick * 1.15;
    for (let i = 0; i < e.body.n; i++) addVelocity(e.body, i, vx * kick, Math.min(0, vy * kick) - TUNING.koHop, dt);
    addVelocity(e.body, PT.head, vx * kick * 0.8, vy * kick * 0.4, dt);
  }
  stickTo(a, e, e.body, part, hx, hy, 2);
  trimStuck(w, e.id);
}

/** world.ts `knockOut` made the archer limp; the duel's own part of it. */
export function duelKnockOut(w: World, a: Archer, cause: KoCause): void {
  const loser = sideOf(w, a);
  w.events.push({ t: 'ko', id: a.id, x: a.body.x[PT.head]!, y: a.body.y[PT.head]!, cause, coins: 0, enemy: 'archer' });
  if (w.duel!.arena) return;
  endRound(w, other(loser), cause);
}

// ---------------------------------------------------------------- the computer

const LOFTS = [1.14, 1.3, 1.5, 1.8] as const;

/**
 * The shot that would hit (x, y) from side `s` as things stand: the flattest arc that is clear of
 * the islands, else a lob. `loft` = launch speed over the least that gets there.
 */
export function solveDuel(w: World, s: Side, x: number, y: number, windK = 1, loft = 1): { angle: number; power: number; time: number; clear: boolean } {
  const a = duelArcher(w, s);
  const wind = w.wind * windK;
  let best: { angle: number; power: number; time: number } | null = null;
  for (const high of [false, true]) {
    for (const step of LOFTS) {
      let angle = a.facing > 0 ? -0.6 : Math.PI + 0.6;
      let speed: number = TUNING.speedMin;
      let ok = true;
      for (let i = 0; i < 3; i++) {
        const o = bowOrigin(a.stanceX, a.anchorY, angle, a.scale);
        speed = clamp(minLaunchSpeed(x - o.x, y - o.y, TUNING.gravity) * step * loft, TUNING.speedMin, TUNING.speedMax);
        const sol = solveWithWind(o.x, o.y, x, y, speed, wind, high);
        if (sol === null) ok = false;
        else angle = sol;
      }
      if (!ok) continue;
      const o = bowOrigin(a.stanceX, a.anchorY, angle, a.scale);
      const shot = { angle, power: clamp((speed - TUNING.speedMin) / (TUNING.speedMax - TUNING.speedMin), 0, 1), time: Math.abs((x - o.x) / (Math.cos(angle) * speed)) };
      best ??= shot;
      if (arcClear(w, o.x, o.y, angle, speed, x, y, windK)) return { ...shot, clear: true };
    }
  }
  return { ...(best ?? { angle: a.facing > 0 ? -0.7 : Math.PI + 0.7, power: 0.5, time: 1 }), clear: false };
}

/** Where a drifting island will have carried the target `t` seconds from now, px down. */
export function driftAhead(w: World, s: Side, t: number): number {
  const d = w.duel!;
  if (d.ground.bob <= 0 || d.golden) return 0;
  const at = (th: number): number => (s === 0 ? 1 : -1) * d.ground.bob * Math.sin(th);
  return at(d.theta + 1.35 * t) - at(d.theta);
}

/** The computer decides on its shot: the right one, off by its hand's error. */
function planRival(w: World): void {
  const d = w.duel!;
  const r = RIVALS[d.rival]!;
  const m = d.ai;
  // what the last arrow taught it (the error is taken back once it has seen where that went)
  if (d.shots[1] > 0) {
    m.errA *= 1 - r.learn;
    m.errP *= 1 - r.learn;
  }
  m.think = d.rng.range(r.think[0], r.think[1]);
  m.draw = d.rng.range(r.draw[0], r.draw[1]);
  const q = targetPoint(w.player, d.rng.chance(r.heads) ? 'head' : 'chest');
  const wait = m.think + m.draw;
  let shot = solveDuel(w, 1, q.x, q.y, r.wind);
  shot = solveDuel(w, 1, q.x, q.y + driftAhead(w, 0, wait + shot.time) * r.wind - driftAhead(w, 1, wait) * r.wind, r.wind);
  const a = w.enemies[0]!;
  m.from = a.aim;
  m.angle = shot.angle + m.errA + gauss(d.rng) * r.jitter;
  m.power = clamp(shot.power + m.errP + gauss(d.rng) * r.jitterP, 0.02, 1);
}

/** It looks, pulls with a hand that hunts for the angle, holds a breath and lets go. */
function playRival(w: World): void {
  const d = w.duel!;
  const m = d.ai;
  const a = w.enemies[0]!;
  if (d.t < m.think) {
    a.aim = m.from + (m.angle - m.from) * 0.25 * Math.sin((d.t / m.think) * Math.PI * 0.5);
    return;
  }
  const k = Math.min(1, (d.t - m.think) / m.draw);
  const e = 1 - (1 - k) ** 3;
  const hunt = Math.sin(k * 11) * 0.09 * (1 - k) ** 1.5;
  a.aim = clampAngle(a, m.from + (m.angle - m.from) * (0.25 + 0.75 * e) + hunt);
  a.draw = Math.min(1, m.power * e + 0.12 * Math.min(1, k * 4));
  if (k >= 1) loose(w, m.angle, m.power);
}

// ---------------------------------------------------------------- the save

/** wins against the computer that pay coins in one day */
export const DUEL_PAID_PER_DAY = 3;

/** Whether `rival` may be challenged: the first always, each next one once the one before it was beaten. */
export function rivalOpen(s: DuelSave, rival: number): boolean {
  return rival >= 0 && rival < RIVALS.length && (rival === 0 || (s.wins[rival - 1] ?? 0) > 0);
}

/** The rival to propose: the first not beaten yet, else the last. */
export function nextRival(s: DuelSave): number {
  const i = RIVALS.findIndex((_, k) => (s.wins[k] ?? 0) <= 0);
  return i < 0 ? RIVALS.length - 1 : i;
}

/** Paid wins still to be had on `dayKey` (the shop's clock rule, shop.ts `storedDayHolds`). */
export function duelPaidLeft(save: SaveData, dayKey: string): number {
  const s = save.arsenal.duel;
  return Math.max(0, DUEL_PAID_PER_DAY - (storedDayHolds(s.day, dayKey) ? s.paid : 0));
}

export interface DuelOutcome {
  kind: DuelKind;
  rival: number;
  winner: Side;
  wins: [number, number];
  /** coins paid (0 with two players, on a loss, or once the day's paid wins are used up) */
  coins: number;
  /** the first win over this rival: a wooden chest, and the next rival opens */
  first: boolean;
  opened: number;
}

/**
 * What a finished duel leaves in the save: against the computer a win is counted, pays the rival's
 * coins for the first DUEL_PAID_PER_DAY wins of a day, and one wooden chest the first time that
 * rival is beaten (five in all, ever). Two players and a loss write nothing. No run, wave, chapter,
 * record, achievement, quest, rank or daily streak is touched. Null while the duel is not over.
 * `write` false (a test run): the same answer, nothing stored.
 */
export function finishDuel(save: SaveData, w: World, dayKey: string, write = true): DuelOutcome | null {
  const d = w.duel;
  if (!d || w.phase !== 'over' || d.winner < 0) return null;
  const out: DuelOutcome = { kind: d.kind, rival: d.rival, winner: d.winner as Side, wins: [...d.wins], coins: 0, first: false, opened: -1 };
  if (d.kind !== 'rival' || d.winner !== 0) return out;
  const s = save.arsenal.duel;
  out.first = (s.wins[d.rival] ?? 0) <= 0;
  if (out.first && d.rival + 1 < RIVALS.length) out.opened = d.rival + 1;
  if (duelPaidLeft(save, dayKey) > 0) out.coins = RIVALS[d.rival]!.coins;
  if (!write) return out;
  s.wins[d.rival] = (s.wins[d.rival] ?? 0) + 1;
  if (out.coins > 0) {
    if (!storedDayHolds(s.day, dayKey)) {
      s.day = dayKey;
      s.paid = 0;
    }
    s.paid += 1;
    save.coins += out.coins;
  }
  if (out.first) save.arsenal.chests.push('wood');
  return out;
}

/** The coins an arena win worth `prize` pays on `dayKey`: the day's paid wins are shared with the duel. */
export const arenaPaid = (save: SaveData, dayKey: string, prize: number): number => (duelPaidLeft(save, dayKey) > 0 ? prize : 0);

/** An arena match won (arena.ts): counted, and paid as long as the day's paid wins last. Returns the coins. */
export function finishArena(save: SaveData, dayKey: string, prize: number): number {
  const s = save.arsenal.duel;
  const coins = arenaPaid(save, dayKey, prize);
  s.arena += 1;
  if (coins > 0) {
    if (!storedDayHolds(s.day, dayKey)) {
      s.day = dayKey;
      s.paid = 0;
    }
    s.paid += 1;
    save.coins += coins;
  }
  return coins;
}
