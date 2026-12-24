/**
 * The line to the match server: a WebSocket that says hello, keeps itself awake with pings, notices
 * when it is dead and calls again until it is closed on purpose. It knows nothing of the match.
 */
import type { Card, ToPhone, ToServer } from '@oyun/core/net';
import { ARENA } from '@sim/arena';
import { DEV_SERVER } from '../dev';

/** Where the match server is ("wss://…"); empty in a build without one: then nothing online is offered. */
export const SERVER: string = (DEV_SERVER ?? (import.meta.env.VITE_OYUN_ONLINE as string | undefined) ?? '').replace(/\/+$/, '');

const PING = 10_000;
/** no word for this long: the line is dead, whatever the system says */
const DEAD = 24_000;
const RETRY = [300, 800, 1500, 2500, 4000] as const;

export interface LineHooks {
  message(m: ToPhone): void;
  /** the line is up (hello is said) or down; `tries` calls since it was last up */
  state(up: boolean, tries: number): void;
}
export interface Line {
  readonly up: boolean;
  say(m: ToServer): boolean;
  /** hangs up; nothing is heard any more */
  close(): void;
  /** hangs up and calls again at once */
  again(): void;
}

export const newKey = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function openLine(path: string, key: string, card: Card, hooks: LineHooks): Line {
  let ws: WebSocket | null = null;
  let up = false;
  let over = false;
  let tries = 0;
  let heard = 0;
  let retry = 0;

  const drop = (): void => {
    const old = ws;
    ws = null;
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = old.onerror = null;
    try {
      old.close();
    } catch {
      /* it never opened */
    }
  };
  const lost = (): void => {
    if (over) return;
    drop();
    up = false;
    tries += 1;
    hooks.state(false, tries);
    window.clearTimeout(retry);
    retry = window.setTimeout(call, RETRY[Math.min(tries, RETRY.length) - 1]);
  };
  const call = (): void => {
    if (over) return;
    drop();
    let s: WebSocket;
    try {
      s = new WebSocket(`${SERVER}/v1/okcu/${path}`);
    } catch {
      return lost();
    }
    ws = s;
    heard = performance.now();
    s.onopen = () => {
      s.send(JSON.stringify({ t: 'hello', v: ARENA.version, key, card } satisfies ToServer));
      up = true;
      hooks.state(true, tries);
    };
    s.onmessage = (e) => {
      heard = performance.now();
      if (typeof e.data !== 'string' || e.data === 'pong') return;
      let m: ToPhone;
      try {
        m = JSON.parse(e.data) as ToPhone;
      } catch {
        return;
      }
      tries = 0;
      hooks.message(m);
    };
    s.onclose = s.onerror = lost;
  };
  const beat = window.setInterval(() => {
    if (!ws || over) return;
    if (performance.now() - heard > DEAD) return lost();
    if (ws.readyState === WebSocket.OPEN) ws.send('ping');
  }, PING);
  // back from the background, or the network is: do not wait for the next try
  const wake = (): void => {
    if (over || document.hidden) return;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      window.clearTimeout(retry);
      call();
    } else {
      // (a socket that slept may only look open: it must answer soon)
      heard = Math.min(heard, performance.now() - DEAD + 4000);
      ws.send('ping');
      window.setTimeout(() => {
        if (!over && ws && performance.now() - heard > DEAD) lost();
      }, 4200);
    }
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  call();

  return {
    get up() {
      return up;
    },
    say(m) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(m));
      return true;
    },
    close() {
      over = true;
      up = false;
      window.clearInterval(beat);
      window.clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      drop();
    },
    again() {
      if (over) return;
      window.clearTimeout(retry);
      call();
    },
  };
}
