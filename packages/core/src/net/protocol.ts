/**
 * What the phones and the match server (apps/online) say to each other: JSON text over a WebSocket.
 * A player is a random key made for the match and a name picked from a list by two numbers. There is
 * no account and no free text, so nothing personal can be sent.
 *
 *   phone → server   hello, act, at, emote, again, leave (and the bare text "ping", answered by "pong")
 *   server → phone   queue, go, room, act, race, at, foe, left, emote, again, bye, err
 *
 * A match of turns (okcu) speaks with `room` and `act`; a race on one seed (fosil, kivilcim: race.ts)
 * with `race` and `at`.
 */
import type { RaceState } from './race';

/** The games with rooms on the server. */
export const NET_GAMES = ['okcu', 'fosil', 'kivilcim'] as const;
export type NetGame = (typeof NET_GAMES)[number];

export type Seat = 0 | 1;

/** A player as the other phone sees them: two words of the name lists, and a costume. */
export interface Card {
  name: [number, number];
  look: number;
}

export type ToServer =
  | { t: 'hello'; v: number; key: string; card: Card }
  /** turn `n` of the match (0 = the first) */
  | { t: 'act'; n: number; a: unknown }
  /** a race: my score `s` in round `r`, where I am (`x`, only for show), and whether my round is over */
  | { t: 'at'; r: number; s: number; x: number; e: boolean }
  | { t: 'emote'; e: number }
  | { t: 'again' }
  | { t: 'leave' };

export type RoomPhase = 'wait' | 'play' | 'over';
export type ErrCode = 'old' | 'full' | 'none' | 'moved' | 'nobody' | 'busy' | 'bad';

/** The whole match as it stands: sent on joining, on coming back and whenever a phone is out of step. */
export interface RoomView {
  t: 'room';
  seat: Seat;
  phase: RoomPhase;
  seed: number;
  /** every turn so far */
  log: unknown[];
  /** a seat that gave up */
  left: Seat | null;
  /** ms until the server passes the turn */
  ms: number;
  foe: (Card & { here: boolean }) | null;
  again: [boolean, boolean];
}

/** The whole race as it stands: on joining, on coming back and whenever a round starts or ends. */
export interface RaceView {
  t: 'race';
  seat: Seat;
  phase: RoomPhase;
  /** null while the room waits for the other player */
  race: RaceState | null;
  /** ms until the round starts (below 0: it runs) and until it is stopped */
  start: number;
  stop: number;
  foe: (Card & { here: boolean }) | null;
  again: [boolean, boolean];
}

export type ToPhone =
  | { t: 'queue'; n: number }
  /** a match was found: join this room */
  | { t: 'go'; id: string }
  | RoomView
  | RaceView
  /** the other player of a race: score, place, round over */
  | { t: 'at'; r: number; s: number; x: number; e: boolean }
  /** turn `n` was played; `d` is the state's fingerprint after it */
  | { t: 'act'; n: number; a: unknown; d: string; ms: number }
  /** the other phone lost its line (or is back); it has `ms` to return */
  | { t: 'foe'; here: boolean; ms: number }
  /** the match ended without a turn: this seat gave up or stayed away */
  | { t: 'left'; seat: Seat }
  | { t: 'emote'; seat: Seat; e: number }
  | { t: 'again'; seat: Seat }
  /** the other player went home after the match */
  | { t: 'bye' }
  | { t: 'err'; code: ErrCode };

export const NET = {
  /** a message from a phone is never longer, bytes */
  maxBytes: 600,
  /** codes of private rooms: no letters or digits that look alike */
  alphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  codeLength: 6,
  emotes: 6,
  names: [24, 24],
  looks: 7,
} as const;

/** What a person typed (or a link carries) → a room code, or null. */
export function readCode(text: string): string | null {
  const c = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === NET.codeLength && [...c].every((ch) => NET.alphabet.includes(ch)) ? c : null;
}

const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < max;

export function readCard(v: unknown): Card | null {
  if (typeof v !== 'object' || v === null) return null;
  const { name, look } = v as Record<string, unknown>;
  if (!Array.isArray(name) || name.length !== 2 || !whole(name[0], NET.names[0]) || !whole(name[1], NET.names[1]) || !whole(look, NET.looks)) return null;
  return { name: [name[0], name[1]], look };
}

/** A message from a phone, checked field by field; null for anything else. */
export function readToServer(text: unknown): ToServer | null {
  if (typeof text !== 'string' || text.length > NET.maxBytes) return null;
  let o: Record<string, unknown>;
  try {
    const v = JSON.parse(text) as unknown;
    if (typeof v !== 'object' || v === null) return null;
    o = v as Record<string, unknown>;
  } catch {
    return null;
  }
  switch (o.t) {
    case 'hello': {
      const card = readCard(o.card);
      return card && Number.isInteger(o.v) && typeof o.key === 'string' && /^[0-9a-f]{32}$/.test(o.key) ? { t: 'hello', v: o.v as number, key: o.key, card } : null;
    }
    case 'act':
      return whole(o.n, 1000) ? { t: 'act', n: o.n, a: o.a } : null;
    case 'at':
      return whole(o.r, 100) && whole(o.s, 0x100000) && whole(o.x, 10_000) && typeof o.e === 'boolean' ? { t: 'at', r: o.r, s: o.s, x: o.x, e: o.e } : null;
    case 'emote':
      return whole(o.e, NET.emotes) ? { t: 'emote', e: o.e } : null;
    case 'again':
    case 'leave':
      return { t: o.t };
    default:
      return null;
  }
}
