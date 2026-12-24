import type { OyunContext } from '@oyun/core';
import { STORE_BUILD } from '@oyun/core/pure';
import { cleanServer } from '@oyun/core/line';
import type { Seat } from '@oyun/core/net';
import type { Sample } from '@oyun/core/racer';
import { Table } from '@oyun/core/table';
import { session } from './session';
import { duelBot } from './sim/duelBot';

/** Another match server for development (?server=ws://host:port). Store builds never read the page address. */
const DEV_SERVER: string | null = STORE_BUILD ? null : new URLSearchParams(location.search).get('server');
/** Empty in a build without a match server: then only the computer is offered. */
const SERVER = cleanServer(DEV_SERVER ?? (import.meta.env.VITE_OYUN_ONLINE as string | undefined));

/**
 * The live race between the scenes: core's `Table` and what its race last said. Nothing is pushed
 * into a scene: the lobby and the race read this every frame, so nothing is lost while one scene
 * gives way to the other.
 */
export class Versus {
  readonly table: Table;
  /** a round waits for the race scene to open */
  pending = false;
  round = { seed: 0, start: 0 };
  foe: Sample = { s: 0, x: 0, e: false };
  /** the scores the race was decided on (none when somebody left) */
  last: [number, number] | null = null;
  over: { winner: Seat | 2; left: Seat | null } | null = null;
  /** emotes nobody has drawn yet */
  heard: number[] = [];
  /** why the race broke off (a text key) */
  broken = '';
  /** grows whenever the page has to be drawn again */
  changes = 0;
  /** the level last played against, for the next visit */
  level = 0;
  /** a race is under way and will be counted */
  private running = false;

  constructor(private readonly oyun: OyunContext) {
    this.table = new Table({
      game: 'fosil',
      server: SERVER,
      cardKey: `oyun:${oyun.info.id}:card`,
      bot: duelBot,
      race: {
        round: (r) => {
          this.round = { seed: r.seed, start: r.start };
          this.foe = { s: 0, x: 0, e: false };
          this.last = null;
          this.over = null;
          this.heard = [];
          this.broken = '';
          this.running = true;
          this.pending = true;
        },
        foe: (at) => {
          // (x -1: the state after a lost line, it knows the score only)
          this.foe = { s: Math.max(this.foe.s, at.s), x: at.x < 0 ? this.foe.x : at.x, e: at.e };
        },
        scored: (last) => {
          this.last = last.score;
        },
        over: (winner, left) => {
          this.over = { winner, left };
          this.count(winner === this.me);
        },
        emote: (seat, e) => {
          if (seat !== this.me) this.heard.push(e);
        },
      },
      change: () => {
        this.changes += 1;
      },
      broken: (text) => {
        this.broken = text;
        this.running = false;
      },
    });
  }

  get me(): Seat {
    return this.table.race?.me ?? 0;
  }

  /** The first page again; `note` says why. */
  home(note = ''): void {
    this.end();
    this.table.go(this.table.online ? 'home' : 'cpu');
    this.table.note = note;
  }

  /** Whatever is under way ends; a race that runs is given up. */
  end(): void {
    this.count(false);
    this.table.stop();
    this.pending = false;
    this.broken = '';
  }

  private count(won: boolean): void {
    if (!this.running) return;
    this.running = false;
    session(this.oyun).sim.noteRace(this.table.kind === 'cpu' ? 'cpu' : 'net', won);
    session(this.oyun).flush();
  }
}

const all = new WeakMap<OyunContext, Versus>();

export function versus(oyun: OyunContext): Versus {
  let v = all.get(oyun);
  if (!v) {
    v = new Versus(oyun);
    all.set(oyun, v);
  }
  return v;
}

/** The menu opens: no race goes on behind it. */
export const closeVersus = (oyun: OyunContext): void => all.get(oyun)?.end();
