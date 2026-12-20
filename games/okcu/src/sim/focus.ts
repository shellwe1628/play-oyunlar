/**
 * Focus: the meter the player fills with hits and knockouts and unleashes when full (pure data;
 * world.ts reads it). While focus is up:
 * - the enemies' arrows, orbs, hexes and lava rocks in flight crawl at `shotSlow` of their speed
 *   (same paths, just slower: bullet time, the window to shoot them down and pick heads off), and
 *   the archers themselves (draw, cool-down, hops) run at `enemySlow`;
 * - the player's shots hit for `dmg`, pierce `pierce` more archers, crit `crit` more often and
 *   reload at `reload` of the time;
 * - every head hit adds `headExtend` seconds back (never above the full focus time).
 * The zen card fills the meter faster and makes it last longer; the calm card slows the enemies
 * further and starts every wave with some focus.
 */
export const FOCUS = {
  /** seconds of focus a full meter buys (zen: +2 s a card, calm: +1 s a card) */
  time: 5,
  /** meter gains (0 … 1) per body hit, head hit, knockout, multi-kill, critical hit */
  gainBody: 0.06,
  gainHead: 0.16,
  gainKo: 0.06,
  gainMulti: 0.12,
  gainCrit: 0.05,
  /** per link of a headshot chain (× the chain length) */
  gainChain: 0.04,
  /** powered-up shots: damage multiplier, extra pierce, extra crit chance, reload share */
  dmg: 1.5,
  pierce: 1,
  crit: 0.25,
  reload: 0.6,
  /**
   * the enemies' clocks (draw, cool-down, hops) run at this share; their projectiles in flight at
   * `shotSlow`. (A slower archer clock wins fights outright: at 0.55 the starting bow got past
   * Boss Rush's giant in 5 runs of 8 and blitz knockouts rose past their bands; 0.85 keeps them.)
   */
  enemySlow: 0.85,
  shotSlow: 0.45,
  /** calm card: the enemy clock share is multiplied by this per card */
  calmSlow: 0.75,
  /** seconds a head hit adds back while focus is up */
  headExtend: 0.25,
} as const;
