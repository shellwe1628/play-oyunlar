/**
 * The match server on Cloudflare (free plan): one Lobby object per game for the quick match and one Room
 * object per match. <game>: okcu (turns, room.ts), fosil and kivilcim (races, race.ts). Both sleep between messages (WebSocket hibernation), so a match costs next to nothing.
 *
 *   GET  /v1/<game>/quick      WebSocket: wait for an opponent, then `go` with a room id
 *   POST /v1/<game>/room       a private room: { id } is the code to give to a friend
 *   GET  /v1/<game>/room/<id>  WebSocket: the match
 *   GET  /v1/<game>/ok         { ok, v }: is the server there, and which rules it plays
 *
 * It keeps a room's moves while the match lasts and deletes them after it. Addresses are used by the
 * rate limiter and stored nowhere; nothing is logged.
 */
import { NET, readCode, type NetGame, type Seat, type ToPhone } from '@oyun/core/net';
import { RACES } from '@oyun/core/race';
import { ARENA } from '../../../games/okcu/src/sim/arena';
import { Lobby } from './lobby';
import { newRaceRoom, RaceRoom, type RaceRoomSave } from './race';
import { newRoom, Room, type RoomSave } from './room';
import type { Host, SeatsSave } from './seats';

interface Env {
  ROOMS: CfNamespace;
  LOBBY: CfNamespace;
  LIMIT?: CfLimiter;
  /** comma-separated origins allowed besides the apps and the site (development) */
  ORIGINS?: string;
}

const APPS = ['capacitor://localhost', 'ionic://localhost', 'https://localhost', 'http://localhost', 'https://oyunlar.carsihani.me'];
const versionOf = (g: NetGame): number => (g === 'okcu' ? ARENA.version : RACES[g].version);
const MATCHED = /^q[0-9a-f]{32}$/;

const hex = (n: number): string => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
function newCode(): string {
  // (31 letters: bytes of 248 and up would favour the first ones)
  let c = '';
  while (c.length < NET.codeLength) for (const b of crypto.getRandomValues(new Uint8Array(12))) if (b < 248 && c.length < NET.codeLength) c += NET.alphabet[b % 31];
  return c;
}
const json = (v: unknown, status = 200, origin: string | null = null): Response =>
  new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(origin ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}) } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get('origin');
    const known = origin === null || APPS.includes(origin) || (env.ORIGINS ?? '').split(',').includes(origin);
    if (!known) return json({ error: 'origin' }, 403);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': origin ?? '*', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400' } });
    const path = /^\/v1\/(okcu|fosil|kivilcim)\/(ok|quick|room)(?:\/([A-Za-z0-9]{1,40}))?$/.exec(url.pathname);
    if (!path) return json({ error: 'path' }, 404, origin);
    const [, game, what, id] = path as unknown as [string, NetGame, string, string | undefined];
    if (what === 'ok') return json({ ok: true, v: versionOf(game) }, 200, origin);
    if (env.LIMIT && !(await env.LIMIT.limit({ key: req.headers.get('cf-connecting-ip') ?? 'none' })).success) return json({ error: 'slow' }, 429, origin);
    const socket = req.headers.get('upgrade')?.toLowerCase() === 'websocket';
    if (what === 'quick') return socket ? env.LOBBY.get(env.LOBBY.idFromName(game)).fetch(req) : json({ error: 'socket' }, 426, origin);
    if (!id) {
      if (req.method !== 'POST') return json({ error: 'method' }, 405, origin);
      for (let i = 0; i < 4; i++) {
        const code = newCode();
        if (await openRoom(env, game, code, false)) return json({ id: code }, 200, origin);
      }
      return json({ error: 'busy' }, 503, origin);
    }
    const room = MATCHED.test(id) ? id : readCode(id);
    if (!room) return json({ error: 'code' }, 404, origin);
    return socket ? env.ROOMS.get(env.ROOMS.idFromName(`${game}:${room}`)).fetch(req) : json({ error: 'socket' }, 426, origin);
  },
};

async function openRoom(env: Env, game: NetGame, id: string, matched: boolean): Promise<boolean> {
  const r = await env.ROOMS.get(env.ROOMS.idFromName(`${game}:${id}`)).fetch(`https://room/open?game=${game}&matched=${matched ? 1 : 0}`, { method: 'POST' });
  return r.ok;
}

const put = (ws: CfSocket, m: ToPhone): void => {
  try {
    ws.send(JSON.stringify(m));
  } catch {
    /* it is closing */
  }
};
const shut = (ws: CfSocket): void => {
  try {
    ws.close(1000);
  } catch {
    /* closed already */
  }
};

/** Sockets by a name of their own: the attachment survives a sleep. */
class Lines<T> {
  constructor(private readonly ctx: CfState) {
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  accept(info: T): Response {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ id: hex(8), info });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  id(ws: CfSocket): string {
    return (ws.deserializeAttachment() as { id: string }).id;
  }
  /** (a socket that is closing may still be listed) */
  all(): { ws: CfSocket; id: string; info: T }[] {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1).map((ws) => ({ ws, ...(ws.deserializeAttachment() as { id: string; info: T }) }));
  }
  find(id: string): CfSocket | undefined {
    return this.ctx.getWebSockets().find((ws) => this.id(ws) === id);
  }
  mark(id: string, info: T): void {
    this.find(id)?.serializeAttachment({ id, info });
  }
}

export class LobbyObject {
  private readonly lines: Lines<string | null>;
  private lobby: Lobby | null = null;

  constructor(private readonly ctx: CfState, private readonly env: Env) {
    this.lines = new Lines(ctx);
    // (which game this line is for is only known from the first call on)
    void ctx.blockConcurrencyWhile(async () => {
      const game = await ctx.storage.get<NetGame>('game');
      if (game) this.lobby = this.make(game);
    });
  }
  private make(game: NetGame): Lobby {
    const { lines, env } = this;
    return new Lobby(
      {
        send: (c, m) => {
          const ws = lines.find(c);
          if (ws) put(ws, m);
        },
        close: (c) => {
          const ws = lines.find(c);
          if (ws) shut(ws);
        },
        mark: (c, key) => lines.mark(c, key),
        open: async () => {
          const id = `q${hex(16)}`;
          return (await openRoom(env, game, id, true)) ? id : null;
        },
      },
      versionOf(game),
      lines.all().filter((l) => l.info !== null).map((l) => [l.id, l.info!]),
    );
  }
  async fetch(req: Request): Promise<Response> {
    if (!this.lobby) {
      const game = new URL(req.url).pathname.split('/')[2] as NetGame;
      await this.ctx.storage.put('game', game);
      this.lobby ??= this.make(game);
    }
    return this.lines.accept(null);
  }
  async webSocketMessage(ws: CfSocket, text: unknown): Promise<void> {
    await this.lobby?.message(this.lines.id(ws), text);
  }
  webSocketClose(ws: CfSocket): void {
    this.lobby?.closed(this.lines.id(ws));
    shut(ws);
  }
  webSocketError(ws: CfSocket): void {
    this.lobby?.closed(this.lines.id(ws));
  }
}

export class RoomObject {
  private readonly lines: Lines<Seat | null>;
  private room: Room | RaceRoom | null = null;
  private alarmAt = 0;

  constructor(private readonly ctx: CfState) {
    this.lines = new Lines(ctx);
    void ctx.blockConcurrencyWhile(async () => {
      const s = await ctx.storage.get<RoomSave | RaceRoomSave>('room');
      if (s) this.room = this.make(s);
    });
  }

  private make(s: RoomSave | RaceRoomSave): Room | RaceRoom {
    const { ctx, lines } = this;
    const conns = lines.all().flatMap((l): [string, Seat][] => (l.info === null ? [] : [[l.id, l.info]]));
    const host: Host<SeatsSave> = {
        now: () => Date.now(),
        seed: () => crypto.getRandomValues(new Uint32Array(1))[0]!,
        send: (c, m) => {
          const ws = lines.find(c);
          if (ws) put(ws, m);
        },
        close: (c) => {
          const ws = lines.find(c);
          if (ws) shut(ws);
        },
        save: (v) => void ctx.storage.put('room', v),
        wake: (at) => {
          // (setting an alarm counts as a row written, of which the free plan has a number a day)
          if (at === this.alarmAt) return;
          this.alarmAt = at;
          void ctx.storage.setAlarm(at);
        },
        drop: () => {
          this.room = null;
          void ctx.storage.deleteAlarm();
          void ctx.storage.deleteAll();
          // (whoever connected and never said who they are goes too)
          for (const l of lines.all()) if (l.info === null) {
            put(l.ws, { t: 'err', code: 'none' });
            shut(l.ws);
          }
        },
    };
    return s.game === 'okcu' ? new Room(host, s, conns) : new RaceRoom(host, s as RaceRoomSave, conns);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.hostname === 'room' && url.pathname === '/open') {
      if (this.room) return new Response(null, { status: 409 });
      const game = url.searchParams.get('game') as NetGame;
      const matched = url.searchParams.get('matched') === '1';
      const s = game === 'okcu' ? newRoom(matched, Date.now()) : newRaceRoom(game, matched, Date.now());
      this.room = this.make(s);
      await this.ctx.storage.put('room', s);
      await this.ctx.storage.setAlarm(s.due);
      return new Response(null, { status: 204 });
    }
    if (this.lines.all().length >= 6) return new Response(null, { status: 429 });
    const r = this.lines.accept(null);
    return r;
  }
  webSocketMessage(ws: CfSocket, text: unknown): void {
    if (!this.room) {
      put(ws, { t: 'err', code: 'none' });
      shut(ws);
      return;
    }
    const id = this.lines.id(ws);
    const was = this.room.seatOf(id);
    this.room.message(id, text);
    // (the seat rides on the socket through a sleep)
    const seat = this.room?.seatOf(id);
    if (seat !== was) this.lines.mark(id, seat ?? null);
  }
  webSocketClose(ws: CfSocket): void {
    this.room?.closed(this.lines.id(ws));
    shut(ws);
  }
  webSocketError(ws: CfSocket): void {
    this.room?.closed(this.lines.id(ws));
  }
  alarm(): void {
    this.alarmAt = 0;
    this.room?.alarm();
  }
}
