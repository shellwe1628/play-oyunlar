/**
 * "Rate this game": after the player has played a while (REVIEW_PLAY_S of active play over at
 * least REVIEW_SESSIONS app starts), a happy moment the game reports (a level finished, a boss
 * beaten, a rank up) asks iOS for the App Store's own rating prompt (tools/ipa/ReviewPlugin.swift).
 * At most once every REVIEW_GAP_DAYS; iOS adds its own cap (three times a year) and never shows it
 * in TestFlight. Store builds on iOS only: no prompt of our own (App Review guideline 5.6.1).
 */
import { isNativeApp } from './link';
import { STORE_BUILD } from './store';

export const REVIEW_PLAY_S = 15 * 60;
export const REVIEW_SESSIONS = 2;
export const REVIEW_GAP_DAYS = 45;
const KEY = 'oyun:review';

export interface ReviewState {
  /** seconds of play with the app in front */
  played: number;
  sessions: number;
  /** ms epoch of the last ask (0 = never) */
  askedAt: number;
}

/** Whether a happy moment now should ask (pure, for tests). */
export function shouldAskReview(s: ReviewState, now: number): boolean {
  return s.played >= REVIEW_PLAY_S && s.sessions >= REVIEW_SESSIONS && now - s.askedAt >= REVIEW_GAP_DAYS * 86_400_000;
}

let state: ReviewState | null = null;
let storage: Storage | null = null;

function save(): void {
  try {
    if (state) storage?.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: the count starts over next time */
  }
}

/** Start counting play time (once, at boot). */
export function startReviewClock(store: Storage | null = globalThis.localStorage ?? null): void {
  if (state || typeof document === 'undefined') return;
  storage = store;
  let parsed: Partial<ReviewState>;
  try {
    parsed = JSON.parse(storage?.getItem(KEY) ?? '{}') as Partial<ReviewState>;
  } catch {
    parsed = {};
  }
  state = { played: Number(parsed.played) || 0, sessions: (Number(parsed.sessions) || 0) + 1, askedAt: Number(parsed.askedAt) || 0 };
  save();
  let last = Date.now();
  window.setInterval(() => {
    const now = Date.now();
    if (state && document.visibilityState === 'visible') state.played += Math.min(30, (now - last) / 1000);
    last = now;
    save();
  }, 15_000);
}

/** A happy moment (level finished, boss beaten, rank up): ask for a rating if it is time. */
export function reviewMoment(): void {
  if (!state || !shouldAskReview(state, Date.now())) return;
  if (!STORE_BUILD || !isNativeApp()) return;
  const cap = (globalThis as { Capacitor?: { getPlatform?: () => string; Plugins?: Record<string, { request?: () => Promise<void> }>; nativePromise?: (p: string, m: string, o: object) => Promise<unknown>; PluginHeaders?: { name: string }[] } }).Capacitor;
  if (cap?.getPlatform?.() !== 'ios') return;
  state.askedAt = Date.now();
  save();
  // a beat after the moment, so the prompt does not cover the reward animation
  window.setTimeout(() => {
    const plugin = cap.Plugins?.OyunReview;
    if (plugin?.request) void plugin.request().catch(() => undefined);
    else if (cap.PluginHeaders?.some((h) => h.name === 'OyunReview')) void cap.nativePromise?.('OyunReview', 'request', {}).catch(() => undefined);
  }, 1200);
}

const APPLE_ID = ((import.meta.env ?? {}) as Record<string, string | undefined>).VITE_OYUN_APPLE_ID ?? '';

/**
 * The App Store's "write a review" page for this game, or null outside the iOS store build. The
 * menus show it as a "Rate ★" link the player taps themselves (Apple allows a deep link to the
 * review page; only rating prompts of our own are not allowed).
 */
export function storeReviewUrl(): string | null {
  if (!STORE_BUILD || !APPLE_ID || !isNativeApp()) return null;
  const cap = (globalThis as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  if (cap?.getPlatform?.() !== 'ios') return null;
  return `itms-apps://apps.apple.com/app/id${APPLE_ID}?action=write-review`;
}
