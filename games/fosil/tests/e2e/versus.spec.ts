import { act, collectErrors, expect, openGame, shot, state, test, waitForScene } from '@oyun/core/e2e';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { type Box, expectClear, finger, type Pt } from './hand';

/** The live race against the computer, by real touch: a build without a match server offers just that. */
const gameDir = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

interface Lobby {
  page: string;
  online: boolean;
  level: number;
  name: string;
  texts: Box[];
  ui: Record<string, Pt>;
}
interface Race {
  phase: 'card' | 'play' | 'wait' | 'result';
  seed: number;
  score: number;
  foe: number;
  left: number;
  until: number;
  outcome: string;
  names: [string, string];
  question: boolean;
  texts: Box[];
  ui: { block: Pt; quit: Pt; start: Pt | null; retry: Pt | null; fresh: Pt | null; menu: Pt | null; say: Pt | null };
}
const read = async <T>(page: Page): Promise<T> => (await state(page)).data as unknown as T;
const phase = (page: Page, p: Race['phase']): Promise<unknown> =>
  page.waitForFunction((p) => (window.__OYUN__?.state().data as unknown as Race).phase === p, p, { timeout: 30_000 });

async function toLobby(page: Page): Promise<Lobby> {
  const f = await finger(page);
  await f.tap((await read<{ ui: { race: Pt } }>(page)).ui.race);
  await waitForScene(page, 'versus');
  await page.waitForTimeout(700); // the page has come up
  return read<Lobby>(page);
}

test('a race against the computer: level, count, dig, result, rematch, and it is counted', async ({ page }) => {
  const errors = collectErrors(page);
  await openGame(page, { seed: 1, lang: 'tr' });
  const f = await finger(page);
  let lobby = await toLobby(page);
  expect(lobby).toMatchObject({ page: 'cpu', online: false });
  expect(lobby.ui.find).toBeUndefined();

  // another name, another level
  await f.tap(lobby.ui.level1!);
  await page.waitForTimeout(150);
  await f.tap(lobby.ui.level0!);
  await page.waitForTimeout(150);
  lobby = await read<Lobby>(page);
  expect(lobby.level).toBe(0);
  await f.tap(lobby.ui.start!);
  await waitForScene(page, 'race');
  let r = await read<Race>(page);
  expect(r).toMatchObject({ phase: 'card', score: 0, foe: 0 });
  expect(r.names[0]).toBe(lobby.name);
  expect(r.ui.say).toBeNull();

  // the clock starts by itself; before that the block takes no blow
  await f.tap(r.ui.block);
  await act(page, 'advance', 7);
  r = await read<Race>(page);
  expect(r.phase).toBe('play');
  expect(r.left).toBeLessThan(60);

  // both dig: my taps and the rival's own work
  for (let i = 0; i < 90 && (r.score === 0 || i < 12); i++) {
    await f.tap(r.ui.block);
    r = await read<Race>(page);
  }
  expect(r.score).toBeGreaterThan(0);
  await act(page, 'advance', 20);
  r = await read<Race>(page);
  expect(r.foe).toBeGreaterThan(0);

  // giving up asks first, and the computer waits for the answer
  await f.tap(r.ui.quit);
  await page.waitForTimeout(500);
  r = await read<Race>(page);
  expect(r.question).toBe(true);
  const { left } = r;
  await page.waitForTimeout(400);
  expect((await read<Race>(page)).left).toBe(left);
  await f.tap(r.ui.start!);
  await page.waitForTimeout(200);
  expect((await read<Race>(page)).question).toBe(false);

  await act(page, 'advance', 60);
  await phase(page, 'result');
  await page.waitForTimeout(900);
  r = await read<Race>(page);
  expect(r.left).toBe(0);
  expect(r.outcome).toBe(r.score > r.foe ? 'won' : r.score < r.foe ? 'lost' : 'draw');
  await shot(page, gameDir, 'race-result');

  // a rematch is another dig; given up, it counts as a race that was not won
  const { seed } = r;
  await f.tap(r.ui.retry!);
  await phase(page, 'card');
  await page.waitForTimeout(400);
  r = await read<Race>(page);
  expect(r).toMatchObject({ score: 0, foe: 0 });
  expect(r.seed).not.toBe(seed);
  await act(page, 'advance', 8);
  await f.tap(r.ui.quit);
  await page.waitForTimeout(500);
  await f.tap((await read<Race>(page)).ui.menu!);
  await waitForScene(page, 'versus');
  await page.waitForTimeout(300);
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem('oyun:fosil:save') ?? '{}') as { data: { versus: { cpu: { played: number } } } }).data.versus.cpu.played);
  expect(saved).toBe(2);
  expect(errors).toEqual([]);
});

for (const lang of ['tr', 'en'] as const) {
  test(`${lang}: on a small phone no text of the race covers another`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 360, height: 640 });
    // (the longest names)
    await page.addInitScript((name) => localStorage.setItem('oyun:fosil:card', JSON.stringify({ name, look: 0 })), lang === 'tr' ? [6, 17] : [21, 4]);
    await openGame(page, { seed: 1, lang });
    const lobby = await toLobby(page);
    expect(lobby.name).toBe(lang === 'tr' ? 'Rüzgârlı Kaplumbağa' : 'Cheeky Hedgehog');
    expectClear(lobby.texts, 1280, 'lobby');
    const f = await finger(page);
    await f.tap(lobby.ui.start!);
    await waitForScene(page, 'race');
    await act(page, 'advance', 12);
    await page.waitForTimeout(700); // "Go!" has gone
    expectClear((await read<Race>(page)).texts, 1280, 'dig');
    await act(page, 'advance', 60);
    await phase(page, 'result');
    await page.waitForTimeout(1200);
    expectClear((await read<Race>(page)).texts, 1280, 'result');
    expect(errors).toEqual([]);
  });
}
