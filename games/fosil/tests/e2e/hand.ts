import { expect } from '@oyun/core/e2e';
import type { Page } from '@playwright/test';

/** What the specs that play by touch share: a finger on the page, and texts that may not collide. */
export interface Pt {
  x: number;
  y: number;
}
export interface Box extends Pt {
  t: string;
  w: number;
  h: number;
  /** Letter size: the box has a fifth of it as air above and below the letters. */
  f: number;
}
/** One real finger on the 720-wide page. */
export async function finger(page: Page): Promise<{ down: (p: Pt) => Promise<void>; move: (p: Pt) => Promise<void>; up: () => Promise<void>; tap: (p: Pt) => Promise<void> }> {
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

/** Every text on the page is inside it and none covers another. */
export function expectClear(texts: Box[], height: number, where: string): void {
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
