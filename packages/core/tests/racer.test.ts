import { describe, expect, it } from 'vitest';
import { RACES } from '../src/net/race';
import { cpuRace, type RaceBot, type RaceHooks } from '../src/net/racer';

const foe = { name: [1, 2] as [number, number], look: 1 };
/** a rival that climbs `v` a second and falls after `end` s */
const bot = (v: number, end: number): RaceBot => () => (t) => ({ s: Math.floor(Math.min(t, end) * v), x: 0, e: t >= end });
const play = async (rival: RaceBot, mine: (t: number) => { s: number; e: boolean }): Promise<{ log: string[]; r: ReturnType<typeof cpuRace> }> => {
  const log: string[] = [];
  let start = Infinity;
  const hooks: RaceHooks = {
    round: (r) => {
      start = r.start;
      log.push(`round ${r.n}`);
    },
    foe: () => undefined,
    scored: (l, w) => log.push(`scored ${l.score.join('-')} ${l.winner} ${w.join('-')}`),
    over: (w) => log.push(`over ${w}`),
    change: () => undefined,
    emote: () => undefined,
    failed: () => log.push('failed'),
  };
  let seed = 1;
  const r = cpuRace(RACES.kivilcim, foe, rival, hooks, () => seed++);
  await Promise.resolve();
  for (let i = 0; i < 60 * 120 && !log.at(-1)!.startsWith('over'); i++) {
    r.tick(1 / 60);
    const t = r.now() - start;
    if (t >= 0) r.report({ ...mine(t), x: 0 });
  }
  return { log, r };
};

describe('a race against the computer', () => {
  it('is won by outlasting it, round by round', async () => {
    const { log } = await play(bot(50, 4), (t) => ({ s: Math.floor(t * 50), e: false }));
    expect(log.map((l) => l.replace(/20\d-200/, 'mine-200'))).toEqual(['round 0', 'scored mine-200 0 1-0', 'round 1', 'scored mine-200 0 2-0', 'over 0']);
  });
  it('is lost by falling first', async () => {
    const { log, r } = await play(bot(50, 9), (t) => ({ s: Math.floor(Math.min(t, 3) * 50), e: t >= 3 }));
    expect(log.at(-1)).toBe('over 1');
    expect(r.wins).toEqual([0, 2]);
    r.rematch();
    expect(log.at(-1)).toBe('round 0');
    expect(r.wins).toEqual([0, 0]);
  });
  it('stands still while the game does', async () => {
    const { r } = await play(bot(50, 1), () => ({ s: 0, e: true }));
    const t = r.now();
    expect(r.now()).toBe(t);
  });
});
