import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHALLENGE_GAMES, CHALLENGE_MAX, challengeFromUrl, challengeSeed, challengeUrl, decodeChallenge, encodeChallenge, shareChallenge, watchChallenges, type Challenge } from '../src/challenge';
import { createRng } from '../src/rng';

const root = (p: string): string => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const some = (n: number): Challenge[] => {
  const r = createRng(5);
  return Array.from({ length: n }, () => ({ game: r.pick(CHALLENGE_GAMES), mode: r.int(0, 31), seed: r.int(0, CHALLENGE_MAX), score: r.int(0, CHALLENGE_MAX) }));
};
const C: Challenge = { game: 'kivilcim', mode: 1, seed: 123456, score: 657 };

describe('challenge code', () => {
  it('gives back what went in, 12 characters', () => {
    for (const c of [...some(500), { ...C, seed: 0, score: 0, mode: 0 }, { ...C, seed: CHALLENGE_MAX, score: CHALLENGE_MAX, mode: 31 }]) {
      const code = encodeChallenge(c);
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{12}$/);
      expect(decodeChallenge(code)).toEqual(c);
    }
  });

  it('caps numbers out of range', () => {
    expect(decodeChallenge(encodeChallenge({ ...C, score: 9e9, mode: -3 }))).toEqual({ ...C, score: CHALLENGE_MAX, mode: 0 });
    expect(decodeChallenge(encodeChallenge({ ...C, score: Number.NaN }))?.score).toBe(0);
  });

  it('refuses a code with one wrong character', () => {
    for (const c of some(40)) {
      const code = encodeChallenge(c);
      for (let i = 0; i < code.length; i++) {
        const other = code[i] === '7' ? '8' : '7';
        expect(decodeChallenge(code.slice(0, i) + other + code.slice(i + 1))).toBeNull();
      }
    }
  });

  it('refuses junk and reads small letters, dashes and look-alikes', () => {
    for (const bad of ['', 'abc', 'x'.repeat(12), '!'.repeat(12), '0'.repeat(12)]) expect(decodeChallenge(bad)).toBeNull();
    const code = encodeChallenge(C);
    expect(decodeChallenge(`${code.slice(0, 4)}-${code.slice(4, 8)} ${code.slice(8)}`.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l'))).toEqual(C);
  });

  it('makes any seed one a code can carry', () => {
    for (const s of [0, -1, 2 ** 32 - 1, 1e12]) expect(challengeSeed(s)).toBeLessThanOrEqual(CHALLENGE_MAX);
    expect(challengeSeed(challengeSeed(987654321))).toBe(challengeSeed(987654321));
  });

  it('reads both kinds of link and nothing else', () => {
    const code = encodeChallenge(C);
    expect(challengeFromUrl(challengeUrl(C))).toEqual(C);
    expect(challengeFromUrl(`com.playoyunlar.sparkrise://meydan/${code}`)).toEqual(C);
    expect(challengeFromUrl(`?seed=1&k=${code}`)).toEqual(C);
    for (const bad of ['', 'https://x.test/', 'https://x.test/?k=%E0%A4%A', `app://baska/${code}`]) expect(challengeFromUrl(bad)).toBeNull();
  });

  it('is read the same way by the web page', () => {
    const js = readFileSync(root('docs/meydan/meydan.js'), 'utf8');
    const box: { OyunMeydan?: { decode(code: string): Challenge | null } } = {};
    runInNewContext(js, box);
    for (const c of some(200)) expect({ ...box.OyunMeydan?.decode(encodeChallenge(c)) }).toEqual(c);
    expect(box.OyunMeydan?.decode('0'.repeat(12))).toBeNull();
  });
});

describe('sharing and opening', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the native share sheet in the app', async () => {
    const share = vi.fn().mockResolvedValue({ shared: true });
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, Plugins: { OyunLink: { share } } });
    expect(await shareChallenge(C, 'hey')).toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'hey', url: challengeUrl(C) });
    share.mockResolvedValue({ shared: false });
    expect(await shareChallenge(C, 'hey')).toBe('dismissed');
    share.mockRejectedValue(new Error('x'));
    expect(await shareChallenge(C, 'hey')).toBe('unavailable');
  });

  it('falls back to the browser sheet, then the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await shareChallenge(C, 'hey')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(`hey\n${challengeUrl(C)}`);
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(Object.assign(new Error('no'), { name: 'AbortError' })) });
    expect(await shareChallenge(C, 'hey')).toBe('dismissed');
    vi.stubGlobal('navigator', {});
    expect(await shareChallenge(C, 'hey')).toBe('unavailable');
  });

  it('hands over the link the app was opened with, now and later, only for this game', async () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
    const urls = [challengeUrl(C), '', challengeUrl({ ...C, game: 'okcu' }), challengeUrl({ ...C, score: 9 })];
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, Plugins: { OyunLink: { takeUrl: () => Promise.resolve({ url: urls.shift() ?? '' }) } } });
    const got: Challenge[] = [];
    const stop = watchChallenges('kivilcim', (c) => got.push(c));
    const settle = (): Promise<void> => new Promise((r) => { setTimeout(r, 0); });
    await settle();
    expect(got).toEqual([C]);
    for (let i = 0; i < 3; i++) { win.dispatchEvent(new Event('oyunlink')); await settle(); }
    expect(got).toEqual([C, { ...C, score: 9 }]);
    stop();
    urls.push(challengeUrl(C));
    win.dispatchEvent(new Event('oyunlink'));
    await settle();
    expect(got).toHaveLength(2);
  });
});

describe('native link plugins', () => {
  it('answer the same calls on both systems and are wired into both builds', () => {
    const java = readFileSync(root('tools/aab/LinkPlugin.java'), 'utf8');
    const swift = readFileSync(root('tools/ipa/LinkPlugin.swift'), 'utf8');
    expect([...java.matchAll(/@PluginMethod\s+public (?:synchronized )?void (\w+)\(/g)].map((m) => m[1]).sort()).toEqual(['share', 'takeUrl']);
    expect([...swift.matchAll(/CAPPluginMethod\(name: "([^"]+)"/g)].map((m) => m[1]).sort()).toEqual(['share', 'takeUrl']);
    for (const src of [java, swift]) expect(src).toContain('oyunlink');
    expect(readFileSync(root('tools/ipa.mjs'), 'utf8')).toContain('LinkPlugin.swift');
    expect(readFileSync(root('tools/aab.mjs'), 'utf8')).toContain('LinkPlugin.java');
  });
});
