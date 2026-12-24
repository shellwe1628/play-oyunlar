import { act, collectErrors, expect, openGame, shot, state, test, waitForScene } from '@oyun/core/e2e';
import type { Page } from '@playwright/test';
import { encodeChallenge } from '@oyun/core/pure';
import { fileURLToPath } from 'node:url';
import { SAVE_VERSION } from '../../src/save';
import { SKELETONS, type BoneId, type SkeletonId } from '../../src/sim/skeletons';

/** The Hall of Giants and the 60 second challenge, by real touch on the built game. */
const gameDir = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

interface Pt {
  x: number;
  y: number;
}
interface Box extends Pt {
  t: string;
  w: number;
  h: number;
  /** Letter size: the box has a fifth of it as air above and below the letters. */
  f: number;
}
interface Hall {
  id: SkeletonId;
  ready: boolean;
  waking: boolean;
  alive: boolean;
  placed: BoneId[];
  loose: BoneId[];
  texts: Box[];
  ui: { shelf: { bone: BoneId; x: number; y: number; to: Pt }[]; lift: number; thumbs: Pt[]; back: Pt; dig: Pt };
}
interface Duel {
  phase: 'card' | 'play' | 'result';
  seed: number;
  target: number | null;
  score: number;
  left: number;
  streak: number;
  best: number;
  verdict: string | null;
  lastShare: string;
  texts: Box[];
  ui: { block: Pt; spot: Pt | null; start: Pt | null; share: Pt | null; retry: Pt | null; menu: Pt | null };
}
const read = async <T>(page: Page): Promise<T> => (await state(page)).data as unknown as T;
const save = (bones: object, more: object = {}): object => ({ dust: 100, unlocked: 3, layer: 0, stats: { taps: 90, rolls: 90, playSeconds: 900 }, rank: 6, lastSeen: Date.now(), bones, ...more });
const bonesOf = (id: SkeletonId): BoneId[] => [...SKELETONS.find((s) => s.id === id)!.bones];

async function start(page: Page, data: object, lang: 'tr' | 'en' = 'tr', query = ''): Promise<void> {
  await page.addInitScript(([v, data]) => {
    if (!localStorage.getItem('oyun:fosil:save')) localStorage.setItem('oyun:fosil:save', JSON.stringify({ v, data }));
  }, [SAVE_VERSION, data] as const);
  await openGame(page, { seed: 1, lang, query });
}

/** One real finger on the 720-wide page. */
async function finger(page: Page): Promise<{ down: (p: Pt) => Promise<void>; move: (p: Pt) => Promise<void>; up: () => Promise<void>; tap: (p: Pt) => Promise<void> }> {
  const cdp = await page.context().newCDPSession(page);
  const r = await page.evaluate(() => {
    const b = document.querySelector('canvas')!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width };
  });
  const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: Pt): Promise<void> => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ id: 1, x: r.x + (p.x / 720) * r.w, y: r.y + (p.y / 720) * r.w }] : [] });
  };
  const down = (p: Pt): Promise<void> => send('touchStart', p);
  const up = (): Promise<void> => send('touchEnd');
  return {
    down,
    up,
    move: (p) => send('touchMove', p),
    tap: async (p) => {
      await down(p);
      await page.waitForTimeout(40);
      await up();
    },
  };
}

async function toHall(page: Page): Promise<void> {
  await act(page, 'museum');
  await waitForScene(page, 'museum');
  await act(page, 'hall');
  await waitForScene(page, 'hall');
  await page.waitForFunction(() => window.__OYUN__?.state().data.ready === true, undefined, { timeout: 30_000 });
}

function expectClear(texts: Box[], height: number, where: string): void {
  expect(texts.length, where).toBeGreaterThan(3);
  for (const [i, a] of texts.entries()) {
    expect(a.x, `${where}: "${a.t}" left`).toBeGreaterThanOrEqual(0);
    expect(a.x + a.w, `${where}: "${a.t}" right`).toBeLessThanOrEqual(720);
    expect(a.y, `${where}: "${a.t}" top`).toBeGreaterThanOrEqual(0);
    expect(a.y + a.h, `${where}: "${a.t}" bottom`).toBeLessThanOrEqual(height);
    for (const b of texts.slice(i + 1)) {
      const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const dy = Math.min(a.y + a.h - a.f / 5, b.y + b.h - b.f / 5) - Math.max(a.y + a.f / 5, b.y + b.f / 5);
      expect(dx > 4 && dy > 2, `${where}: "${a.t}" and "${b.t}" cover each other`).toBe(false);
    }
  }
}

test('a bone is dragged to its place, another one tapped there, and both stay over a reload', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page, save({ since: 0, rng: 0, giants: { mammoth: { bones: ['skull', 'ribs', 'spine'], placed: [], awake: false } } }));
  await toHall(page);
  let h = await read<Hall>(page);
  expect(h.id).toBe('mammoth');
  expect(h.loose).toHaveLength(3);
  await shot(page, gameDir, 'hall-start');
  const f = await finger(page);

  // dropped far from its place it goes back to the shelf
  const skull = h.ui.shelf.find((s) => s.bone === 'skull')!;
  await f.down(skull);
  for (let i = 1; i <= 5; i++) await f.move({ x: skull.x + i * 60, y: skull.y - i * 20 });
  await f.up();
  await page.waitForTimeout(700);
  h = await read<Hall>(page);
  expect(h.placed).toEqual([]);
  expect(h.loose).toHaveLength(3);

  // dragged to its outline it locks in (the bone hangs a little above the finger)
  const to = { x: skull.to.x + 40, y: skull.to.y + h.ui.lift - 30 };
  await f.down(skull);
  for (let i = 1; i <= 8; i++) {
    await f.move({ x: skull.x + ((to.x - skull.x) * i) / 8, y: skull.y + ((to.y - skull.y) * i) / 8 });
    await page.waitForTimeout(20);
  }
  await f.up();
  await page.waitForFunction(() => (window.__OYUN__?.state().data as unknown as { placed: string[] }).placed.length === 1, undefined, { timeout: 8000 });
  expect((await read<Hall>(page)).placed).toEqual(['skull']);

  // a plain tap sends a bone to its place by itself
  await page.waitForTimeout(400);
  h = await read<Hall>(page);
  await f.tap(h.ui.shelf.find((s) => s.bone === 'ribs')!);
  await page.waitForFunction(() => (window.__OYUN__?.state().data as unknown as { placed: string[] }).placed.length === 2, undefined, { timeout: 8000 });

  await page.reload();
  await waitForScene(page, 'menu');
  await toHall(page);
  h = await read<Hall>(page);
  expect([...h.placed].sort()).toEqual(['ribs', 'skull']);
  expect(h.loose).toEqual(['spine']);
  expect(errors).toEqual([]);
});

test('the last bone wakes the skeleton: the scene can be skipped, the bonus counts, and it stays alive', async ({ page }) => {
  const errors = collectErrors(page);
  const all = bonesOf('serpent');
  await start(page, save({ since: 0, rng: 0, giants: { serpent: { bones: all, placed: all.slice(1), awake: false } } }, { unlocked: 12 }));
  await toHall(page);
  const luck = (await read<{ luck: number }>(page)).luck;
  const f = await finger(page);
  await f.tap((await read<Hall>(page)).ui.shelf[0]!);
  await page.waitForFunction(() => window.__OYUN__?.state().data.waking === true, undefined, { timeout: 8000 });
  await page.waitForTimeout(1500);
  await shot(page, gameDir, 'hall-waking');
  await f.tap({ x: 360, y: 500 });
  await page.waitForFunction(() => window.__OYUN__?.state().data.alive === true, undefined, { timeout: 8000 });
  const h = await read<Hall & { luck: number }>(page);
  expect(h.luck / luck).toBeCloseTo(1.1);
  await page.waitForTimeout(700);
  await shot(page, gameDir, 'hall-alive');
  // it does not wake twice, and it answers a tap
  await f.tap(h.ui.back);
  await waitForScene(page, 'museum');
  await act(page, 'hall');
  await waitForScene(page, 'hall');
  await page.waitForFunction(() => window.__OYUN__?.state().data.ready === true, undefined, { timeout: 30_000 });
  await page.waitForTimeout(400);
  expect((await read<Hall>(page)).waking).toBe(false);
  await act(page, 'pick', 'serpent');
  await page.waitForFunction(() => window.__OYUN__?.state().data.alive === true, undefined, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('the whole coming alive plays to its end by itself', async ({ page }) => {
  const errors = collectErrors(page);
  const all = bonesOf('mammoth');
  await start(page, save({ since: 0, rng: 0, giants: { mammoth: { bones: all, placed: all, awake: false } } }));
  await toHall(page);
  await page.waitForFunction(() => window.__OYUN__?.state().data.waking === true, undefined, { timeout: 10_000 });
  await page.waitForFunction(() => window.__OYUN__?.state().data.alive === true, undefined, { timeout: 60_000 });
  expect(errors).toEqual([]);
});

test('a bone found while digging leaves the dig free and marks the way to the hall', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page, save({ since: 600, rng: 0, giants: {} }, { levels: { pick: 25, luck: 0, assistant: 0, offline: 0 } }));
  await act(page, 'play');
  await waitForScene(page, 'dig');
  await page.waitForTimeout(500);
  type Dig = { looseBones: number; boneTag: boolean; overlay: string | null };
  for (let i = 0; i < 600 && (await read<Dig>(page)).looseBones === 0; i++) await act(page, 'tap');
  const d = await read<Dig>(page);
  expect(d.looseBones).toBe(1);
  await page.waitForFunction(() => window.__OYUN__?.state().data.boneTag === true, undefined, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

// the machine that runs the gate draws in software and can be busy: these play a lot of frames
test.setTimeout(150_000);

test('a challenge link shows its card at the menu; the minute is played by touch and the result is plain', async ({ page }) => {
  const errors = collectErrors(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }));
  await start(page, save({ since: 0, rng: 0, giants: {} }, { duel: { best: 0, plays: 0 } }), 'tr', `k=${encodeChallenge({ game: 'fosil', mode: 0, seed: 1234, score: 60 })}`);
  await page.waitForFunction(() => window.__OYUN__?.state().data.dare !== null, undefined, { timeout: 8000 });
  await page.waitForTimeout(500);
  await shot(page, gameDir, 'duel-link');
  const menu = await read<{ dare: { score: number; seed: number }; ui: { dare: { play: Pt; later: Pt } } }>(page);
  expect(menu.dare).toEqual({ score: 60, seed: 1234 });
  const f = await finger(page);
  await f.tap(menu.ui.dare.play);
  await waitForScene(page, 'duel');
  await page.waitForTimeout(500);
  let d = await read<Duel>(page);
  expect([d.phase, d.seed, d.target]).toEqual(['card', 1234, 60]);
  await f.tap(d.ui.start!);
  await page.waitForFunction(() => window.__OYUN__?.state().data.phase === 'play', undefined, { timeout: 8000 });
  expect((await read<Duel>(page)).left).toBe(60);
  // the first blocks by real touch, right on the mark
  for (let i = 0; i < 14; i++) {
    d = await read<Duel>(page);
    await f.tap(d.ui.spot ?? d.ui.block);
    await page.waitForTimeout(60);
  }
  d = await read<Duel>(page);
  expect(d.score).toBeGreaterThan(0);
  expect(d.left).toBeLessThan(60);
  // the rest of the minute through the same calls
  for (let i = 0; i < 120 && (await read<Duel>(page)).phase === 'play'; i++) {
    await act(page, 'tapSpot');
    await act(page, 'advance', 0.8);
  }
  await page.waitForFunction(() => (window.__OYUN__?.state().data as unknown as { ui: { share: unknown } }).ui.share !== null, undefined, { timeout: 8000 });
  d = await read<Duel>(page);
  expect(d.score).toBeGreaterThan(60);
  expect(d.verdict).toBe(`${d.score - 60} puan farkla geçtin!`);
  expect(d.best).toBe(d.score);
  await page.waitForTimeout(1500);
  await shot(page, gameDir, 'duel-result');
  await f.tap(d.ui.share!);
  await page.waitForFunction(() => window.__OYUN__?.state().data.lastShare === 'copied', undefined, { timeout: 8000 });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`?k=${encodeChallenge({ game: 'fosil', mode: 0, seed: 1234, score: d.score })}`);
  // once more is the same ground, and the card does not come back at the menu
  await f.tap(d.ui.retry!);
  await page.waitForFunction(() => window.__OYUN__?.state().data.phase === 'card', undefined, { timeout: 8000 });
  await page.waitForTimeout(400);
  d = await read<Duel>(page);
  expect([d.seed, d.target]).toEqual([1234, 60]);
  await f.tap(d.ui.menu!);
  await waitForScene(page, 'menu');
  await page.waitForTimeout(500);
  expect((await read<{ dare: unknown }>(page)).dare).toBeNull();
  expect(errors).toEqual([]);
});

for (const [w, h] of [[390, 844], [360, 640]] as const) {
  for (const lang of ['tr', 'en'] as const) {
    test(`no text covers another in the hall and the challenge: ${w}x${h} ${lang}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const giants = { mammoth: { bones: bonesOf('mammoth'), placed: ['tail'], awake: false }, rex: { bones: bonesOf('rex'), placed: bonesOf('rex'), awake: true }, plesio: { bones: ['skull'], placed: ['skull'], awake: false } };
      await start(page, save({ since: 0, rng: 0, giants }, { duel: { best: 12345, plays: 2 } }), lang, `k=${encodeChallenge({ game: 'fosil', mode: 0, seed: 77, score: 104_000 })}`);
      await page.waitForFunction(() => window.__OYUN__?.state().data.dare !== null, undefined, { timeout: 8000 });
      const height = Math.round((h / w) * 720);
      await act(page, 'dare', true);
      await waitForScene(page, 'duel');
      await page.waitForTimeout(600);
      expectClear((await read<Duel>(page)).texts, height, 'start card');
      await act(page, 'start');
      await page.waitForTimeout(2200);
      expectClear((await read<Duel>(page)).texts, height, 'dig');
      await act(page, 'tapSpot');
      for (let i = 0; i < 90 && (await read<Duel>(page)).phase === 'play'; i++) await act(page, 'advance', 1);
      await page.waitForFunction(() => (window.__OYUN__?.state().data as unknown as { ui: { share: unknown } }).ui.share !== null, undefined, { timeout: 8000 });
      await page.waitForTimeout(1200);
      expectClear((await read<Duel>(page)).texts, height, 'result');
      await act(page, 'menu');
      await waitForScene(page, 'menu');
      await toHall(page);
      for (const s of SKELETONS) {
        await act(page, 'pick', s.id);
        await page.waitForFunction((id) => window.__OYUN__?.state().data.ready === true && window.__OYUN__?.state().data.id === id, s.id, { timeout: 30_000 });
        expectClear((await read<Hall>(page)).texts, height, `hall ${s.id}`);
      }
    });
  }
}
