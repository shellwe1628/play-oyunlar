import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdPacing, createCapacitorPlatform, createVibration, createWebPlatform, memoryStorage, pacePlatform, startPlayClock, type AdMobBridge, type InterstitialResult, type VisibilitySource } from '../src/pure';

const MIN = 60_000;
const doc: VisibilitySource = { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined };

function fakeAds(result: InterstitialResult = 'shown') {
  const calls: string[] = [];
  return {
    calls,
    showInterstitial: (placement: string) => {
      calls.push(placement);
      return Promise.resolve(result);
    },
  };
}

afterEach(() => vi.useRealTimers());

/** Play `minutes` (the clock counts at most a minute per call). */
function play(p: { addPlay(ms: number): void }, minutes: number): void {
  for (let i = 0; i < minutes; i++) p.addPlay(MIN);
}

describe('ad pacing', () => {
  it('shows nothing before 15 minutes of play, then one interstitial at the next break', async () => {
    const ads = fakeAds();
    const p = createAdPacing(ads, { storage: memoryStorage(), key: 'k', random: () => 0 });
    expect(p.targetMs).toBe(15 * MIN);
    for (let i = 0; i < 14; i++) p.addPlay(MIN);
    expect(await p.adBreak('level_end')).toBe('skipped');
    p.addPlay(MIN);
    expect(p.due()).toBe(true);
    expect(await p.adBreak('level_end')).toBe('shown');
    expect(ads.calls).toEqual(['level_end']);
    // the count starts again
    expect(p.playedMs).toBe(0);
    expect(await p.adBreak('level_end')).toBe('skipped');
  });

  it('draws the target between 15 and 20 minutes', () => {
    const hi = createAdPacing(fakeAds(), { storage: memoryStorage(), key: 'k', random: () => 1 });
    expect(hi.targetMs).toBe(20 * MIN);
    const mid = createAdPacing(fakeAds(), { storage: memoryStorage(), key: 'k', random: () => 0.5 });
    expect(mid.targetMs).toBe(17.5 * MIN);
  });

  it('never right after a rewarded ad', async () => {
    let t = 1_000_000;
    const ads = fakeAds();
    const p = createAdPacing(ads, { storage: memoryStorage(), key: 'k', random: () => 0, now: () => t });
    for (let i = 0; i < 20; i++) p.addPlay(MIN);
    p.noteRewarded();
    expect(await p.adBreak('run_end')).toBe('skipped');
    t += 3 * MIN;
    expect(await p.adBreak('run_end')).toBe('shown');
  });

  it('keeps the played time across restarts (storage)', () => {
    const storage = memoryStorage();
    const a = createAdPacing(fakeAds(), { storage, key: 'k', random: () => 0.3 });
    play(a, 7);
    a.flush();
    const b = createAdPacing(fakeAds(), { storage, key: 'k', random: () => 0.9 });
    expect(b.playedMs).toBe(7 * MIN);
    expect(b.targetMs).toBe(a.targetMs);
  });

  it('an unavailable ad is retried a couple of play minutes later, not at every break', async () => {
    const ads = fakeAds('unavailable');
    const p = createAdPacing(ads, { storage: memoryStorage(), key: 'k', random: () => 0 });
    play(p, 15);
    expect(await p.adBreak('a')).toBe('unavailable');
    expect(await p.adBreak('b')).toBe('skipped');
    play(p, 2);
    expect(await p.adBreak('c')).toBe('unavailable');
    expect(ads.calls).toEqual(['a', 'c']);
  });

  it('one call never counts more than a minute; damaged storage starts over', () => {
    const storage = memoryStorage({ k: '{"played":"x"' });
    const p = createAdPacing(fakeAds(), { storage, key: 'k' });
    expect(p.playedMs).toBe(0);
    p.addPlay(10 * MIN);
    p.addPlay(Number.NaN);
    p.addPlay(-5);
    expect(p.playedMs).toBe(MIN);
  });

  it('the play clock counts only visible, unpaused time', () => {
    vi.useFakeTimers();
    const p = createAdPacing(fakeAds(), { storage: memoryStorage(), key: 'k' });
    const page = { hidden: false };
    const platform = { paused: false };
    const stop = startPlayClock(p, platform, { doc: page });
    vi.advanceTimersByTime(5000);
    expect(p.playedMs).toBe(5000);
    page.hidden = true;
    vi.advanceTimersByTime(5000);
    page.hidden = false;
    platform.paused = true;
    vi.advanceTimersByTime(5000);
    expect(p.playedMs).toBe(5000);
    stop();
  });
});

describe('vibration switch and the paced platform', () => {
  it('defaults on, off with reduced motion, and persists', () => {
    const storage = memoryStorage();
    expect(createVibration(storage, 'v').on).toBe(true);
    expect(createVibration(memoryStorage(), 'v', true).on).toBe(false);
    createVibration(storage, 'v').toggle();
    expect(createVibration(storage, 'v').on).toBe(false);
  });

  it('haptics follow the switch; rewarded ads hold interstitials back', async () => {
    const web = createWebPlatform({ document: doc });
    const pacing = createAdPacing(web, { storage: memoryStorage(), key: 'k', random: () => 0 });
    const vib = createVibration(memoryStorage(), 'v');
    const p = pacePlatform(web, pacing, vib);
    p.haptic('light');
    vib.set(false);
    p.haptic('light');
    expect(web.history.filter((h) => h.call === 'haptic')).toHaveLength(1);
    play(pacing, 60);
    expect(await p.showRewarded('double')).toBe('granted');
    expect(pacing.due()).toBe(false);
    expect(p.name).toBe('web');
  });
});

describe('capacitor platform: AdMob interstitial', () => {
  function fakeAdMob(fail = false): AdMobBridge & { calls: string[] } {
    const calls: string[] = [];
    const listeners = new Map<string, Set<() => void>>();
    return {
      calls,
      initialize: () => (calls.push('initialize'), Promise.resolve()),
      prepareRewardVideoAd: () => (calls.push('prepareRewarded'), Promise.resolve()),
      showRewardVideoAd: () => Promise.resolve(),
      prepareInterstitial: (o) => (calls.push(`prepareInterstitial:${o.adId}:${String(o.npa)}`), Promise.resolve()),
      showInterstitial: () => {
        calls.push('showInterstitial');
        setTimeout(() => {
          for (const fn of listeners.get(fail ? 'interstitialAdFailedToShow' : 'interstitialAdDismissed') ?? []) fn();
        }, 5);
        return Promise.resolve();
      },
      addListener: (e, fn) => {
        const set = listeners.get(e) ?? new Set();
        set.add(fn);
        listeners.set(e, set);
        return { remove: () => void set.delete(fn) };
      },
    };
  }
  const make = (admob: AdMobBridge, interstitialAdId = 'ca-app-pub-1/3') =>
    createCapacitorPlatform({ document: doc, bridge: { Plugins: { AdMob: admob } }, rewardedAdId: 'ca-app-pub-1/2', interstitialAdId, testAds: false });

  it('loads a non-personalised interstitial and pauses until it is dismissed', async () => {
    const admob = fakeAdMob();
    const p = make(admob);
    const events: string[] = [];
    p.onLifecycle((e) => events.push(`${e.type}:${e.reason}`));
    expect(await p.showInterstitial('level_end')).toBe('shown');
    expect(admob.calls).toContain('prepareInterstitial:ca-app-pub-1/3:true');
    expect(admob.calls).toContain('showInterstitial');
    expect(events).toEqual(['pause:ad', 'resume:ad']);
    expect(p.paused).toBe(false);
  });

  it('a failed show is an error, and no unit means unavailable', async () => {
    expect(await make(fakeAdMob(true)).showInterstitial('x')).toBe('error');
    const admob = fakeAdMob();
    expect(await make(admob, '').showInterstitial('x')).toBe('unavailable');
    expect(admob.calls.some((c) => c.startsWith('prepareInterstitial'))).toBe(false);
  });
});
