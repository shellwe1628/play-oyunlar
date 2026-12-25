import { fileURLToPath } from 'node:url';
import { act, collectErrors, expect, openGame, shot, state, test, waitForScene } from '@oyun/core/e2e';
import type { Page } from '@playwright/test';

const gameDir = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

interface Spot {
  x: number;
  y: number;
}
interface Lobby {
  page: string;
  level: number;
  played: number;
  won: number;
  buttons: Record<string, Spot>;
}
interface Duel {
  stage: string;
  round: number;
  startsIn: number;
  wins: [number, number];
  rounds: { score: [number, number]; winner: string | null }[];
  winner: string | null;
  buttons: { again: Spot | null };
}
const duel = async (page: Page): Promise<Duel | null> => ((await state(page)).data as unknown as { duel: Duel | null }).duel;
const lobby = async (page: Page): Promise<Lobby> => (await state(page)).data as unknown as Lobby;

/** A finger on the glass at a place of the layout. */
async function tap(page: Page, at: Spot): Promise<void> {
  const k = page.viewportSize()!.width / 720;
  await page.touchscreen.tap(at.x * k, at.y * k);
}
const until = (page: Page, stage: string, round?: number): Promise<void> =>
  expect
    .poll(async () => {
      const d = await duel(page);
      return d !== null && d.stage === stage && (round === undefined || d.round === round);
    }, { timeout: 40_000, intervals: [100] })
    .toBe(true);

/**
 * A whole live race against the computer, with fingers only: lobby, level, countdown, two rounds
 * against the wall, result, rematch, and out through the pause menu. The hook only reads, and
 * opens and leaves the pause menu.
 */
test('live race: lobby, two rounds, result and rematch by touch; the clock waits in a pause; nothing but its record is saved', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  // the shafts are drawn by the browser: the same ones every time
  await page.addInitScript(() => {
    let n = 7;
    crypto.getRandomValues = <T extends ArrayBufferView | null>(a: T): T => {
      const v = a as unknown as Uint32Array;
      for (let i = 0; i < v.length; i++) v[i] = n = (n * 48_271) % 2_147_483_647;
      return a;
    };
  });
  await openGame(page, { seed: 1, lang: 'tr' });
  const before = (await state(page)).data as unknown as { gems: number; attempts: number; versusAt: Spot };
  await tap(page, before.versusAt);
  await waitForScene(page, 'versus');
  if ((await lobby(page)).page === 'home') await tap(page, (await lobby(page)).buttons.cpu!);
  await expect.poll(async () => (await lobby(page)).page).toBe('cpu');
  await page.waitForTimeout(600); // the cards are in their places
  await tap(page, (await lobby(page)).buttons.level0!);
  await expect.poll(async () => (await lobby(page)).level).toBe(0);
  await shot(page, gameDir, 'versus-lobby');
  await tap(page, (await lobby(page)).buttons.start!);
  await waitForScene(page, 'game');

  // The countdown holds the spark; then it climbs without a touch, and with none it meets the wall.
  await until(page, 'intro', 0);
  expect((await state(page)).data).toMatchObject({ mode: 'versus', phase: 'ready', height: 0 });
  await until(page, 'run', 0);
  await until(page, 'card', 0);
  await shot(page, gameDir, 'versus-round');
  let d = (await duel(page))!;
  expect(d.wins).toEqual([0, 1]);
  expect(d.rounds[0]!.winner).toBe('foe');
  expect(d.rounds[0]!.score[1]).toBeGreaterThan(d.rounds[0]!.score[0]);

  // Paused in the next countdown: the computer waits too.
  await until(page, 'intro', 1);
  await act(page, 'pause');
  await waitForScene(page, 'pause');
  await page.waitForTimeout(400);
  await act(page, 'resume');
  await waitForScene(page, 'game');
  d = (await duel(page))!;
  expect(d.stage).toBe('intro');
  expect(d.startsIn).toBeGreaterThan(0);

  await until(page, 'result');
  await page.waitForTimeout(900);
  await shot(page, gameDir, 'versus-result');
  d = (await duel(page))!;
  expect(d.wins).toEqual([0, 2]);
  expect(d.winner).toBe('foe');

  await tap(page, d.buttons.again!);
  await until(page, 'intro', 0);
  expect((await duel(page))!.wins).toEqual([0, 0]);

  await act(page, 'pause');
  await waitForScene(page, 'pause');
  await act(page, 'quit');
  await waitForScene(page, 'game');
  await expect.poll(async () => ((await state(page)).data as { phase: string }).phase).toBe('title');
  const after = (await state(page)).data as unknown as { gems: number; attempts: number; versusAt: Spot; duel: unknown };
  expect(after.duel).toBeNull();
  expect([after.gems, after.attempts]).toEqual([before.gems, before.attempts]);
  await page.waitForTimeout(900);
  await tap(page, after.versusAt);
  await waitForScene(page, 'versus');
  expect(await lobby(page)).toMatchObject({ played: 1, won: 0 });
  expect(errors).toEqual([]);
});
