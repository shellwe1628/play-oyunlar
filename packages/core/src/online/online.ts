/**
 * Online leaderboards: Google Play Games Services v2 on Android (behind a neutral age question),
 * Apple's Game Center on iOS (no age question). The one place that decides this is asksAge().
 *
 * Why the age question on Android: the games' Play audience is "all ages" (Families policy).
 * Google does not list Play Games Services as approved for child users, so a child must never be
 * signed in or have a score sent. Nothing touches Play Games until the player answers the
 * question: before that the native SDK is not even initialised (tools/aab.mjs also removes the
 * library's launch-time init provider). The answer is stored as a category only ('adult' /
 * 'child'), never the birth year, and cannot be changed in the game (clearing the app's data asks
 * again). After a 'child' answer the panel says plainly that online ranking is for players 13+.
 *
 * Why none on iOS: Game Center is Apple's own service and applies Apple's rules to every account,
 * children's included; the apps are not in the Kids category. Our own question there read as a
 * hidden gate to App Review. Game Center starts only when the player asks for it in the panel
 * (and at later launches once they have signed in on this install).
 *
 * The native side is tools/aab/PlayGamesPlugin.java (Capacitor plugin "PlayGames"), present only
 * in Play builds whose store/apps.json entry has a `playGames` block, and on iOS
 * tools/ipa/GameCenterPlugin.swift (plugin "GameCenter", same calls) for a `gameCenter` block.
 * Anywhere else (browser, test APK, unconfigured app) the bridge is missing: 'unavailable'.
 *
 * Pure: no DOM, no Phaser. The panel (./panel.ts) draws it.
 */
import type { Lang } from '../i18n';
import type { StorageAdapter } from '../storage';

/** The calls PlayGamesPlugin.java answers (Capacitor resolves every call with an object). */
export interface PlayGamesBridge {
  /** Play Games is wired in this build (APP_ID and the plugin present). Does not initialise. */
  available(): Promise<{ value: boolean }>;
  /**
   * Initialise the SDK (first call only) and report the automatic sign-in result. Never "init":
   * on iOS that selector is in the init family and over-releases the plugin (GameCenterPlugin.swift).
   */
  setup(): Promise<SignInResult>;
  /** Interactive sign-in (the Play Games sheet). */
  signIn(): Promise<SignInResult>;
  submitScore(options: { board: string; score: number }): Promise<unknown>;
  /** Google's own leaderboard screen for one board. */
  showBoard(options: { board: string }): Promise<unknown>;
  /** The player's own all-time entry; rank is absent until the first score is in. */
  loadMine(options: { board: string }): Promise<{ score?: number; rank?: number; display?: string }>;
  /**
   * The public all-time board for the in-game table: the top ('top') or a window around the
   * player ('around'). Game Center may add `me` and `total`; Play Games serves 25 rows at most.
   * Optional: builds before it existed simply lack it (the panel then shows the old summary).
   */
  loadTop?(options: { board: string; scope: TableScope; count: number }): Promise<{ entries?: unknown[]; me?: unknown; total?: number }>;
}

export type TableScope = 'top' | 'around';

/** One line of the in-game table. */
export interface TableRow {
  rank: number;
  name: string;
  score: number;
  /** the service's own formatting of the score, when it gave one */
  display?: string;
  me: boolean;
}

export interface BoardTable {
  rows: TableRow[];
  /** the player's own line: from the rows, or loaded apart; absent before their first score */
  me?: TableRow;
  /** players on the board, when the service says */
  total?: number;
}

/** A native row → TableRow, or null for anything malformed (the native side is not trusted blindly). */
export function tableRow(v: unknown): TableRow | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const rank = Number(o.rank);
  const score = Number(o.score);
  if (!Number.isFinite(rank) || rank < 1 || !Number.isFinite(score)) return null;
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 40) : '?';
  const row: TableRow = { rank: Math.floor(rank), name, score, me: o.me === true };
  if (typeof o.display === 'string' && o.display) row.display = o.display.slice(0, 24);
  return row;
}

export interface SignInResult {
  signedIn: boolean;
  name?: string;
}

export interface BoardDef {
  /** logical id; the native side maps it to the Console id through string resource pgs_board_<id> */
  id: string;
  title: Readonly<Record<Lang, string>>;
  /** how a score reads in the panel (default: locale-grouped integer) */
  format?: (score: number, lang: Lang) => string;
}

export type AgeAnswer = 'adult' | 'child';
export type OnlineState = 'unavailable' | 'ask-age' | 'blocked' | 'signed-out' | 'signed-in';

export interface BoardEntry {
  board: BoardDef;
  /** the best this device has (from the game's save) */
  local: number;
  /** the player's public entry, when signed in and loaded */
  score?: number;
  rank?: number;
}

export interface Online {
  readonly boards: readonly BoardDef[];
  /** the service behind the bridge; decides whether there is an age question (asksAge) */
  readonly service: OnlineService;
  state(): OnlineState;
  playerName(): string | undefined;
  /** short code saying why ranking is unavailable (bridgeDiagnosis), for the panel */
  diagnosis(): string;
  /**
   * Call once at boot. Play Games: initialises only for an adult answer already on file. Game
   * Center: only once the player has signed in before (a first launch shows no Apple sheet).
   */
  start(): Promise<void>;
  /**
   * Store the age answer from a birth year; returns the category. Adults are initialised. Only
   * for a service that asksAge(); elsewhere it stores nothing and returns 'adult'.
   */
  answerAge(birthYear: number): Promise<AgeAnswer>;
  signIn(): Promise<boolean>;
  /** Send every board whose local best is above what this device already sent. Never throws. */
  sync(): Promise<void>;
  entries(): Promise<BoardEntry[]>;
  /**
   * The in-game table for one board, or null when it cannot be shown (signed out, offline, or a
   * native build without loadTop). Never throws.
   */
  table(id: string, scope: TableScope): Promise<BoardTable | null>;
  showBoard(id: string): Promise<void>;
  /** state changes (sign-in finished, age answered) */
  onChange(listener: () => void): () => void;
}

export interface OnlineOptions {
  /** `null` = no Play Games here. Defaults to window.Capacitor.Plugins.PlayGames. */
  bridge?: PlayGamesBridge | null;
  /** Defaults to the native app's service (onlineService()); 'play' outside one. */
  service?: OnlineService;
  storage: StorageAdapter;
  boards: readonly BoardDef[];
  /** the game's current bests per board id (higher is better) */
  scores: () => Readonly<Record<string, number>>;
  /** for tests */
  now?: () => Date;
}

const AGE_KEY = 'oyun.online.age';
const SENT_PREFIX = 'oyun.online.sent.';
/** Game Center: '1' once the player signed in on this install (start() then signs in silently). */
const JOINED_KEY = 'oyun.online.joined';
/** how long available() may take before the bridge counts as not answering (asked again later) */
const WIRED_TIMEOUT_MS = 5000;
/** rows asked for the in-game table (Play Games caps it at 25 itself) */
const TABLE_ROWS = 50;
const TIMEOUT = Symbol('timeout');

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(TIMEOUT), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e instanceof Error ? e : new Error(errorText(e)));
      },
    );
  });
}

function errorText(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) return String(err.message) || 'error';
  if (typeof err === 'string') return err || 'error';
  return err === undefined || err === null ? 'error' : JSON.stringify(err);
}

/**
 * Youngest birth year that is certainly 13 or older today, whatever the birthday: someone born in
 * (year - 14) has turned 13 by 1 January at the latest. Born in (year - 13) may still be 12.
 */
export function adultFromBirthYear(birthYear: number, today: Date): boolean {
  return Number.isFinite(birthYear) && birthYear <= today.getFullYear() - 14;
}

/** Which leaderboard service this build talks to: Google Play Games (Android) or Game Center (iOS). */
export type OnlineService = 'play' | 'gamecenter';

/**
 * Whether our own age question comes before the service: yes for Google Play Games (Families
 * policy), no for Game Center (Apple's service, handles child accounts itself). See the top.
 */
export function asksAge(service: OnlineService): boolean {
  return service === 'play';
}

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: { PlayGames?: PlayGamesBridge; GameCenter?: PlayGamesBridge };
  /** what the native side registered (Capacitor injects it at document start) */
  PluginHeaders?: { name: string }[];
  nativePromise?: (plugin: string, method: string, options?: unknown) => Promise<unknown>;
};
const capacitor = (): CapacitorGlobal | undefined => (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;

/** The service of the native app this page runs in; null in a browser. */
export function onlineService(): OnlineService | null {
  const cap = capacitor();
  if (!cap?.isNativePlatform?.()) return null;
  return cap.getPlatform?.() === 'ios' ? 'gamecenter' : 'play';
}

/**
 * The native leaderboard bridge: Android's "PlayGames" plugin (tools/aab/PlayGamesPlugin.java) or
 * iOS's "GameCenter" plugin (tools/ipa/GameCenterPlugin.swift). Both answer the same calls.
 */
export function playGamesBridge(): PlayGamesBridge | null {
  const cap = capacitor();
  const service = onlineService();
  if (!cap || !service) return null;
  const name = service === 'gamecenter' ? 'GameCenter' : 'PlayGames';
  const legacy = cap.Plugins?.[name];
  if (legacy && typeof legacy.available === 'function') return legacy;
  // Capacitor.Plugins.<name> is the bridge's legacy object. When it is missing but the native
  // side registered the plugin (PluginHeaders), call it through nativePromise directly, which is
  // what registerPlugin() from @capacitor/core does on a native platform.
  const call = cap.nativePromise;
  if (typeof call !== 'function' || !cap.PluginHeaders?.some((h) => h.name === name)) return null;
  const m =
    <T>(method: string) =>
    (options?: unknown): Promise<T> =>
      call(name, method, options) as Promise<T>;
  return {
    available: m('available'),
    setup: m('setup'),
    signIn: m('signIn'),
    submitScore: m('submitScore'),
    showBoard: m('showBoard'),
    loadMine: m('loadMine'),
    loadTop: m('loadTop'),
  };
}

/**
 * A short, stable code for the online panel when ranking is unavailable inside a native app, so a
 * player's report says why: n native, s service, p plugin object, h plugin header, w wired answer,
 * e the last bridge error. Nothing personal; shown only inside the native apps.
 */
export function bridgeDiagnosis(extra: { wired: boolean | null; error?: string }): string {
  const cap = capacitor();
  const service = onlineService();
  const name = service === 'gamecenter' ? 'GameCenter' : 'PlayGames';
  const parts = [
    `n${cap?.isNativePlatform?.() ? 1 : 0}`,
    `s:${service ?? '-'}`,
    `p${cap?.Plugins?.[name as 'GameCenter'] ? 1 : 0}`,
    `h${cap?.PluginHeaders?.some((h) => h.name === name) ? 1 : 0}`,
    `w:${extra.wired === null ? '?' : extra.wired ? 1 : 0}`,
  ];
  if (extra.error) parts.push(`e:${extra.error.slice(0, 40)}`);
  return parts.join(' ');
}

export function createOnline(opts: OnlineOptions): Online {
  const bridge = opts.bridge === undefined ? playGamesBridge() : opts.bridge;
  const now = opts.now ?? (() => new Date());
  const service = opts.service ?? onlineService() ?? 'play';
  const ageGate = asksAge(service);
  const listeners = new Set<() => void>();
  let wired: boolean | null = bridge ? null : false;
  let initialised = false;
  let signedIn = false;
  let name: string | undefined;

  const emit = (): void => {
    for (const l of listeners) {
      try {
        l();
      } catch {
        /* a listener never breaks the game */
      }
    }
  };
  const age = (): AgeAnswer | null => {
    const v = opts.storage.getItem(AGE_KEY);
    return v === 'adult' || v === 'child' ? v : null;
  };
  /** may the service be started at all: after an adult answer where we ask, always elsewhere */
  const allowed = (): boolean => !ageGate || age() === 'adult';
  const apply = (r: SignInResult | undefined): void => {
    signedIn = Boolean(r?.signedIn);
    name = signedIn ? r?.name : undefined;
    if (signedIn && !ageGate) opts.storage.setItem(JOINED_KEY, '1');
  };
  /** the last bridge failure, for the panel's diagnosis line */
  let lastError: string | undefined;
  /**
   * Asks the native side once whether ranking is wired. A plain "no" is final; a failure or no
   * answer within WIRED_TIMEOUT_MS is not cached, so the next call asks again (a hung bridge call
   * would otherwise leave the panel saying "signed out" with a Sign in button that never answers).
   */
  const isWired = async (): Promise<boolean> => {
    if (wired !== null) return wired;
    if (!bridge) return (wired = false);
    try {
      const r = await withTimeout(bridge.available(), WIRED_TIMEOUT_MS);
      if (r === TIMEOUT) {
        lastError = 'available timeout';
        return false;
      }
      wired = Boolean(r?.value);
      lastError = wired ? undefined : 'not configured';
    } catch (err) {
      lastError = errorText(err);
      return false;
    }
    return wired;
  };
  const init = async (): Promise<void> => {
    if (initialised || !(await isWired()) || !allowed()) return;
    initialised = true;
    try {
      apply(await bridge!.setup());
    } catch {
      apply(undefined);
    }
    emit();
    if (signedIn) await online.sync();
  };

  const online: Online = {
    boards: opts.boards,
    service,
    state() {
      if (!bridge || wired === false || (wired === null && lastError !== undefined)) return 'unavailable';
      if (!ageGate) return signedIn ? 'signed-in' : 'signed-out';
      const a = age();
      if (a === null) return 'ask-age';
      if (a === 'child') return 'blocked';
      return signedIn ? 'signed-in' : 'signed-out';
    },
    playerName: () => name,
    diagnosis: () => bridgeDiagnosis({ wired, error: lastError }),
    async start() {
      if (!(await isWired())) {
        emit();
        return;
      }
      if (ageGate || opts.storage.getItem(JOINED_KEY) === '1') await init();
      else emit();
    },
    async answerAge(birthYear) {
      if (!ageGate) return 'adult';
      const answer: AgeAnswer = adultFromBirthYear(birthYear, now()) ? 'adult' : 'child';
      // first answer wins: the question is not asked again on this install
      if (age() === null) opts.storage.setItem(AGE_KEY, answer);
      const stored = age() ?? answer;
      emit();
      if (stored === 'adult') await init();
      return stored;
    },
    async signIn() {
      if (!allowed() || !(await isWired())) return false;
      if (!initialised) await init();
      if (signedIn) return true;
      try {
        apply(await bridge!.signIn());
      } catch {
        apply(undefined);
      }
      emit();
      if (signedIn) await online.sync();
      return signedIn;
    },
    async sync() {
      if (!signedIn || !allowed()) return;
      let scores: Readonly<Record<string, number>>;
      try {
        scores = opts.scores();
      } catch {
        return;
      }
      for (const b of opts.boards) {
        const value = Math.floor(scores[b.id] ?? 0);
        const sent = Number(opts.storage.getItem(SENT_PREFIX + b.id) ?? '0') || 0;
        if (!(value > 0 && value > sent)) continue;
        try {
          await bridge!.submitScore({ board: b.id, score: value });
          opts.storage.setItem(SENT_PREFIX + b.id, String(value));
        } catch {
          /* offline or not configured: try again next sync */
        }
      }
    },
    async entries() {
      let scores: Readonly<Record<string, number>> = {};
      try {
        scores = opts.scores();
      } catch {
        /* keep zeros */
      }
      const out: BoardEntry[] = [];
      for (const b of opts.boards) {
        const e: BoardEntry = { board: b, local: Math.floor(scores[b.id] ?? 0) };
        if (signedIn) {
          try {
            const m = await bridge!.loadMine({ board: b.id });
            if (typeof m.score === 'number') e.score = m.score;
            if (typeof m.rank === 'number' && m.rank > 0) e.rank = m.rank;
          } catch {
            /* offline: local only */
          }
        }
        out.push(e);
      }
      return out;
    },
    async table(id, scope) {
      const b = bridge;
      if (!signedIn || !b?.loadTop || !opts.boards.some((x) => x.id === id)) return null;
      try {
        const r = await b.loadTop({ board: id, scope, count: TABLE_ROWS });
        const rows = (Array.isArray(r.entries) ? r.entries : [])
          .map(tableRow)
          .filter((x): x is TableRow => x !== null)
          .sort((x, y) => x.rank - y.rank);
        const out: BoardTable = { rows };
        let me = rows.find((x) => x.me) ?? tableRow(r.me) ?? undefined;
        if (!me) {
          // Play Games gives no separate own line: ask for it (absent before the first score)
          try {
            const m = await b.loadMine({ board: id });
            if (typeof m.score === 'number' && typeof m.rank === 'number' && m.rank > 0) {
              me = { rank: m.rank, name: name ?? '', score: m.score, me: true };
              if (m.display) me.display = m.display;
            }
          } catch {
            /* no own line */
          }
        }
        if (me) out.me = { ...me, me: true };
        if (typeof r.total === 'number' && r.total > 0) out.total = r.total;
        return out;
      } catch {
        return null;
      }
    },
    async showBoard(id) {
      if (!signedIn) return;
      try {
        await bridge!.showBoard({ board: id });
      } catch {
        /* nothing to show */
      }
    },
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return online;
}
