import { act, collectErrors, expect, openGame, shot, state, test, waitForScene } from '@oyun/core/e2e';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { SAVE_VERSION } from '../../src/save';

const gameDir = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

interface Pt {
  x: number;
  y: number;
}
interface Tree {
  cores: number;
  earned: number;
  skills: Record<string, number>;
  ui: { back: Pt; reset: Pt; learn: Record<string, Pt> };
}
/** A real touchscreen tap at a point of the 720-wide canvas. */
async function tapAt(page: Page, x: number, y: number): Promise<void> {
  const r = await page.evaluate(() => {
    const b = document.querySelector('canvas')!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width };
  });
  await page.touchscreen.tap(r.x + (x / 720) * r.w, r.y + (y / 720) * r.w);
}
const tree = async (page: Page): Promise<Tree> => (await state(page)).data as unknown as Tree;

async function open(page: Page, data: object): Promise<void> {
  await page.addInitScript(([v, data]) => {
    if (!localStorage.getItem('oyun:fosil:save')) localStorage.setItem('oyun:fosil:save', JSON.stringify({ v, data }));
  }, [SAVE_VERSION, data] as const);
  await openGame(page, { seed: 1, lang: 'tr' });
}

test('cores are spent by touch in the skill tree, kept over a reload, and come back on a reset', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, { coreGifts: 12, stats: { taps: 50, rolls: 50, playSeconds: 60 }, lastSeen: Date.now() });
  await act(page, 'skills');
  await waitForScene(page, 'skills');
  await page.waitForTimeout(500);
  const before = await tree(page);
  expect(before.cores).toBe(before.earned);
  expect(before.cores).toBeGreaterThanOrEqual(12);
  // a locked node and a node that can be paid for
  const locked = before.ui.learn['drill-rate'];
  const first = before.ui.learn['drill-fuel'];
  if (!locked || !first) throw new Error('nodes missing');
  await tapAt(page, locked.x, locked.y);
  await page.waitForTimeout(200);
  expect((await tree(page)).skills).toEqual({});
  await tapAt(page, first.x, first.y);
  await page.waitForFunction(() => (window.__OYUN__?.state().data as { skills: Record<string, number> }).skills['drill-fuel'] === 1, undefined, { timeout: 8000 });
  expect((await tree(page)).cores).toBe(before.cores - 2);
  await page.waitForTimeout(1800);
  await shot(page, gameDir, 'skills');

  await page.reload();
  await waitForScene(page, 'menu');
  await act(page, 'skills');
  await waitForScene(page, 'skills');
  await page.waitForTimeout(500);
  expect((await tree(page)).skills).toEqual({ 'drill-fuel': 1 });
  // reset asks once more, then gives everything back
  const { reset } = (await tree(page)).ui;
  await tapAt(page, reset.x, reset.y);
  await page.waitForTimeout(300);
  expect((await tree(page)).skills).toEqual({ 'drill-fuel': 1 });
  await tapAt(page, reset.x, reset.y);
  await page.waitForFunction(() => Object.keys((window.__OYUN__?.state().data as { skills: object }).skills).length === 0, undefined, { timeout: 8000 });
  expect((await tree(page)).cores).toBe(before.cores);
  expect(errors).toEqual([]);
});

test('the weekly calendar gives one gift a day', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, { week: { last: 1, claimed: 2 }, stats: { taps: 50, rolls: 50, playSeconds: 60 }, lastSeen: Date.now() });
  await act(page, 'play');
  await waitForScene(page, 'dig');
  await page.waitForTimeout(600);
  type D = { dailyOpen: boolean; cores: number; week: { claimed: number }; overlay: string | null; ui: { daily: Pt | null } };
  const dig = async (): Promise<D> => (await state(page)).data as unknown as D;
  const was = await dig();
  expect(was.dailyOpen).toBe(true);
  if (!was.ui.daily) throw new Error('no gift button');
  await tapAt(page, was.ui.daily.x, was.ui.daily.y);
  await page.waitForFunction(() => window.__OYUN__?.state().data.overlay === 'daily', undefined, { timeout: 8000 });
  await page.waitForTimeout(900);
  await shot(page, gameDir, 'week');
  const now = await dig();
  // the third day of the week holds a fossil core
  expect(now.week.claimed).toBe(3);
  expect(now.cores).toBe(was.cores + 1);
  expect(now.dailyOpen).toBe(false);
  await act(page, 'close');
  await page.waitForFunction(() => window.__OYUN__?.state().data.overlay !== 'daily', undefined, { timeout: 8000 });
  expect((await dig()).ui.daily).toBeNull();
  expect(errors).toEqual([]);
});
