import { act, collectErrors, expect, openGame, state, test } from '@oyun/core/e2e';
import { encodeChallenge } from '@oyun/core/pure';
import type { Browser, BrowserContext, Page } from '@playwright/test';

/**
 * Ghost race and friends' challenges in the built game, on a stepped clock: the best attempt of a
 * level flies beside the next one and is passed once; it survives a reload, its switch hides it, a
 * continued run never becomes one; an endless record can be raced again on its own seed; a link
 * (?k=CODE) shows its card at the title, plays the friend's shaft even while Endless is locked,
 * says plainly who won, and sends the run back.
 */
interface GhostState {
  on: boolean;
  has: boolean;
  endY: number;
  seen: number;
  passed: boolean;
  own: number;
  ownPassed: boolean;
  friend: number;
  friendPassed: boolean;
}
type Data = Record<string, unknown> & {
  phase: string;
  mode: string;
  y: number;
  height: number;
  best: number;
  wallet: number;
  banner: string;
  badge: string;
  canShare: boolean;
  canContinue: boolean;
  canRace: boolean;
  racing: boolean;
  dareCard: boolean;
  dare: { mode: string; seed: number; height: number } | null;
  endlessSeed: number;
  endlessBest: number;
  diveBest: number;
  ghost: GhostState;
};
const data = async (page: Page): Promise<Data> => (await state(page)).data as Data;

/** A player who knows the controls and the banners; levels 1..done finished. */
function player(done: number, extra: Record<string, unknown> = {}): string {
  const levels = Array.from({ length: 50 }, (_, i) => (i < done ? { best: 100, attempts: 2, gemMask: 0, done: true, stars: 1, bestDate: '2026-12-20' } : { best: 0, attempts: 0, gemMask: 0, done: false, stars: 0, bestDate: '' }));
  return JSON.stringify({
    v: 3,
    data: { unlocked: done + 1, levels, gems: 0, skin: { shape: 0, trail: 0, ownedShapes: 1, ownedTrails: 1 }, endlessBest: 0, endlessDate: '', daily: { date: '', best: 0, streak: 0, lastDate: '', gems: [], bestStreak: 0, days: 0, paid: '', history: [] }, finishes: done, played: true, tutorial: true, achievements: 0, rankSeen: 0, cues: 0xffff, stats: { attempts: 2 * done, bestEdge: 0, bestFlow: 0 }, ...extra },
  });
}

async function open(browser: Browser, o: { save?: string; query?: string } = {}): Promise<{ ctx: BrowserContext; page: Page; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors = collectErrors(page);
  if (o.save) {
    await ctx.addInitScript((s) => {
      if (sessionStorage.getItem('kvSeeded')) return;
      sessionStorage.setItem('kvSeeded', '1');
      localStorage.setItem('oyun:kivilcim:save', s);
    }, o.save);
  }
  await page.clock.install({ time: new Date('2026-12-24T10:00:00') });
  await load(page, o.query);
  return { ctx, page, errors };
}

async function load(page: Page, query?: string): Promise<void> {
  await page.clock.resume(); // a page boots on a running clock
  await openGame(page, { seed: 1, lang: 'en', ...(query ? { query } : {}) });
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 2000);
}

async function until(page: Page, what: string, ok: (d: Data) => boolean, step = 50, max = 600): Promise<Data> {
  for (let k = 0; k < max; k++) {
    const d = await data(page);
    if (ok(d)) return d;
    await page.clock.fastForward(step);
  }
  throw new Error(`never: ${what}`);
}

/** Fly on autopilot to height y, let go, and die. */
async function dieAfter(page: Page, y: number): Promise<Data> {
  await act(page, 'autopilot', true);
  await until(page, `height ${y}`, (d) => d.phase === 'playing' && d.y > y);
  await act(page, 'autopilot', false);
  const d = await until(page, 'a death', (x) => x.phase === 'dead');
  for (let k = 0; k < 8; k++) await page.clock.fastForward(100);
  return d;
}

test('the best attempt of a level flies along, is passed once, and outlives a reload', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page, errors } = await open(browser, { save: player(5) });
  await act(page, 'start', { mode: 'level', level: 6 });
  expect((await data(page)).ghost.has).toBe(false);
  // a first attempt that presses once and lets go: straight into the left wall
  await act(page, 'tap');
  const first = await until(page, 'a death', (d) => d.phase === 'dead');
  expect(first.ghost).toMatchObject({ has: true, endY: Math.round(first.y), passed: false });
  for (let k = 0; k < 8; k++) await page.clock.fastForward(100);

  // the second flies another line: the ghost is seen beside it, then left behind with one banner
  await act(page, 'autopilot', true);
  await act(page, 'tap');
  let seen = 0;
  const past = await until(page, 'the pass', (d) => {
    if (d.y < first.y) expect(d.ghost.passed).toBe(false);
    seen = Math.max(seen, d.ghost.seen);
    return d.ghost.passed || d.phase === 'dead';
  }, 17);
  expect(past.phase).toBe('playing');
  expect(past.y).toBeGreaterThan(first.y);
  expect(seen).toBeGreaterThan(0.5);
  await page.clock.fastForward(33);
  expect((await data(page)).banner).toBe('PAST YOUR BEST!');
  await until(page, 'the banner gone', (d) => d.banner === '');
  const later = await until(page, 'more height', (d) => d.y > first.y + 1200);
  expect(later.banner).not.toMatch(/BEST|GHOST/);

  // a better attempt takes its place
  await act(page, 'autopilot', false);
  const second = await until(page, 'a death', (d) => d.phase === 'dead');
  expect(second.y).toBeGreaterThan(first.y + 1000);
  expect(second.ghost.endY).toBe(Math.round(second.y));

  // a reload keeps it; the switch on the title hides it, and that is remembered
  await load(page);
  await act(page, 'ghost');
  expect((await data(page)).ghost.on).toBe(false);
  await load(page);
  await act(page, 'start', { mode: 'level', level: 6 });
  expect((await data(page)).ghost).toMatchObject({ on: false, has: true, endY: second.ghost.endY });
  await act(page, 'autopilot', true);
  await until(page, 'half way', (d) => {
    expect(d.ghost.seen).toBe(0);
    return d.y > 1500;
  }, 100);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('a continued run gets further but never becomes the ghost', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page, errors } = await open(browser, { save: player(12) });
  await act(page, 'start', { mode: 'level', level: 9 });
  await act(page, 'autopilot', true);
  const gate = await until(page, 'a gate on the way', (d) => (d.nextGateIn as number) > 0);
  const gateY = gate.y + (gate.nextGateIn as number);
  const first = await dieAfter(page, gateY + 200);
  expect(first.canContinue).toBe(true);
  await act(page, 'continue');
  await until(page, 'the revive', (d) => d.phase === 'ready');
  const second = await dieAfter(page, first.y + 800);
  expect(second.best).toBeGreaterThanOrEqual(first.best);
  expect(second.y).toBeGreaterThan(first.y);
  expect(second.ghost.endY).toBe(Math.round(first.y));
  expect(errors).toEqual([]);
  await ctx.close();
});

test('an endless record is raced again on its own seed, with its ghost and its flags', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page, errors } = await open(browser, { save: player(5) });
  await act(page, 'start', { mode: 'endless' });
  expect((await data(page)).canRace).toBe(false);
  const first = await dieAfter(page, 1500);
  expect(first.ghost.own).toBe(-1); // no record yet when it started
  await load(page);
  await act(page, 'start', { mode: 'endless' });
  let d = await data(page);
  expect(d.canRace).toBe(true);
  expect(d.ghost).toMatchObject({ own: (first.height + 1) * 10 });
  await act(page, 'race');
  d = await data(page);
  expect(d).toMatchObject({ racing: true, endlessSeed: first.endlessSeed });
  expect(d.ghost).toMatchObject({ has: true, endY: Math.round(first.y) });
  // passing it is one moment: ghost and flags together
  await act(page, 'autopilot', true);
  d = await until(page, 'the pass', (x) => x.ghost.passed || x.phase === 'dead', 17);
  expect(d.ghost).toMatchObject({ passed: true, ownPassed: true });
  await page.clock.fastForward(33);
  expect((await data(page)).banner).toBe('PAST YOUR BEST!');
  expect(errors).toEqual([]);
  await ctx.close();
});

test('a link opens the friend\'s shaft from the title, says who won, and sends one back', async ({ browser }) => {
  test.setTimeout(240_000);
  const code = encodeChallenge({ game: 'kivilcim', mode: 0, seed: 4242, score: 130 });
  // Endless is still locked for this player
  const { ctx, page, errors } = await open(browser, { save: player(0), query: `k=${code}` });
  let d = await until(page, 'the card', (x) => x.dareCard);
  expect(d.phase).toBe('title');
  for (let k = 0; k < 5; k++) await page.clock.fastForward(100);
  // a finger beside the buttons neither starts a run nor closes the card
  await page.touchscreen.tap(195, 30);
  await page.touchscreen.tap(195, 360);
  await page.clock.fastForward(50);
  expect(await data(page)).toMatchObject({ phase: 'title', dareCard: true });

  await act(page, 'darePlay');
  d = await until(page, 'the shaft', (x) => x.phase === 'ready');
  expect(d).toMatchObject({ mode: 'endless', endlessSeed: 4242, dare: { mode: 'endless', seed: 4242, height: 130 }, canRace: false, dareCard: false });
  expect(d.ghost.friend).toBe(1310);
  const short = await dieAfter(page, 700);
  expect(short.height).toBeLessThan(130);
  expect(short).toMatchObject({ badge: `${130 - short.height} m short of your friend`, canShare: true, endlessBest: short.height });

  // a retry flies the same shaft against the same line
  await act(page, 'autopilot', true);
  await act(page, 'tap');
  d = await until(page, 'the friend passed', (x) => x.ghost.friendPassed || x.phase === 'dead', 33);
  expect(d).toMatchObject({ phase: 'playing', endlessSeed: 4242 });
  expect(d.y).toBeGreaterThanOrEqual(1310);
  await page.clock.fastForward(33);
  expect((await data(page)).banner).toBe('PAST YOUR FRIEND!');
  await act(page, 'autopilot', false);
  const won = await until(page, 'a death', (x) => x.phase === 'dead');
  expect(won).toMatchObject({ badge: 'YOU BEAT YOUR FRIEND!', endlessBest: won.height });
  for (let k = 0; k < 5; k++) await page.clock.fastForward(100);

  // back to the friend: the same seed with this height
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }));
  await act(page, 'share');
  await page.clock.fastForward(100);
  const sent = await page.evaluate(() => navigator.clipboard.readText());
  expect(sent).toContain(`I climbed ${won.height} m. Can you beat me?`);
  expect(sent).toContain(`/meydan/kivilcim/?k=${encodeChallenge({ game: 'kivilcim', mode: 0, seed: 4242, score: won.height })}`);
  expect((await data(page)).phase).toBe('dead');

  // home: the challenge is over, its card does not come again
  await act(page, 'home');
  await until(page, 'the title', (x) => x.phase === 'title');
  for (let k = 0; k < 12; k++) await page.clock.fastForward(100);
  expect(await data(page)).toMatchObject({ dare: null, dareCard: false });
  expect(errors).toEqual([]);
  await ctx.close();
});

test('"Not now" puts a challenge away; a code of another game or a damaged one shows nothing', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page, errors } = await open(browser, { save: player(5), query: `k=${encodeChallenge({ game: 'kivilcim', mode: 1, seed: 7, score: 88 })}` });
  await until(page, 'the card', (d) => d.dareCard);
  for (let k = 0; k < 5; k++) await page.clock.fastForward(100);
  await page.touchscreen.tap(195, 588); // the button itself, with a finger
  for (let k = 0; k < 10; k++) await page.clock.fastForward(100);
  expect(await data(page)).toMatchObject({ phase: 'title', dareCard: false, dare: null });
  for (const bad of [encodeChallenge({ game: 'okcu', mode: 0, seed: 7, score: 88 }), encodeChallenge({ game: 'kivilcim', mode: 9, seed: 7, score: 88 }), 'HELLO']) {
    await load(page, `k=${bad}`);
    for (let k = 0; k < 12; k++) await page.clock.fastForward(100);
    expect(await data(page), bad).toMatchObject({ phase: 'title', dareCard: false });
  }
  expect(errors).toEqual([]);
  await ctx.close();
});
