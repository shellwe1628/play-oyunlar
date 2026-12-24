#!/usr/bin/env node
/* global WebSocket, fetch */
/**
 * Plays against a running server over real sockets: node tests/live.mjs [ws://127.0.0.1:8787] [pairs]
 * A quick match per pair to the end, then a private room with a lost line, a rematch and a goodbye.
 * Works on the live server too (it plays only against itself: two connections started together may meet
 * a real player who happens to be waiting; run it with 1 pair there).
 */
import { randomBytes } from 'node:crypto';
import { build } from 'vite';

const base = (process.argv[2] ?? 'ws://127.0.0.1:8787').replace(/\/$/, '');
const pairs = Number(process.argv[3] ?? 4);
const out = await build({ configFile: false, logLevel: 'error', build: { write: false, lib: { entry: new URL('../../../games/okcu/src/sim/arena.ts', import.meta.url).pathname, formats: ['es'] } } });
const code = (Array.isArray(out) ? out[0] : out).output[0].code;
const A = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const ok = (v, what) => {
  if (!v) throw new Error(`failed: ${what}`);
};
const card = { name: [1, 2], look: 3 };
class Phone {
  constructor(path, key = randomBytes(16).toString('hex')) {
    this.key = key;
    this.log = [];
    this.waits = [];
    this.ws = new WebSocket(`${base}/v1/okcu/${path}`);
    this.ws.onmessage = (e) => {
      if (e.data === 'pong') this.pong = true;
      else this.log.push(JSON.parse(e.data));
      this.waits.splice(0).forEach((f) => f());
    };
    this.ws.onclose = () => {
      this.over = true;
      this.waits.splice(0).forEach((f) => f());
    };
    this.ready = new Promise((res, rej) => {
      this.ws.onopen = () => {
        this.say({ t: 'hello', v: A.ARENA.version, key, card });
        res();
      };
      this.ws.onerror = () => rej(new Error(`no connection: ${path}`));
    });
  }
  say(m) {
    this.ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  }
  async next(t, ms = 12000) {
    const end = Date.now() + ms;
    for (;;) {
      const i = this.log.findIndex((m) => m.t === t);
      if (i >= 0) return this.log.splice(0, i + 1).at(-1);
      if (Date.now() > end || (this.over && this.log.every((m) => m.t !== t))) throw new Error(`no '${t}', got ${JSON.stringify(this.log).slice(0, 300)}`);
      await new Promise((r) => {
        this.waits.push(r);
        setTimeout(r, 500);
      });
    }
  }
}
const rng = (() => {
  let s = 5;
  const next = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  return { next, chance: (p) => next() < p, int: (a, b) => a + Math.floor(next() * (b - a + 1)) };
})();

async function playOut(ph) {
  const views = await Promise.all(ph.map((p) => p.next('room')));
  ok(views.every((v) => v.phase === 'play' && v.seed === views[0].seed) && views[0].seat !== views[1].seat, 'both are in the same match');
  const s = A.newArena(views[0].seed);
  const at = [views.findIndex((v) => v.seat === 0), views.findIndex((v) => v.seat === 1)];
  let n = 0;
  while (s.winner < 0) {
    ph[at[s.side]].say({ t: 'act', n, a: A.botAction(s, A.BOTS[3], rng) });
    const heard = await Promise.all(ph.map((p) => p.next('act')));
    const a = A.readAction(s, heard[0].a);
    A.play(s, a);
    ok(heard.every((h) => h.n === n && h.d === A.digest(s)), `turn ${n} is the same everywhere`);
    n++;
    await new Promise((r) => setTimeout(r, 180)); // (the server allows four messages a second)
  }
  return n;
}

const health = await (await fetch(`${base.replace(/^ws/, 'http')}/v1/okcu/ok`)).json();
ok(health.ok && health.v === A.ARENA.version, 'the server plays the same rules');

const turns = await Promise.all(
  Array.from({ length: pairs }, async () => {
    // wait in line one after the other, then join the room
    const q = [new Phone('quick'), new Phone('quick')];
    await Promise.all(q.map((p) => p.ready));
    const ids = await Promise.all(q.map((p) => p.next('go')));
    const ph = q.map((p, i) => new Phone(`room/${ids[i].id}`, p.key));
    await Promise.all(ph.map((p) => p.ready));
    return ph;
  }),
).then(async (all) => {
  // (pairs that started together may have crossed: whoever has the same room plays together)
  const flat = await Promise.all(all.flat().map(async (p) => {
    const until = Date.now() + 12000;
    while (!p.log.some((m) => m.t === 'room' && m.phase === 'play')) {
      ok(Date.now() < until, 'the matched pair starts');
      await new Promise((r) => setTimeout(r, 50));
    }
    p.log = p.log.filter((m) => m.t === 'room' && m.phase === 'play');
    return p;
  }));
  const bySeed = Map.groupBy(flat, (p) => p.log[0].seed);
  ok([...bySeed.values()].every((v) => v.length === 2), 'two in every room');
  return Promise.all([...bySeed.values()].map(playOut));
});

const http = base.replace(/^ws/, 'http');
const { id } = await (await fetch(`${http}/v1/okcu/room`, { method: 'POST' })).json();
ok(/^[A-Z2-9]{6}$/.test(id), 'a code');
const a = new Phone(`room/${id}`);
await a.ready;
ok((await a.next('room')).phase === 'wait', 'waits for the friend');
const b = new Phone(`room/${id.toLowerCase()}`);
await b.ready;
await b.next('room');
a.ws.close();
ok((await b.next('foe')).here === false, 'the line is lost');
const a2 = new Phone(`room/${id}`, a.key);
await a2.ready;
ok((await b.next('foe')).here === true, 'and back');
a2.say('ping');
await new Promise((r) => setTimeout(r, 400));
ok(a2.pong, 'ping is answered');
a2.say({ t: 'leave' });
ok((await b.next('left')).seat === 0, 'giving up ends it');
b.say({ t: 'leave' });
const c = new Phone(`room/${id}`);
await c.ready;
ok((await c.next('err')).code === 'none', 'the room is gone');
const bad = await fetch(`${http}/v1/okcu/room`, { method: 'POST', headers: { origin: 'https://example.com' } });
ok(bad.status === 403, 'other sites are refused');
console.log(`ok: ${turns.length} matches (${turns.join(', ')} turns), private room, lost line, giving up`);
process.exit(0);
