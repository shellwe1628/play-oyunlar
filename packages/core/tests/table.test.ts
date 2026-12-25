import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NET } from '../src/net/protocol';
import { Table, VERSUS_STRINGS, type TableOptions } from '../src/net/table';

/** Sockets by hand: what was said, and what is heard. */
class Sock {
  static all: Sock[] = [];
  static readonly OPEN = 1;
  readyState = 0;
  said: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    Sock.all.push(this);
  }
  send(t: string): void {
    if (t !== 'ping') this.said.push(JSON.parse(t) as Record<string, unknown>);
  }
  close(): void {
    this.readyState = 3;
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  hear(m: unknown): void {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}
const last = (): Sock => Sock.all.at(-1)!;
const view = (o: object = {}): object => ({ t: 'race', seat: 0, phase: 'play', start: 6000, stop: 70000, foe: { name: [1, 1], look: 1, here: true }, again: [false, false], race: { round: 0, seed: 9, score: [0, 0], done: [false, false], wins: [0, 0], last: null, winner: -1, left: null }, ...o });

let log: string[];
const make = (server = 'ws://x'): Table => {
  const o: TableOptions = {
    game: 'fosil',
    server,
    cardKey: 'k',
    bot: () => () => (t) => ({ s: Math.floor(t), x: 0, e: false }),
    race: {
      round: (r) => log.push(`round ${r.n} ${r.seed}`),
      foe: (s) => log.push(`foe ${s.s}`),
      scored: (l) => log.push(`scored ${l.score.join('-')}`),
      over: (w, left) => log.push(`over ${w} ${left}`),
      emote: (s, e) => log.push(`emote ${s} ${e}`),
    },
    change: () => undefined,
    broken: (t) => log.push(`broken ${t}`),
  };
  return new Table(o);
};

beforeEach(() => {
  vi.useFakeTimers();
  log = [];
  Sock.all = [];
  vi.stubGlobal('WebSocket', Sock);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('removeEventListener', () => undefined);
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the page before a race', () => {
  it('finds a rival, races, and hears the result once', () => {
    const t = make();
    t.hunt();
    expect(last().url).toBe('ws://x/v1/fosil/quick');
    last().open();
    last().hear({ t: 'go', id: 'qabc' });
    expect(last().url).toBe('ws://x/v1/fosil/room/qabc');
    expect(t.page).toBe('hunt');
    const s = last();
    s.open();
    s.hear(view());
    expect(t.page).toBe('race');
    s.hear({ t: 'at', r: 0, s: 40, x: 0, e: false });
    t.race!.report({ s: 25, x: 1, e: false });
    expect(s.said.at(-1)).toEqual({ t: 'at', r: 0, s: 25, x: 1, e: false });
    const end = view({ phase: 'over', race: { round: 0, seed: 9, score: [25, 40], done: [true, true], wins: [0, 1], last: { score: [25, 40], winner: 1 }, winner: 1, left: null } });
    s.hear(end);
    s.hear(end);
    expect(log).toEqual(['round 0 9', 'foe 40', 'foe 40', 'scored 25-40', 'over 1 null'].filter((l, i, a) => l !== 'foe 40' || a.indexOf(l) === i));
    // a rematch in the same room
    t.race!.rematch();
    expect(s.said.at(-1)).toEqual({ t: 'again' });
    s.hear(view({ race: { round: 0, seed: 10, score: [0, 0], done: [false, false], wins: [0, 0], last: null, winner: -1, left: null } }));
    expect(log.at(-1)).toBe('round 0 10');
  });

  it('says again what was lost with the line', () => {
    const t = make();
    t.go('code');
    for (const c of 'ABCDE') t.type(c);
    t.type('<');
    t.type('0');
    for (const c of 'EF') t.type(c);
    expect(last().url).toBe('ws://x/v1/fosil/room/ABCDEF');
    const s = last();
    s.open();
    s.hear(view());
    s.readyState = 3;
    s.onclose!();
    t.race!.report({ s: 300, x: 0, e: true });
    vi.advanceTimersByTime(400);
    const s2 = last();
    expect(s2).not.toBe(s);
    s2.open();
    s2.hear(view({ start: -5000 }));
    expect(s2.said.at(-1)).toEqual({ t: 'at', r: 0, s: 300, x: 0, e: true });
    expect(log).toEqual(['round 0 9']);
  });

  it('a wrong code comes back to the pad with a word', () => {
    const t = make();
    t.go('code');
    for (const c of 'ABCDEF') t.type(c);
    last().open();
    last().hear({ t: 'err', code: 'none' });
    expect([t.page, t.typed, t.note, t.race]).toEqual(['code', '', 'versus.err.none', null]);
  });

  it('a line lost for good breaks a running race off, and nothing old is heard', () => {
    const t = make();
    t.hunt();
    last().open();
    last().hear({ t: 'go', id: 'q1' });
    last().open();
    last().hear(view());
    for (let i = 0; i < 14; i++) {
      last().readyState = 3;
      last().onclose?.();
      vi.advanceTimersByTime(4100);
    }
    expect(log.at(-1)).toBe('broken versus.err.line');
    t.hunt();
    const s = last();
    t.go('home');
    s.onmessage?.({ data: JSON.stringify({ t: 'go', id: 'q2' }) });
    expect([t.page, t.race]).toEqual(['home', null]);
  });

  it('without a server there is the computer', async () => {
    const t = make('');
    expect(t.online).toBe(false);
    t.cpu(1);
    await Promise.resolve();
    expect(log[0]).toMatch(/^round 0/);
    expect(Sock.all).toHaveLength(0);
  });

  it('has every word in both languages', () => {
    expect(Object.keys(VERSUS_STRINGS.tr).sort()).toEqual(Object.keys(VERSUS_STRINGS.en).sort());
    for (let i = 0; i < NET.emotes; i++) expect(VERSUS_STRINGS.en).toHaveProperty([`versus.word.${i}`]);
  });
});
