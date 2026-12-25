/**
 * The live race of this app: one table (@oyun/core/table) that outlives the scenes. The lobby draws
 * its pages, the game scene flies its rounds; what the race says while neither is looking (a burning
 * sheet between two scenes, the app in the background) waits in `news` until the game scene asks.
 */
import { STORE_BUILD, type OyunContext } from '@oyun/core';
import { cleanServer } from '@oyun/core/line';
import type { Sample } from '@oyun/core/racer';
import type { Card, Seat } from '@oyun/core/net';
import { Table } from '@oyun/core/table';
import { gameSave } from './save';
import { climbBot } from './sim/bot';
import { LiveFoe } from './sim/foe';
import { versusTrack } from './sim/versus';

/** Web builds: `?server=ws://…` races over another match server. A store build knows only its own. */
const DEV_SERVER = STORE_BUILD ? null : new URLSearchParams(location.search).get('server');

export type Side = 'me' | 'foe';
export type News =
  | { k: 'round'; n: number; seed: number; start: number; foe: LiveFoe }
  | { k: 'scored'; score: [number, number]; winner: Side | null; wins: [number, number] }
  | { k: 'over'; winner: Side | null; left: Side | null }
  | { k: 'emote'; side: Side; e: number }
  | { k: 'broken' };

export class Versus {
  readonly table: Table;
  /** Oldest first. */
  readonly news: News[] = [];
  /** The rival stays known after they have gone (the result still names them). */
  foeCard: Card | null = null;
  /** Something on the lobby's page changed. */
  changed: () => void = () => undefined;
  private foe: LiveFoe | null = null;
  private clock = 0;

  constructor(private readonly ctx: OyunContext) {
    this.table = new Table({
      game: 'kivilcim',
      server: cleanServer(DEV_SERVER ?? (import.meta.env.VITE_OYUN_ONLINE as string | undefined)),
      cardKey: 'oyun:kivilcim:card',
      bot: climbBot,
      race: {
        round: (r) => {
          const net = this.table.kind !== 'cpu';
          this.foeCard = this.table.race?.foe ?? this.foeCard;
          this.foe = new LiveFoe(versusTrack(r.seed).track, r.start, net ? 0.28 : 0.14, net ? 0.1 : 0);
          this.news.push({ k: 'round', ...r, foe: this.foe });
        },
        foe: (at: Sample) => this.foe?.add(at, this.table.race?.now() ?? 0),
        scored: (last, wins) => this.news.push({ k: 'scored', score: this.mine(last.score), winner: last.winner === -1 ? null : this.side(last.winner), wins: this.mine(wins) }),
        over: (winner, left) => {
          const won = winner !== 2 && this.side(winner) === 'me';
          this.count(won);
          this.news.push({ k: 'over', winner: winner === 2 ? null : this.side(winner), left: left === null ? null : this.side(left) });
        },
        emote: (seat, e) => this.news.push({ k: 'emote', side: this.side(seat), e }),
      },
      change: () => {
        this.foeCard = this.table.race?.foe ?? this.foeCard;
        this.changed();
      },
      broken: () => this.news.push({ k: 'broken' }),
    });
  }

  /** The race of this moment runs over the line: it waits for nobody. */
  get net(): boolean {
    return this.table.kind !== 'cpu';
  }

  /** The race clock (s). It stands still with a computer race that is paused. */
  now(): number {
    this.clock = this.table.race?.now() ?? this.clock;
    return this.clock;
  }

  /** Walks out of whatever is on: a race that is still running over the line is lost with it. */
  leave(running: boolean): void {
    if (running && this.net) this.count(false);
    const { note } = this.table;
    this.table.go(this.table.online && this.net ? 'home' : 'cpu');
    this.table.note = note;
    this.news.length = 0;
    this.foe = null;
  }

  private count(won: boolean): void {
    gameSave(this.ctx).update((d) => {
      d.versus.played += 1;
      if (won) d.versus.won += 1;
    });
  }

  private side(seat: Seat): Side {
    return seat === (this.table.race?.me ?? 0) ? 'me' : 'foe';
  }

  /** Two numbers by seat as mine and theirs. */
  private mine(v: readonly [number, number]): [number, number] {
    return this.side(0) === 'me' ? [v[0], v[1]] : [v[1], v[0]];
  }
}

let one: Versus | null = null;
export const versus = (ctx: OyunContext): Versus => (one ??= new Versus(ctx));

/** The game was left with a race still on (the pause menu's way out of a computer race): it ends there. */
export function abandonVersus(): void {
  if (one?.table.race) one.leave(false);
}
