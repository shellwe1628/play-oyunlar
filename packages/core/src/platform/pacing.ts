import type { StorageAdapter } from '../storage';
import type { HapticKind, InterstitialResult, Platform, RewardedResult } from './types';

/**
 * Interstitial pacing and the vibration setting, shared by every game (Phaser ones through
 * createGame, okcu-3d through `pacePlatform` directly).
 *
 * Rules (App Store 5.6 / Play Families: ads must never get in the way of play):
 * - an interstitial is only ever asked for at a natural break the game names (`adBreak`, after a
 *   run or a level ends), never by a timer;
 * - only once about 15–20 minutes of *active* play have passed since the last one (time on screen
 *   with the game not paused; a hidden app or an ad does not count), the target drawn anew each time;
 * - never within a few minutes of a rewarded ad (the player just watched one);
 * - the played time is kept in storage, so it carries across scenes and app restarts.
 */
export interface AdPacingOptions {
  storage: StorageAdapter;
  /** Storage key. Convention: `oyun:<game-id>:ads`. */
  key: string;
  /** Active play between two interstitials, drawn in [minMs, maxMs]. Default 15–20 min. */
  minMs?: number;
  maxMs?: number;
  /** No interstitial this soon after a rewarded ad (ms). Default 3 min. */
  rewardedGapMs?: number;
  now?: () => number;
  random?: () => number;
}

export interface AdPacing {
  /** Active play counted since the last interstitial (ms). */
  readonly playedMs: number;
  /** Play needed before the next one (ms). */
  readonly targetMs: number;
  /** Count `ms` of active play (the play clock calls this). */
  addPlay(ms: number): void;
  /** A rewarded ad was just offered and watched (or tried): hold interstitials back a while. */
  noteRewarded(): void;
  /** Whether a break now would show an interstitial. */
  due(): boolean;
  /**
   * A natural break (a run or level just ended). Shows an interstitial only when due; 'skipped'
   * otherwise. Never rejects; the game continues the same whatever it answers.
   */
  adBreak(placement: string): Promise<InterstitialResult | 'skipped'>;
  /** Write the counters now. */
  flush(): void;
}

interface Stored {
  played: number;
  target: number;
  rewardedAt: number;
}

export const AD_PACING = { minMs: 15 * 60_000, maxMs: 20 * 60_000, rewardedGapMs: 3 * 60_000 } as const;

export function createAdPacing(platform: Pick<Platform, 'showInterstitial'>, opts: AdPacingOptions): AdPacing {
  const now = opts.now ?? Date.now;
  const random = opts.random ?? Math.random;
  const minMs = opts.minMs ?? AD_PACING.minMs;
  const maxMs = Math.max(minMs, opts.maxMs ?? AD_PACING.maxMs);
  const gap = opts.rewardedGapMs ?? AD_PACING.rewardedGapMs;
  const draw = (): number => Math.round(minMs + (maxMs - minMs) * Math.min(1, Math.max(0, random())));
  const state: Stored = { played: 0, target: 0, rewardedAt: 0 };
  try {
    const raw = JSON.parse(opts.storage.getItem(opts.key) ?? 'null') as Partial<Stored> | null;
    const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    if (raw && ok(raw.played)) state.played = raw.played;
    if (raw && ok(raw.target) && raw.target >= minMs && raw.target <= maxMs) state.target = raw.target;
    if (raw && ok(raw.rewardedAt)) state.rewardedAt = raw.rewardedAt;
  } catch {
    /* a damaged value starts the count again */
  }
  if (state.target === 0) state.target = draw();
  let dirty = false;
  let busy = false;
  const flush = (): void => {
    if (!dirty) return;
    try {
      opts.storage.setItem(opts.key, JSON.stringify(state));
      dirty = false;
    } catch {
      /* storage full: keep counting in memory */
    }
  };
  const recentReward = (): boolean => {
    const t = now();
    // a clock wound back makes "since" negative: treat that as recent until real time catches up
    return state.rewardedAt > 0 && t - state.rewardedAt < gap;
  };
  const pacing: AdPacing = {
    get playedMs() {
      return state.played;
    },
    get targetMs() {
      return state.target;
    },
    addPlay(ms) {
      if (!(ms > 0) || !Number.isFinite(ms)) return;
      // one call never counts more than a minute (a frozen tab coming back)
      state.played += Math.min(ms, 60_000);
      dirty = true;
    },
    noteRewarded() {
      state.rewardedAt = now();
      dirty = true;
      flush();
    },
    due() {
      return !busy && state.played >= state.target && !recentReward();
    },
    async adBreak(placement) {
      if (!pacing.due()) return 'skipped';
      busy = true;
      try {
        const r = await platform.showInterstitial(placement).catch((): InterstitialResult => 'error');
        // shown: the count starts again. Not available (no fill, no unit): try at a later break,
        // but not at every single one (a short wait in play time).
        if (r === 'shown') {
          state.played = 0;
          state.target = draw();
        } else {
          state.played = Math.max(0, state.target - 2 * 60_000);
        }
        dirty = true;
        flush();
        return r;
      } finally {
        busy = false;
      }
    },
    flush,
  };
  return pacing;
}

/** The player's vibration switch (on by default, off by default with reduced motion). */
export interface Vibration {
  readonly on: boolean;
  set(on: boolean): void;
  /** Returns the new state. */
  toggle(): boolean;
}

export function createVibration(storage: StorageAdapter, key: string, reducedMotion = false): Vibration {
  let on = !reducedMotion;
  try {
    const v = storage.getItem(key);
    if (v === '1') on = true;
    else if (v === '0') on = false;
  } catch {
    /* default */
  }
  const vib: Vibration = {
    get on() {
      return on;
    },
    set(next) {
      on = next;
      try {
        storage.setItem(key, next ? '1' : '0');
      } catch {
        /* keep it for this session */
      }
    },
    toggle() {
      vib.set(!on);
      return on;
    },
  };
  return vib;
}

/**
 * The platform as games see it: haptics follow the vibration switch, and every rewarded ad
 * holds interstitials back (`noteRewarded`) before and after it plays.
 */
export function pacePlatform(platform: Platform, pacing: AdPacing, vibration: Vibration): Platform {
  const paced: Platform = Object.create(platform) as Platform;
  return Object.assign(paced, {
    haptic(kind: HapticKind) {
      if (vibration.on) platform.haptic(kind);
    },
    async showRewarded(placement: string): Promise<RewardedResult> {
      pacing.noteRewarded();
      try {
        return await platform.showRewarded(placement);
      } finally {
        pacing.noteRewarded();
      }
    },
  });
}

/** What the play clock needs to know about the page. */
export interface PlayClockSource {
  readonly hidden: boolean;
}

/**
 * Counts active play into `pacing` once a second while the page is visible and the platform is
 * not paused (an ad, the app in the background). `active()` lets the game say "not playing"
 * (e.g. its own pause menu). Returns stop.
 */
export function startPlayClock(
  pacing: AdPacing,
  platform: Pick<Platform, 'paused'>,
  opts: { doc?: PlayClockSource | null; active?: () => boolean; intervalMs?: number } = {},
): () => void {
  const doc = opts.doc === undefined ? ((globalThis as { document?: PlayClockSource }).document ?? null) : opts.doc;
  const every = opts.intervalMs ?? 1000;
  let last = Date.now();
  let ticks = 0;
  const id = setInterval(() => {
    const t = Date.now();
    const dt = Math.min(Math.max(0, t - last), every * 3);
    last = t;
    if (doc?.hidden || platform.paused || (opts.active && !opts.active())) return;
    pacing.addPlay(dt);
    if (++ticks % 10 === 0) pacing.flush();
  }, every);
  return () => {
    clearInterval(id);
    pacing.flush();
  };
}
