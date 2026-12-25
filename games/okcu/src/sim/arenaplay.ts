/**
 * The arena on stage (pure): shows a match of arena.ts in a duel's world, so the archers, arrows and
 * effects of the renderer play it as they are. The referee (arena.ts) decides everything; this file
 * only takes the turns it is given (`arenaPush`) and acts them out: walk, power-ups, draw, the
 * arrow along the referee's own path, the hit on the ragdoll, the fall.
 *
 * Stages (DuelStage): intro → turn → aim → cast → fly → settle → turn … → down → won.
 */
import { ARENA, play, readAction, SHOW, type Action, type ArenaState, type Flight, type ShotAction, type Side, type TurnResult } from './arena';
import { addVelocity } from './body';
import type { DuelStage } from './duel';
import { PARTS, PT } from './ragdoll';
import { TUNING } from './tuning';
import { knockOut, makeArcher, pushBody, setFeetPinned, spawnArrow, stickTo, trimStuck, updateArcher, updateArrows, type Archer, type Arrow, type World } from './world';

export interface ArenaSetup {
  s: ArenaState;
  /** the side this phone plays; -1 watches */
  me: Side | -1;
  /** straight into the turn (back in a running match): no introduction */
  quick?: boolean;
  /** the match has not begun: the two stand on the field behind the menu */
  lobby?: boolean;
  /** what the two wear (a number of the renderer's wardrobe) */
  looks?: readonly [number, number];
}

interface Shaft {
  arrow: Arrow | null;
  flight: Flight;
  /** steps flown */
  at: number;
  done: boolean;
}

export interface ArenaPlay {
  s: ArenaState;
  me: Side | -1;
  quick: boolean;
  lobby: boolean;
  looks: readonly [number, number];
  /** turns that have come in and wait for the stage */
  queue: Action[];
  act: ShotAction | null;
  res: TurnResult | null;
  shafts: Shaft[];
  /** px this phone's archer has walked this turn, before the shot */
  walked: number;
  /** each side's last shot, for the marks on the gauge */
  last: [{ a: number; p: number } | null, { a: number; p: number } | null];
  /** seconds of the turn left on this phone's clock */
  clock: number;
}

export const newArenaPlay = (o: ArenaSetup): ArenaPlay => ({ s: o.s, me: o.me, quick: o.quick === true, lobby: o.lobby === true, looks: o.looks ?? [0, 1], queue: [], act: null, res: null, shafts: [], walked: 0, last: [null, null], clock: ARENA.clock });

const archer = (w: World, side: Side): Archer => (side === 0 ? w.player : w.enemies[0]!);
/** milliradians up, in the shooter's own terms → an angle in the world (y down) */
export const worldAngle = (side: Side, mrad: number): number => (side === 0 ? -mrad / 1000 : Math.PI + mrad / 1000);
/** and back, whole and inside the limits */
export function ownMrad(side: Side, angle: number): number {
  const up = side === 0 ? -angle : angle - Math.PI;
  const m = Math.round(Math.atan2(Math.sin(up), Math.cos(up)) * 1000);
  // (straight back over the shoulder: the steepest shot, not the lowest)
  const lim = m < ARENA.aimMin - 1200 ? ARENA.aimMax : m;
  return Math.max(ARENA.aimMin, Math.min(ARENA.aimMax, lim)) + 0;
}

function go(w: World, stage: DuelStage): void {
  w.duel!.stage = stage;
  w.duel!.t = 0;
  w.phaseT = 0;
}

export function spawnArena(w: World, p: ArenaPlay): void {
  const { s } = p;
  w.phase = 'play';
  w.theme = s.theme;
  w.wave = 1;
  w.span = 1;
  w.wind = s.wind;
  w.ledges.length = 0;
  for (const b of [...s.ledges, ...s.rocks]) w.ledges.push({ ...b });
  w.layout = w.ledges.slice(1);
  w.player = makeArcher(w, 'player', s.f[0].x, s.ledges[0].y, 1, 0);
  w.enemies.length = 0;
  w.enemies.push(makeArcher(w, 'player', s.f[1].x, s.ledges[1].y, -1, 1));
  for (const side of [0, 1] as const) {
    const a = archer(w, side);
    a.maxHp = ARENA.hp;
    a.hp = s.f[side].hp;
  }
  w.duel!.side = s.side;
  w.duel!.first = s.first;
  if (p.lobby) go(w, 'lobby');
  else if (p.quick) startTurn(w, p);
  else go(w, 'intro');
}

function startTurn(w: World, p: ArenaPlay): void {
  const d = w.duel!;
  go(w, 'turn');
  d.side = p.s.side;
  d.hit = false;
  d.arrow = -1;
  w.wind = p.s.wind;
  p.walked = 0;
  p.act = null;
  p.res = null;
  p.shafts = [];
  p.clock = ARENA.clock;
  w.events.push({ t: 'arenaTurn', side: d.side, bonus: p.s.bonus });
}

/** This phone's archer may be moved and aimed now. */
export function arenaMine(w: World): boolean {
  const d = w.duel;
  const p = d?.arena;
  return !!p && w.phase === 'play' && d.stage === 'aim' && d.side === p.me && p.queue.length === 0 && p.s.winner < 0;
}

/** The string as this phone pulls it (power 0 … 1000; null lets it go slack). */
export function arenaAim(w: World, mrad: number, power: number | null): void {
  if (!arenaMine(w)) return;
  const a = archer(w, w.duel!.side);
  a.aim = worldAngle(w.duel!.side, mrad);
  a.draw = power === null ? 0 : power / 1000;
}

/** Walks this phone's archer to `m` px from where it began the turn. */
export function arenaWalk(w: World, m: number): void {
  const p = w.duel?.arena;
  if (!p || !arenaMine(w)) return;
  p.walked = m;
  archer(w, w.duel!.side).anchorX = p.s.f[p.s.side].x + m;
}

/** A turn to act out: checked against the state it will be played on when its moment comes. */
export function arenaPush(w: World, a: Action): void {
  w.duel?.arena?.queue.push(a);
}

export function tickArena(w: World, p: ArenaPlay): void {
  const d = w.duel!;
  const dt = TUNING.dt;
  d.t += dt;
  for (const side of [0, 1] as const) {
    const a = archer(w, side);
    // ice holds until the frozen side has played
    if (a.alive && p.s.f[side].frozen && d.stage !== 'fly' && d.stage !== 'cast') a.chill = 1.2;
    else a.chill = Math.max(0, a.chill - dt * 2);
    updateArcher(w, a);
  }
  updateArrows(w);
  if (w.phase !== 'play') return;
  switch (d.stage) {
    case 'intro':
      if (d.t >= 2.4) startTurn(w, p);
      break;
    case 'turn':
      ready(w, p, dt);
      if (d.t >= SHOW.turn) go(w, 'aim');
      break;
    case 'aim': {
      ready(w, p, dt);
      if (p.s.winner >= 0) {
        down(w, p);
        break;
      }
      const next = p.queue.shift();
      if (next === undefined) {
        p.clock = Math.max(0, p.clock - dt);
        break;
      }
      const act = readAction(p.s, next);
      if (act) take(w, p, act);
      break;
    }
    case 'cast':
      cast(w, p, dt);
      break;
    case 'fly':
      flight(w, p, dt);
      break;
    case 'settle':
      if (d.t >= (d.hit ? SHOW.settleHit : SHOW.settle)) {
        reconcile(w, p);
        if (p.s.winner >= 0) down(w, p);
        else startTurn(w, p);
      }
      break;
    case 'down':
      if (d.t >= 2.2) go(w, 'won');
      break;
    case 'won':
      if (d.t >= 1.4) {
        w.phase = 'over';
        w.phaseT = 0;
      }
      break;
    default:
  }
}

/** Whoever is not drawing holds the bow easy; the other phone's archer looks for its angle. */
function ready(w: World, p: ArenaPlay, dt: number): void {
  for (const side of [0, 1] as const) {
    if (side === p.me && side === w.duel!.side && w.duel!.stage === 'aim') continue;
    const a = archer(w, side);
    const looking = side === w.duel!.side ? 560 + 170 * Math.sin(w.time * 1.3) : 320;
    ease(a, worldAngle(side, looking), 0, dt, 5);
  }
}
function ease(a: Archer, aim: number, draw: number, dt: number, speed: number): void {
  const k = Math.min(1, dt * speed);
  a.aim += (aim - a.aim) * k;
  a.draw += (draw - a.draw) * k;
}

function take(w: World, p: ArenaPlay, act: Action): void {
  const d = w.duel!;
  const res = play(p.s, act);
  p.res = res;
  if ('pass' in act) {
    const a = archer(w, res.side);
    a.draw = 0;
    a.anchorX = res.to;
    w.events.push({ t: 'arenaPass', side: res.side });
    d.hit = false;
    go(w, 'settle');
    return;
  }
  p.act = act;
  p.last[res.side] = { a: act.a, p: act.p };
  const a = archer(w, res.side);
  a.anchorX = res.to;
  w.wind = res.wind;
  if (res.use.length > 0) {
    if (res.heal > 0) a.hp = Math.min(a.maxHp, a.hp + res.heal);
    w.events.push({ t: 'arenaUse', side: res.side, use: res.use, heal: res.heal, x: a.body.x[PT.neck]!, y: a.body.y[PT.neck]! });
  }
  go(w, 'cast');
}

function cast(w: World, p: ArenaPlay, dt: number): void {
  const d = w.duel!;
  const res = p.res!;
  const a = archer(w, res.side);
  const wait = res.use.length > 0 ? SHOW.use : 0;
  // (this phone's own string is drawn already: it is held, not drawn again)
  ease(a, worldAngle(res.side, res.aim), 0.15 + (0.85 * res.power) / 1000, dt, res.side === p.me ? 16 : 9);
  if (d.t >= wait + (res.side === p.me ? 0.12 : SHOW.cast)) loose(w, p);
}

function loose(w: World, p: ArenaPlay): void {
  const res = p.res!;
  const a = archer(w, res.side);
  const has = (id: string): boolean => (res.use as readonly string[]).includes(id);
  a.draw = 0;
  a.stanceX = a.anchorX = res.to;
  p.shafts = res.flights.map((flight) => {
    const [x, y, x1, y1] = flight.path as [number, number, number, number];
    const arrow = spawnArrow(w, res.side === 0 ? 'player' : 'enemy', has('bomb') ? 'bomb' : 'arrow', x, y, (x1 - x) / ARENA.dt, (y1 - y) / ARENA.dt);
    if (arrow) {
      arrow.by = a.id;
      arrow.life = 60;
      arrow.blast = has('bomb');
      arrow.frost = has('ice');
      arrow.focus = has('comet');
      arrow.fire = has('power');
      arrow.over = has('power') || has('comet');
      arrow.dmgMul = arrow.over ? 1.6 : 1;
    }
    return { arrow, flight, at: 0, done: false };
  });
  const first = p.shafts[0]!;
  w.duel!.arrow = first.arrow?.seq ?? -1;
  const [x, y] = first.flight.path as [number, number];
  if (res.side === 0) w.events.push({ t: 'shot', x, y, angle: worldAngle(0, res.aim), power: res.power / 1000, arrows: p.shafts.length, over: has('comet') });
  else w.events.push({ t: 'enemyShot', id: a.id, kind: 'arrow', x, y });
  go(w, 'fly');
}

function flight(w: World, p: ArenaPlay, dt: number): void {
  let busy = false;
  for (const f of p.shafts) {
    if (f.done) continue;
    const { path } = f.flight;
    const n = path.length / 2 - 1;
    f.at = Math.min(n, f.at + 1);
    const x = path[f.at * 2]!;
    const y = path[f.at * 2 + 1]!;
    const ar = f.arrow;
    if (ar?.active) {
      if (f.at < n) {
        ar.vx = (x - path[f.at * 2 - 2]!) / dt;
        ar.vy = (y - path[f.at * 2 - 1]!) / dt;
      }
      ar.x = x;
      ar.y = y;
      ar.age += dt;
      ar.angle = Math.atan2(ar.vy, ar.vx);
    }
    if (f.at >= n) {
      f.done = true;
      land(w, p, f);
    } else busy = true;
  }
  if (!busy) go(w, 'settle');
}

function land(w: World, p: ArenaPlay, f: Shaft): void {
  const d = w.duel!;
  const res = p.res!;
  const foe: Side = res.side === 0 ? 1 : 0;
  const e = archer(w, foe);
  const ar = f.arrow;
  const { end } = f.flight;
  const vx = ar?.vx ?? 1;
  const vy = ar?.vy ?? 0;
  if (f.flight.blast > 0) w.events.push({ t: 'bomb', x: end.x, y: end.y, hurt: f.flight.dmg > 0, popped: false });
  if (f.flight.self > 0) archer(w, res.side).hp = Math.max(1, archer(w, res.side).hp - f.flight.self);
  if (ar && end.kind === 'out') ar.active = false;
  if (ar && end.kind === 'ground') {
    if (f.flight.blast > 0) ar.active = false;
    else {
      ar.state = 1;
      ar.life = 6;
      ar.host = w.ledges.findIndex((L) => end.x >= L.x - 1 && end.x <= L.x + L.w + 1 && end.y >= L.y - 1 && end.y <= L.y + L.h + 1);
      w.events.push({ t: 'thunk', x: end.x, y: end.y, owner: ar.owner });
    }
  }
  if (f.flight.dmg <= 0) {
    if (ar && end.kind === 'hit') ar.active = false;
    return;
  }
  const first = !d.hit;
  d.hit = true;
  const kind = end.part === 'head' ? 'head' : end.part === 'leg' ? 'leg' : 'body';
  const part = PARTS[kind === 'head' ? 0 : kind === 'leg' ? 6 : 1]!;
  e.hurt = 0;
  if (e.alive) {
    e.hp = Math.max(0, e.hp - f.flight.dmg);
    e.body.muscle = Math.min(e.body.muscle, TUNING.hitMuscle);
    const k = TUNING.impulse * 1.5;
    pushBody(e.body, end.x, end.y, vx, vy, k, 90 * e.scale);
    if (end.kind === 'hit') addVelocity(e.body, part.b, vx * k * 0.6, vy * k * 0.6, dt0);
    if (first) e.anchorX += res.shove[foe];
  }
  const ko = e.alive && e.hp <= 0;
  w.events.push({ t: 'hit', id: e.id, part: kind, x: end.x, y: end.y, dmg: f.flight.dmg, ko, slowmo: kind === 'head' || ko || res.use.includes('comet'), vx, vy, fire: false, enemy: 'archer', crit: false, extra: !first });
  if (p.s.f[foe].shield && !ko) w.events.push({ t: 'blocked', x: end.x, y: end.y });
  if (res.frozen && first) w.events.push({ t: 'arenaIce', side: foe, x: e.body.x[PT.neck]!, y: e.body.y[PT.neck]! });
  if (ar?.active) {
    if (end.kind === 'hit' && f.flight.blast <= 0) {
      stickTo(ar, e, e.body, part, end.x, end.y, 2);
      // the referee's body is upright, the one on the stage sways: the arrow sits in the limb it hit, never beside it
      const room = part.r * e.scale * 0.6;
      ar.hu = Math.max(0.1, Math.min(0.9, ar.hu));
      ar.hoff = Math.max(-room, Math.min(room, ar.hoff));
      trimStuck(w, e.id);
    } else if (f.flight.blast > 0) ar.active = false;
  }
  if (ko) {
    knockOut(w, e, kind === 'head' ? 'head' : 'shot');
    const kick = TUNING.koKick * 1.3;
    for (let i = 0; i < e.body.n; i++) addVelocity(e.body, i, vx * kick, Math.min(0, vy * kick) - TUNING.koHop, dt0);
  } else if (first && res.fell === foe) {
    // over the edge: nothing under its feet any more
    setFeetPinned(e, false);
    e.falling = dt0;
    addVelocity(e.body, PT.pelvis, Math.sign(vx || 1) * 190, -120, dt0);
  }
}
const dt0 = TUNING.dt;

/** The stage agrees with the referee again, to the pixel and the point. */
function reconcile(w: World, p: ArenaPlay): void {
  for (const side of [0, 1] as const) {
    const a = archer(w, side);
    if (!a.alive || a.falling > 0) continue;
    a.anchorX = p.s.f[side].x;
    a.hp = p.s.f[side].hp;
  }
}

function down(w: World, p: ArenaPlay): void {
  const d = w.duel!;
  const winner = p.s.winner as Side;
  const loser = archer(w, winner === 0 ? 1 : 0);
  if (loser.alive && (p.s.cause === 'hp' || p.s.cause === 'fall')) knockOut(w, loser, p.s.cause === 'fall' ? 'fall' : 'shot');
  loser.draw = 0;
  d.roundWinner = d.winner = winner;
  go(w, 'down');
  w.events.push({ t: 'duelDown', winner, cause: 'points', match: true });
}
