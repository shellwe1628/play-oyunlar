/**
 * What the player races inside the shaft: their own ghost, the string of flags at their best
 * height, and a friend's. The scene tells this object when a track is loaded, a run starts, ticks,
 * dies or finishes; it records the run, keeps the better ghost (src/ghosts.ts), flies the ghost,
 * and says once when one of the three has been passed.
 *
 *   level     the ghost of the level's best attempt (betterGhost: furthest, then the best finish)
 *   daily     the ghost of today's best, and its flags
 *   endless   the flags at the record. A retry flies the same shaft, so the best attempt in this
 *   dive      shaft is the ghost there; the record run itself is kept with its seed ("Race my
 *             best" loads it)
 *
 * Nothing here is told to the sim or the save's records.
 */
import type { OyunScene } from '@oyun/core';
import type { SaveStore } from '@oyun/core/pure';
import type Phaser from 'phaser';
import { gameGhosts } from '../ghosts';
import { Bunting } from '../render/Bunting';
import { GhostView, type GhostFrame } from '../render/GhostView';
import { lineOver, PX_PER_M, type Dare } from '../sim/dare';
import { betterGhost, decodeGhost, encodeGhost, GHOST_CHARS, GhostRecorder, replayGhost, trackPrint, type Ghost, type GhostPath, type GhostSave, type RunGhost } from '../sim/ghost';
import type { PowerLevels } from '../sim/powers';
import type { RunSim } from '../sim/run';
import type { Track } from '../sim/track';

export type RaceMode = 'level' | 'endless' | 'daily' | 'dive';

export interface RaceShaft {
  mode: RaceMode;
  /** 1-based. */
  level: number;
  /** Day of the daily shaft. */
  date: string;
  seed: number;
  /** The shaft as first built, and its n-th longer build (Endless grows ahead of the spark). */
  track: Track;
  longer: (n: number) => Track;
  dare: Dare | null;
}

/** What was just passed: a friend's height, the player's own record, or only the ghost. */
export type Passed = 'friend' | 'record' | 'ghost';

/** Own flags this close to the friend's (m) would only be in the way of them. */
const TOO_CLOSE_M = 40;

export class Rivals {
  private readonly store: SaveStore<GhostSave>;
  private readonly rec = new GhostRecorder();
  private readonly view: GhostView;
  private readonly own: Bunting;
  private readonly friend: Bunting;
  private shaft!: RaceShaft;
  private print = 0;
  private best: Ghost | null = null;
  private path: GhostPath | null = null;
  private ghostGone = false;
  private friendGone = false;
  private ownGone = false;
  private power: PowerLevels | undefined;
  /** Ghost race switched on. The runs are recorded either way. */
  on = true;

  constructor(
    private readonly scene: OyunScene,
    under: Phaser.GameObjects.Container,
  ) {
    this.store = gameGhosts(scene.oyun);
    this.own = new Bunting(scene, under, 'own');
    this.friend = new Bunting(scene, under, 'friend');
    this.view = new GhostView(scene, under);
  }

  /** The record run of Endless or Dive, when it was kept. */
  record(mode: RaceMode): RunGhost | null {
    return mode === 'endless' || mode === 'dive' ? this.store.data[mode] : null;
  }

  // ───────────────────────────────────────────────────────────── the shaft

  load(s: RaceShaft): void {
    this.shaft = s;
    this.print = trackPrint(s.track);
    this.best = null;
    this.path = null;
    const d = this.store.data;
    if (s.mode === 'level') this.take(decodeGhost(d.levels[s.level - 1], GHOST_CHARS.level));
    else if (s.mode === 'daily') this.take(d.daily.date === s.date ? decodeGhost(d.daily.code) : null);
    else {
      const run = d[s.mode];
      if (run?.seed === s.seed) this.take(decodeGhost(run.code), run.power);
    }
  }

  /** Make g the ghost of this shaft, if it really flies here as it did. */
  private take(g: Ghost | null, power?: PowerLevels): void {
    if (!g) return;
    let n = 0;
    const path = replayGhost(this.shaft.track, this.print, g, { ...(power ? { power } : {}), ...(this.shaft.mode === 'level' ? {} : { grow: () => this.shaft.longer(++n) }) });
    if (!path) return;
    this.best = g;
    this.path = path;
  }

  /** A new run waits at the start. `record`: the player's best height in this mode (m). */
  arm(record: number, power?: PowerLevels): void {
    this.power = power;
    this.rec.reset();
    this.view.reset();
    this.ghostGone = this.friendGone = this.ownGone = false;
    const { mode, dare } = this.shaft;
    const m = (n: number): string => this.scene.t('hud.height', { n });
    this.friend.hang(dare ? lineOver(dare.height) : null, this.scene.t('mark.friend'), dare ? m(dare.height) : '');
    const own = mode !== 'level' && record > 0 && !(dare && Math.abs(dare.height - record) < TOO_CLOSE_M);
    this.own.hang(own ? lineOver(record) : null, this.scene.t('mark.own'), m(record));
  }

  /** The run goes on after a continue: it can no longer be flown again from its input. */
  spoil(): void {
    this.rec.spoil();
  }

  // ───────────────────────────────────────────────────────────── the run

  tick(held: boolean): void {
    this.rec.push(held);
  }

  /** After a tick the spark survived: what it has just flown past, if anything. */
  passed(sim: RunSim, toScreen: (x: number, y: number) => { x: number; y: number }): Passed | null {
    const now = performance.now();
    let out: Passed | null = null;
    const p = this.path;
    if (this.on && p && !this.ghostGone && !p.ghost.finished && sim.y > p.endY) {
      this.ghostGone = true;
      const at = toScreen(p.endX, p.endY);
      this.view.burst(now, at.x, at.y);
      out = 'ghost';
    }
    if (this.own.y >= 0 && !this.ownGone) {
      // The ghost of the record run dies within a metre below the line: one moment, not two.
      if (sim.y >= this.own.y || (out === 'ghost' && p!.endY > this.own.y - 2 * PX_PER_M)) {
        this.ownGone = true;
        this.own.pass(now);
        out = 'record';
      }
    }
    if (this.friend.y >= 0 && !this.friendGone && sim.y >= this.friend.y) {
      this.friendGone = true;
      this.friend.pass(now);
      out = 'friend';
    }
    return out;
  }

  /**
   * The run ended (death or finish line). `record`: it is the player's best in this mode. True when
   * a finished run beat the ghost of an earlier finish (the only way to beat one that made it).
   */
  ended(sim: RunSim, record: boolean): boolean {
    const g = this.rec.take(sim, this.print);
    const { mode, level, date, seed } = this.shaft;
    const code = g ? encodeGhost(g) : '';
    const fits = g !== null && code.length <= (mode === 'level' ? GHOST_CHARS.level : GHOST_CHARS.run);
    if (record && (mode === 'endless' || mode === 'dive')) {
      // The record run that could not be kept leaves none: an older one is not the record any more.
      const power = this.power ?? { shield: 0, magnet: 0, slow: 0 };
      this.store.update((d) => void (d[mode] = fits ? { seed, power: { ...power }, code } : null));
    }
    if (!fits || !betterGhost(g, this.best)) return false;
    const before = this.best;
    this.take(g, this.power);
    if (this.best !== g) return false;
    if (mode === 'level') this.store.update((d) => void (d.levels[level - 1] = code));
    else if (mode === 'daily') this.store.update((d) => void (d.daily = { date, code }));
    return before?.finished === true;
  }

  /** The ghost's last height (px): where it is passed. -1 with no ghost, or one that finished. */
  get ghostEnd(): number {
    return this.on && this.path && !this.path.ghost.finished ? this.path.endY : -1;
  }

  /** The ghost can be seen now (for the one-time explanation). */
  get inView(): boolean {
    return this.view.alpha > 0.5;
  }

  update(f: GhostFrame, below: number, above: number): void {
    this.view.update(this.on ? this.path : null, f);
    this.own.update(f.track, f.y - below, f.y + above, f.now, f.upright);
    this.friend.update(f.track, f.y - below, f.y + above, f.now, f.upright);
  }

  /** Plain numbers for the tests. */
  state(): Record<string, number | boolean> {
    const p = this.path;
    return {
      on: this.on,
      has: p !== null,
      endY: p ? Math.round(p.endY) : -1,
      finished: p?.ghost.finished ?? false,
      seen: Math.round(this.view.alpha * 100) / 100,
      gap: Math.round(this.view.gap),
      passed: this.ghostGone,
      own: this.own.y,
      ownPassed: this.ownGone,
      friend: this.friend.y,
      friendPassed: this.friendGone,
    };
  }
}
