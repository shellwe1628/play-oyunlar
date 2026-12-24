import { afterEach, describe, expect, it, vi } from 'vitest';
import { adultFromBirthYear, asksAge, bridgeDiagnosis, createOnline, onlineService, playGamesBridge, type PlayGamesBridge } from '../src/online/online';
import { ONLINE_STRINGS } from '../src/online/panel';
import { memoryStorage } from '../src/storage';

const TODAY = new Date(2026, 10, 20);
const boards = [
  { id: 'best', title: { en: 'Best', tr: 'En iyi' } },
  { id: 'total', title: { en: 'Total', tr: 'Toplam' } },
];

function fakeBridge(opts: { available?: boolean; autoSignIn?: boolean; signIn?: boolean } = {}) {
  const calls: string[] = [];
  const submitted: { board: string; score: number }[] = [];
  const bridge: PlayGamesBridge = {
    available: () => Promise.resolve((calls.push('available'), { value: opts.available ?? true })),
    setup: () => Promise.resolve((calls.push('setup'), { signedIn: opts.autoSignIn ?? false, name: 'Ada' })),
    signIn: () => Promise.resolve((calls.push('signIn'), { signedIn: opts.signIn ?? true, name: 'Ada' })),
    submitScore: (o) => Promise.resolve((calls.push('submit'), submitted.push(o), {})),
    showBoard: () => Promise.resolve((calls.push('show'), {})),
    loadMine: (o) => Promise.resolve((o.board === 'best' ? { score: 40, rank: 7 } : {})),
  };
  return { bridge, calls, submitted };
}

describe('adultFromBirthYear', () => {
  it('is conservative: only years that are 13+ whatever the birthday', () => {
    expect(adultFromBirthYear(2012, TODAY)).toBe(true); // 14 this year: at least 13
    expect(adultFromBirthYear(2013, TODAY)).toBe(false); // 13 this year: may still be 12
    expect(adultFromBirthYear(2020, TODAY)).toBe(false);
    expect(adultFromBirthYear(1980, TODAY)).toBe(true);
    expect(adultFromBirthYear(Number.NaN, TODAY)).toBe(false);
  });
});

describe('createOnline', () => {
  it('is unavailable without the native plugin', async () => {
    const o = createOnline({ bridge: null, storage: memoryStorage(), boards, scores: () => ({}) });
    await o.start();
    expect(o.state()).toBe('unavailable');
    expect(await o.signIn()).toBe(false);
  });

  it('is unavailable when the build has no Play Games config', async () => {
    const f = fakeBridge({ available: false });
    const o = createOnline({ bridge: f.bridge, storage: memoryStorage(), boards, scores: () => ({}) });
    await o.start();
    expect(o.state()).toBe('unavailable');
    expect(f.calls).not.toContain('setup');
  });

  it('never initialises Play Games before the age answer (no automatic sign-in)', async () => {
    const f = fakeBridge({ autoSignIn: true });
    const o = createOnline({ bridge: f.bridge, storage: memoryStorage(), boards, scores: () => ({}) });
    await o.start();
    expect(o.state()).toBe('ask-age');
    expect(f.calls).not.toContain('setup');
    expect(f.calls).not.toContain('signIn');
  });

  it('a child answer blocks everything for good and stores no birth year', async () => {
    const f = fakeBridge({ autoSignIn: true });
    const storage = memoryStorage();
    const o = createOnline({ bridge: f.bridge, storage, boards, scores: () => ({ best: 50 }), now: () => TODAY });
    expect(await o.answerAge(2016)).toBe('child');
    expect(o.state()).toBe('blocked');
    expect(await o.signIn()).toBe(false);
    await o.sync();
    expect(f.calls).not.toContain('setup');
    expect(f.submitted).toEqual([]);
    // a second, older answer does not change it
    expect(await o.answerAge(1990)).toBe('child');
    expect(storage.getItem('oyun.online.age')).toBe('child');
    // a fresh start with the same storage stays blocked
    const again = createOnline({ bridge: f.bridge, storage, boards, scores: () => ({}) });
    await again.start();
    expect(again.state()).toBe('blocked');
    expect(f.calls).not.toContain('setup');
  });

  it('an adult answer initialises, and a later start signs in automatically and syncs', async () => {
    const f = fakeBridge({ autoSignIn: true });
    const storage = memoryStorage();
    const o = createOnline({ bridge: f.bridge, storage, boards, scores: () => ({ best: 50, total: 0 }), now: () => TODAY });
    expect(await o.answerAge(1990)).toBe('adult');
    expect(o.state()).toBe('signed-in');
    expect(o.playerName()).toBe('Ada');
    expect(f.submitted).toEqual([{ board: 'best', score: 50 }]);

    const next = createOnline({ bridge: f.bridge, storage, boards, scores: () => ({ best: 50 }) });
    await next.start();
    expect(next.state()).toBe('signed-in');
    expect(f.submitted).toHaveLength(1); // already sent 50 from this device
  });

  it('signs in on request and sends only improved bests', async () => {
    const f = fakeBridge();
    const storage = memoryStorage({ 'oyun.online.age': 'adult' });
    let best = 10;
    const o = createOnline({ bridge: f.bridge, storage, boards, scores: () => ({ best, total: 3.7 }) });
    await o.start();
    expect(o.state()).toBe('signed-out');
    expect(await o.signIn()).toBe(true);
    expect(f.submitted).toEqual([
      { board: 'best', score: 10 },
      { board: 'total', score: 3 },
    ]);
    await o.sync();
    expect(f.submitted).toHaveLength(2);
    best = 12;
    await o.sync();
    expect(f.submitted.at(-1)).toEqual({ board: 'best', score: 12 });
  });

  it('entries merge the local best with the public entry', async () => {
    const f = fakeBridge();
    const o = createOnline({ bridge: f.bridge, storage: memoryStorage({ 'oyun.online.age': 'adult' }), boards, scores: () => ({ best: 12 }) });
    await o.start();
    await o.signIn();
    const list = await o.entries();
    expect(list.map((e) => [e.board.id, e.local, e.score, e.rank])).toEqual([
      ['best', 12, 40, 7],
      ['total', 0, undefined, undefined],
    ]);
  });

  it('a failed sign-in stays signed out and does not throw', async () => {
    const f = fakeBridge({ signIn: false });
    const o = createOnline({ bridge: f.bridge, storage: memoryStorage({ 'oyun.online.age': 'adult' }), boards, scores: () => ({}) });
    await o.start();
    expect(await o.signIn()).toBe(false);
    expect(o.state()).toBe('signed-out');
  });
});

describe('the age question is Play Games only', () => {
  it('asksAge: Play Games yes, Game Center no', () => {
    expect(asksAge('play')).toBe(true);
    expect(asksAge('gamecenter')).toBe(false);
  });

  it('defaults to Play Games (and its age question) outside a native app', async () => {
    const f = fakeBridge();
    const o = createOnline({ bridge: f.bridge, storage: memoryStorage(), boards, scores: () => ({}) });
    expect(o.service).toBe('play');
    await o.start();
    expect(o.state()).toBe('ask-age');
  });

  it('Game Center: no age question, straight to sign-in, nothing started at a first launch', async () => {
    const f = fakeBridge({ autoSignIn: true });
    const storage = memoryStorage();
    const o = createOnline({ service: 'gamecenter', bridge: f.bridge, storage, boards, scores: () => ({ best: 9 }) });
    await o.start();
    expect(o.state()).toBe('signed-out');
    expect(f.calls).not.toContain('setup'); // no Apple sheet at launch
    expect(await o.signIn()).toBe(true);
    expect(o.state()).toBe('signed-in');
    expect(f.submitted).toEqual([{ board: 'best', score: 9 }]);
    expect(storage.getItem('oyun.online.age')).toBeNull();
    // later launches sign in silently, as Game Center expects
    const next = createOnline({ service: 'gamecenter', bridge: f.bridge, storage, boards, scores: () => ({ best: 9 }) });
    await next.start();
    expect(next.state()).toBe('signed-in');
  });

  it('Game Center ignores the age answer entirely (an old stored one included)', async () => {
    const f = fakeBridge();
    const storage = memoryStorage({ 'oyun.online.age': 'child' });
    const o = createOnline({ service: 'gamecenter', bridge: f.bridge, storage, boards, scores: () => ({}), now: () => TODAY });
    await o.start();
    expect(o.state()).toBe('signed-out');
    expect(await o.answerAge(2020)).toBe('adult');
    expect(storage.getItem('oyun.online.age')).toBe('child'); // untouched, unused
    expect(await o.signIn()).toBe(true);
  });

  it('Play Games after an under-13 answer: the panel says why, in both languages, and offers no retry', () => {
    expect(ONLINE_STRINGS.en.blocked).toBe('Online ranking is for players aged 13 and over.');
    expect(ONLINE_STRINGS.tr.blocked).toBe('Online sıralama 13 yaş ve üstü oyuncular içindir.');
    // the question itself never hints at the threshold
    for (const lang of ['en', 'tr'] as const) {
      for (const k of ['ageQuestion', 'agePick', 'ageWhy', 'next'] as const) expect(ONLINE_STRINGS[lang][k]).not.toMatch(/13/);
    }
  });
});

describe('native bridge selection', () => {
  const g = globalThis as { Capacitor?: unknown };
  afterEach(() => {
    delete g.Capacitor;
  });
  it('is null in a browser', () => {
    expect(onlineService()).toBeNull();
    expect(playGamesBridge()).toBeNull();
  });
  it('uses PlayGames on Android and GameCenter on iOS', () => {
    const play = { tag: 'play', available: () => Promise.resolve({ value: true }) };
    const gc = { tag: 'gc', available: () => Promise.resolve({ value: true }) };
    g.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { PlayGames: play, GameCenter: gc } };
    expect(onlineService()).toBe('play');
    expect(playGamesBridge()).toBe(play);
    g.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { PlayGames: play, GameCenter: gc } };
    expect(onlineService()).toBe('gamecenter');
    expect(playGamesBridge()).toBe(gc);
  });
  it('falls back to nativePromise when the plugin object is missing but the header is there', async () => {
    const sent: [string, string, unknown][] = [];
    g.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: {},
      PluginHeaders: [{ name: 'GameCenter' }],
      nativePromise: (p: string, m: string, o?: unknown) => (sent.push([p, m, o]), Promise.resolve({ value: true })),
    };
    const b = playGamesBridge();
    expect(b).not.toBeNull();
    expect(await b!.available()).toEqual({ value: true });
    await b!.submitScore({ board: 'best', score: 3 });
    expect(sent).toEqual([
      ['GameCenter', 'available', undefined],
      ['GameCenter', 'submitScore', { board: 'best', score: 3 }],
    ]);
    expect(bridgeDiagnosis({ wired: true })).toBe('n1 s:gamecenter p0 h1 w:1');
  });
  it('is null on a native platform with neither the plugin object nor its header', () => {
    g.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {}, PluginHeaders: [{ name: 'AdMob' }], nativePromise: () => Promise.resolve({}) };
    expect(playGamesBridge()).toBeNull();
    expect(bridgeDiagnosis({ wired: null })).toBe('n1 s:gamecenter p0 h0 w:?');
  });
});

describe('a bridge that fails or does not answer', () => {
  it('reports unavailable with the error, and asks again on the next start', async () => {
    let fail = true;
    const f = fakeBridge();
    const bridge: PlayGamesBridge = { ...f.bridge, available: () => (fail ? Promise.reject(new Error('boom')) : Promise.resolve({ value: true })) };
    const o = createOnline({ service: 'gamecenter', bridge, storage: memoryStorage(), boards, scores: () => ({}) });
    await o.start();
    expect(o.state()).toBe('unavailable');
    expect(o.diagnosis()).toContain('e:boom');
    fail = false;
    await o.start();
    expect(o.state()).toBe('signed-out');
  });
  it('does not wait forever for available()', async () => {
    vi.useFakeTimers();
    try {
      const f = fakeBridge();
      const bridge: PlayGamesBridge = { ...f.bridge, available: () => new Promise(() => {}) };
      const o = createOnline({ service: 'gamecenter', bridge, storage: memoryStorage(), boards, scores: () => ({}) });
      const started = o.start();
      await vi.advanceTimersByTimeAsync(6000);
      await started;
      expect(o.state()).toBe('unavailable');
      expect(o.diagnosis()).toContain('available timeout');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('in-game table', () => {
  const gc = (loadTop?: PlayGamesBridge['loadTop']) => {
    const f = fakeBridge({ autoSignIn: true });
    const storage = memoryStorage();
    storage.setItem('oyun.online.joined', '1');
    const bridge: PlayGamesBridge = loadTop ? { ...f.bridge, loadTop } : f.bridge;
    return createOnline({ bridge, service: 'gamecenter', storage, boards, scores: () => ({}) });
  };

  it('is null before sign-in and without loadTop', async () => {
    const o = createOnline({ bridge: fakeBridge().bridge, service: 'gamecenter', storage: memoryStorage(), boards, scores: () => ({}) });
    await o.start();
    expect(await o.table('best', 'top')).toBeNull();
    const old = gc();
    await old.signIn();
    expect(await old.table('best', 'top')).toBeNull();
  });

  it('sorts valid rows, drops malformed ones and keeps the own line', async () => {
    const seen: unknown[] = [];
    const o = gc((opts) => {
      seen.push(opts);
      return Promise.resolve({
        entries: [
          { rank: 2, name: 'Bo', score: 90 },
          { rank: 1, name: 'Ada', score: 120, display: '120 m', me: true },
          { rank: 'x', name: 'bad', score: 1 },
          null,
        ],
        total: 3456,
      });
    });
    await o.signIn();
    const t = await o.table('best', 'around');
    expect(seen).toEqual([{ board: 'best', scope: 'around', count: 50 }]);
    expect(t?.rows.map((r) => r.rank)).toEqual([1, 2]);
    expect(t?.me).toEqual({ rank: 1, name: 'Ada', score: 120, display: '120 m', me: true });
    expect(t?.total).toBe(3456);
  });

  it('asks loadMine for the own line when the window lacks it (Play Games)', async () => {
    const o = gc(() => Promise.resolve({ entries: [{ rank: 1, name: 'Top', score: 999 }] }));
    await o.signIn();
    const t = await o.table('best', 'top');
    expect(t?.me).toMatchObject({ rank: 7, score: 40, me: true });
  });

  it('is null when the load fails, and for an unknown board', async () => {
    const o = gc(() => Promise.reject(new Error('offline')));
    await o.signIn();
    expect(await o.table('best', 'top')).toBeNull();
    expect(await o.table('nope', 'top')).toBeNull();
  });
});
