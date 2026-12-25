import { collectErrors, expect, openGame, act, shot, state, test, waitForScene } from '@oyun/core/e2e';
import type { CDPSession, Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { SAVE_VERSION } from '../../src/save';

const gameDir = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

interface Pt {
  x: number;
  y: number;
}
interface Dig {
  block: string;
  taps: number;
  fever: number;
  drillFuel: number;
  hold: 'drill' | 'charge' | null;
  ui: { block: Pt };
}
const dig = async (page: Page): Promise<Dig> => (await state(page)).data as unknown as Dig;

/** Real multi-touch through the browser: `down` is every finger on the glass after this event. */
async function fingers(cdp: CDPSession, page: Page, type: 'touchStart' | 'touchMove' | 'touchEnd', down: (Pt & { id: number })[]): Promise<void> {
  const r = await page.evaluate(() => {
    const b = document.querySelector('canvas')!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width };
  });
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: down.map((p) => ({ id: p.id, x: r.x + (p.x / 720) * r.w, y: r.y + (p.y / 720) * r.w })) });
}

/** The Coal Swamp with a hard vein up, one tap short of fever (`charge` = 240 is full). */
async function open(page: Page, feverCharge: number): Promise<CDPSession> {
  await page.addInitScript(
    ([v, feverCharge]) => {
      const data = { layer: 4, unlocked: 4, combo: 1, feverCharge, block: { kind: 'vein', timer: -1 }, stats: { taps: 50, rolls: 50, playSeconds: 60 }, glintIn: 500, tips: ['vein', 'fever', 'drill', 'dust', 'power', 'combo', 'odds', 'weak', 'luck', 'news-depth'], lastSeen: Date.now() };
      localStorage.setItem('oyun:fosil:save', JSON.stringify({ v, data }));
    },
    [SAVE_VERSION, feverCharge] as const,
  );
  await openGame(page, { seed: 1, lang: 'tr' });
  await act(page, 'play');
  await waitForScene(page, 'dig');
  await page.waitForTimeout(700);
  return page.context().newCDPSession(page);
}
const holdIs = (page: Page, hold: string | null) => page.waitForFunction((h) => window.__OYUN__?.state().data.hold === h, hold, { timeout: 15_000, polling: 50 });

test('a finger held on a hard vein charges, and letting go strikes once', async ({ page }) => {
  const errors = collectErrors(page);
  const cdp = await open(page, 0);
  const b = (await dig(page)).ui.block;
  expect((await dig(page)).block).toBe('vein');
  const before = (await dig(page)).taps;
  await fingers(cdp, page, 'touchStart', [{ id: 1, ...b }]);
  await holdIs(page, 'charge');
  expect((await dig(page)).taps).toBe(before);
  await page.waitForTimeout(900);
  await shot(page, gameDir, 'hold-vein');
  await fingers(cdp, page, 'touchEnd', []);
  await page.waitForFunction((n) => window.__OYUN__?.state().data.taps === n, before + 1, { timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('in fever a hold drills straight through a vein, and a second finger does not stop it', async ({ page }) => {
  const errors = collectErrors(page);
  // any strike fills the last bit: a strike adds the combo, which drains while a slow machine waits
  const cdp = await open(page, 239.99);
  const b = (await dig(page)).ui.block;
  // a charged strike sets the fire off; the next hold is the drill although the block is a vein
  await fingers(cdp, page, 'touchStart', [{ id: 1, ...b }]);
  await holdIs(page, 'charge');
  await fingers(cdp, page, 'touchEnd', []);
  await page.waitForFunction(() => (window.__OYUN__?.state().data.fever as number) > 0, null, { timeout: 10_000 });
  const left = { id: 1, x: b.x - 120, y: b.y };
  const right = { id: 2, x: b.x + 120, y: b.y + 40 };
  await fingers(cdp, page, 'touchStart', [left]);
  await holdIs(page, 'drill');
  await fingers(cdp, page, 'touchStart', [left, right]);
  await fingers(cdp, page, 'touchEnd', [left]);
  const a = await dig(page);
  expect(a.hold).toBe('drill');
  await page.waitForFunction((n) => (window.__OYUN__?.state().data.taps as number) > n + 5 || window.__OYUN__?.state().data.drillFuel === 0, a.taps, { timeout: 15_000 });
  await shot(page, gameDir, 'hold-drill');
  expect((await dig(page)).taps).toBeGreaterThan(a.taps);
  await fingers(cdp, page, 'touchEnd', []);
  await holdIs(page, null);
  expect(errors).toEqual([]);
});
