/**
 * "Beat me" links: one result of one game as a short code, sent through the phone's own share
 * sheet (native plugin "OyunLink": tools/ipa/LinkPlugin.swift, tools/aab/LinkPlugin.java).
 *
 * The code says which game, which mode, the seed (so the friend gets the same shaft, the same
 * waves, the same dig) and the score to beat. It carries no name, no message and nothing about the
 * player: the games are for all ages. There is no server. The link opens docs/meydan/<slug>/, whose
 * button opens the app through its own URL scheme (the bundle id) with the same code; a code can be
 * typed up by hand, so a game must treat it as a friendly dare and never pay out more for a higher
 * score in it.
 *
 * 12 characters, Crockford base32 (no I, L, O, U), 60 bits:
 * version 2 · game 3 · mode 5 · seed 20 · score 20 · check 10.
 */
import { isNativeApp } from './link';

export const CHALLENGE_GAMES = ['fosil', 'kivilcim', 'okcu'] as const;
export type ChallengeGame = (typeof CHALLENGE_GAMES)[number];

export interface Challenge {
  game: ChallengeGame;
  /** The game's own number for what is played, 0 … 31. Never reuse one for something else. */
  mode: number;
  /** 0 … CHALLENGE_MAX: the seed both players get. */
  seed: number;
  /** 0 … CHALLENGE_MAX: the result to beat, in the unit the game shows. */
  score: number;
}

/** Seeds and scores are 20 bits. A bigger score is sent as this. */
export const CHALLENGE_MAX = 0xfffff;
export const CHALLENGE_BASE = 'https://oyunlar.carsihani.me/meydan/';

const VERSION = 1;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 12;

/** Check digits over the first ten characters. docs/meydan/meydan.js has the same function. */
function check(body: string): number {
  let h = 7;
  for (const c of body) h = (h * 33 + ALPHABET.indexOf(c) + 1) % 1021;
  return h;
}

function digits(value: number, count: number): string {
  let out = '';
  for (let i = count - 1; i >= 0; i--) out += ALPHABET[Math.floor(value / 32 ** i) % 32];
  return out;
}

const field = (v: number, max: number): number => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);

export function encodeChallenge(c: Challenge): string {
  const head = VERSION * 256 + CHALLENGE_GAMES.indexOf(c.game) * 32 + field(c.mode, 31);
  const body = digits(head, 2) + digits(field(c.seed, CHALLENGE_MAX), 4) + digits(field(c.score, CHALLENGE_MAX), 4);
  return body + digits(check(body), 2);
}

/** Null for anything that is not a whole, untouched code of this version. */
export function decodeChallenge(code: string): Challenge | null {
  const clean = code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (clean.length !== LENGTH) return null;
  const v = [...clean].map((ch) => ALPHABET.indexOf(ch));
  if (v.some((n) => n < 0)) return null;
  const num = (from: number, count: number): number => v.slice(from, from + count).reduce((a, n) => a * 32 + n, 0);
  if (num(10, 2) !== check(clean.slice(0, 10))) return null;
  const head = num(0, 2);
  const game = CHALLENGE_GAMES[Math.floor(head / 32) % 8];
  if (Math.floor(head / 256) !== VERSION || !game) return null;
  return { game, mode: head % 32, seed: num(2, 4), score: num(6, 4) };
}

/** Any seed (32-bit, a hash, a timestamp) as one a code can carry. Play the run on this one. */
export const challengeSeed = (seed: number): number => (seed >>> 0) % (CHALLENGE_MAX + 1);

export const challengeUrl = (c: Challenge): string => `${CHALLENGE_BASE}${c.game}/?k=${encodeChallenge(c)}`;

/** The challenge in a link: the web page's (`?k=CODE`) or the app's own (`<bundle id>://meydan/CODE`). */
export function challengeFromUrl(url: string): Challenge | null {
  const code = /[?&]k=([^&#]+)/.exec(url)?.[1] ?? /^[a-z][a-z0-9.+-]*:\/\/meydan\/([^/?#]+)/i.exec(url)?.[1];
  if (!code) return null;
  try {
    return decodeChallenge(decodeURIComponent(code));
  } catch {
    return null; // a broken % escape
  }
}

/** 'copied': no share sheet here, the text is on the clipboard (say so). 'dismissed': say nothing. */
export type ShareResult = 'shared' | 'copied' | 'dismissed' | 'unavailable';

interface LinkPlugin {
  share(options: { text: string; url: string }): Promise<{ shared?: boolean }>;
  /** The link the app was opened with, once ('' when none): asking for it forgets it. */
  takeUrl(): Promise<{ url?: string }>;
}

function linkPlugin(): LinkPlugin | null {
  const cap = (globalThis as { Capacitor?: { Plugins?: { OyunLink?: LinkPlugin }; PluginHeaders?: { name: string }[]; nativePromise?: (p: string, m: string, o: object) => Promise<unknown> } }).Capacitor;
  if (!cap || !isNativeApp()) return null;
  if (cap.Plugins?.OyunLink) return cap.Plugins.OyunLink;
  const call = cap.nativePromise;
  if (!call || !cap.PluginHeaders?.some((h) => h.name === 'OyunLink')) return null;
  return {
    share: (o) => call.call(cap, 'OyunLink', 'share', o) as Promise<{ shared?: boolean }>,
    takeUrl: () => call.call(cap, 'OyunLink', 'takeUrl', {}) as Promise<{ url?: string }>,
  };
}

/** Opens the share sheet with `text` and the challenge's link. Call it from a tap. Never rejects. */
export const shareChallenge = (c: Challenge, text: string): Promise<ShareResult> => shareLink(text, challengeUrl(c));

/** The same share sheet for any other text and link. */
export async function shareLink(text: string, url: string): Promise<ShareResult> {
  const plugin = linkPlugin();
  if (plugin) {
    try {
      return (await plugin.share({ text, url })).shared === false ? 'dismissed' : 'shared';
    } catch {
      return 'unavailable';
    }
  }
  const nav = (globalThis as { navigator?: Navigator }).navigator;
  if (typeof nav?.share === 'function') {
    try {
      await nav.share({ text, url });
      return 'shared';
    } catch (e) {
      if ((e as Error | null)?.name === 'AbortError') return 'dismissed';
    }
  }
  try {
    if (!nav?.clipboard) return 'unavailable';
    await nav.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  } catch {
    return 'unavailable';
  }
}

/**
 * Calls `onChallenge` with every challenge for `game` the app is opened with: at launch, and when a
 * link brings it back from the background. Once per opened link. In a browser it reads `?k=` of the
 * page once. The game decides when to show it (at its title, never over a run). Returns a stop.
 */
export function watchChallenges(game: ChallengeGame, onChallenge: (c: Challenge) => void): () => void {
  const give = (url: string | undefined): void => {
    const c = url ? challengeFromUrl(url) : null;
    if (c && c.game === game) onChallenge(c);
  };
  const plugin = linkPlugin();
  if (!plugin) {
    give((globalThis as { location?: Location }).location?.search);
    return () => undefined;
  }
  let stopped = false;
  const ask = (): void => {
    plugin.takeUrl().then((r) => { if (!stopped) give(r.url); }, () => undefined);
  };
  const onVisible = (): void => { if (document.visibilityState === 'visible') ask(); };
  // iOS hands a cold start's link over only after the first screen has appeared, and a link that
  // opens the app can come a moment after "visible": the plugin says so with this window event.
  window.addEventListener('oyunlink', ask);
  document.addEventListener('visibilitychange', onVisible);
  ask();
  return () => {
    stopped = true;
    window.removeEventListener('oyunlink', ask);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
