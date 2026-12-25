/**
 * The adventure map (pure): after stage 2 and stage 5 of every chapter the road forks. Two of the
 * three stops (elite, chest, rest) are offered beside the plain fight, and the pick decides how the
 * next stage is played. world.ts holds the `route` phase (after the card pick) and applies the pick.
 *
 * - elite: the next stage is `eliteLevels` harder, one of its archers comes as an elite, all its gold
 *   is worth ROUTE.eliteCoins times as much and clearing it gives ROUTE.eliteCards card picks;
 * - chest: ROUTE.chestArchers more archers and ROUTE.chests treasure chests floating over the stage;
 * - rest: ROUTE.restHeal of the health bar back at once, but the next card offer is only
 *   ROUTE.restCards wide.
 *
 * Every stop is a way to play the next stage, never a way past it: the wave numbers, the chapter's
 * progress and the world board count exactly what they did. Endless has no forks.
 *
 * Only a world created with `routes: true` has them (the 3D build's normal runs). The offers come
 * from their own rng stream, so a run that always picks the fight is the same run, tick for tick,
 * as one without routes (tests/unit/routes.test.ts).
 */
import type { Rng } from '@oyun/core/pure';
import { stageOf, STAGES } from './chapters';
import type { EnemyType } from './combat';

/** the stops in the order they are shown; the plain fight always closes the list */
export const STOP_IDS = ['elite', 'chest', 'rest', 'fight'] as const;
export type StopId = (typeof STOP_IDS)[number];

/** the road forks after these stages of a chapter (the stage after each is an ordinary one) */
export const ROUTE_STAGES: readonly number[] = [2, 5];

export const ROUTE = {
  /**
   * elite: difficulty levels on top of the stage's own (health, aim, damage): this many in chapter 1,
   * `eliteStep` more every chapter, `eliteMax` at most. The extra card grows a hand that is worth
   * more the further a run goes, so its price has to climb too.
   */
  eliteLevel: 0.5,
  eliteStep: 1,
  eliteMax: 5,
  /** elite: everything the stage pays, times this (and the elite's own loot comes on top) */
  eliteCoins: 1.2,
  /** elite: card picks after the stage (every other stage has one) */
  eliteCards: 2,
  chestArchers: 1,
  chests: 2,
  /** rest: share of the full health bar given back */
  restHeal: 0.4,
  /** rest: cards in the next offer (3 without it) */
  restCards: 2,
  /** above this share of health the rest has little to give: it is left out this many times as often */
  restBelow: 0.9,
  restRare: 3,
} as const;

/** A stop taken: the stage named here is the one played as `stop`. */
export interface RouteMark {
  wave: number;
  chapter: number;
  stage: number;
  stop: StopId;
}

export interface RouteState {
  rng: Rng;
  /** the stops on offer (the `route` phase only, else empty) */
  offer: StopId[];
  /** what the stage being played was picked as, null on a stage no fork led to */
  now: StopId | null;
  /** card picks still owed after the one on screen (elite) */
  picks: number;
  /** the next card offer is the short one (rest) */
  lean: boolean;
  /** archers still waiting for a free ledge (chest) */
  reserve: number;
  /** every stop of this run, oldest first */
  log: RouteMark[];
}

export function newRoute(rng: Rng): RouteState {
  return { rng, offer: [], now: null, picks: 0, lean: false, reserve: 0, log: [] };
}

/** Does the road fork once `wave` is cleared? */
export function routeAfter(wave: number): boolean {
  const p = stageOf(wave);
  return !p.endless && ROUTE_STAGES.includes(p.stage);
}

/**
 * The fork's offer: two of the three stops and the fight. The stop left out is drawn evenly, but in
 * good health (above ROUTE.restBelow) it is the rest ROUTE.restRare times as often as another.
 */
export function drawStops(rng: Rng, health: number): StopId[] {
  const rest = health > ROUTE.restBelow ? ROUTE.restRare : 1;
  // (always one draw, so the stream does not depend on the player's health)
  const roll = rng.next() * (2 + rest);
  const out: StopId = roll < 1 ? 'elite' : roll < 2 ? 'chest' : 'rest';
  return STOP_IDS.filter((id) => id !== out);
}

/** Difficulty levels the elite stop adds in a chapter (index). */
export function eliteLevels(chapter: number): number {
  return Math.min(ROUTE.eliteMax, ROUTE.eliteLevel + ROUTE.eliteStep * Math.max(0, chapter));
}

/** Archers an elite may stand in for: the ones a stage is not about (never its healer, wall or shell). */
const ELITE_OVER: readonly EnemyType[] = ['archer', 'armored', 'volley', 'bomber', 'jumper', 'catcher', 'shield'];

/**
 * An elite stop's line-up: the archer nearest the player (`far`: each one's distance) comes as an
 * elite. The nearest, so every weapon reaches it: a spear that needs ten throws for a far ledge is
 * no match for an elite standing there.
 */
export function withElite(types: readonly EnemyType[], far: readonly number[]): EnemyType[] {
  const all = types.map((_, i) => i);
  const plain = all.filter((i) => ELITE_OVER.includes(types[i]!));
  const at = (plain.length > 0 ? plain : all).reduce((a, i) => (far[i]! < far[a]! ? i : a));
  return types.map((t, i) => (i === at ? 'elite' : t));
}

/** The chapter's seven stages with the stops taken on them (index = stage − 1), for the progress track. */
export function routeMarks(r: RouteState | null, chapter: number): (StopId | null)[] {
  const out = Array<StopId | null>(STAGES).fill(null);
  for (const m of r?.log ?? []) if (m.chapter === chapter) out[m.stage - 1] = m.stop;
  return out;
}

/** The numbers in a stop's description (`route.<stop>.desc`). */
export function stopParams(stop: StopId): Record<string, number> {
  if (stop === 'elite') return { cards: ROUTE.eliteCards, gold: Math.round((ROUTE.eliteCoins - 1) * 100) };
  if (stop === 'chest') return { archers: ROUTE.chestArchers, chests: ROUTE.chests };
  if (stop === 'rest') return { heal: Math.round(ROUTE.restHeal * 100), cards: ROUTE.restCards };
  return {};
}
