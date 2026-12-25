/**
 * The Ranks tab of the main menu (shell.ts makes it on the tab's first visit). Three pages under
 * one switch:
 *
 * - Ladder:       the way to the next rank as a target: ten arrows, one for every tenth of it,
 *                 the last one flying in as the page opens; where the points come from; all ranks.
 * - Records:      a row a chapter (furthest stage, fastest boss, the day) and the best runs.
 * - Achievements: every one of them, in a list that scrolls.
 *
 * The rules are the game's (progressScore, RANKS, FEATS …); this file only shows them.
 */
import { drawBadge } from '@okcu/scenes/gear';
import { CHAPTERS } from '@sim/chapters';
import { FEATS, progressScore, RANKS, rankOf, SCORE, toNextRank } from '@sim/progress';
import { calmMotion, EASE, el, fitText, iconCanvas, pressable, TAB_BAR_H, textWidth } from './dom';
import { dayShort, num, upTo } from './fmt';
import { svgIcon } from './icons';
import { countTo, growBar, hang, hangAll, unfurl } from './juice';
import { arrowSvg, heading, injectKit, scroller, segments, targetSvg } from './kit';
import { openOnline } from './online';
import type { Ui } from './screens';
import { boardShadow, CARVED, CLOTH_BG, CLOTH_SHADOW, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, HEM, OAK_BG, SLOT_BG, SLOT_SHADOW, WALNUT_BG } from './theme';

export interface RanksPane {
  destroy(): void;
}

type Page = 'ladder' | 'records' | 'feats';
/** the page left open last time */
let page: Page = 'ladder';

const STYLE = `
.ok-r-world{position:absolute;display:flex;align-items:center;justify-content:center;border-radius:16px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-r-top{position:absolute;border-radius:18px}
.ok-r-face{position:absolute}
.ok-r-arrow{position:absolute;left:0;top:0;width:0;height:0}
.ok-r-arrow>svg{position:absolute;left:0;top:-13px}
.ok-r-name{font-size:48px;line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-r-pts{font-size:30px;line-height:1;color:${GOLD_TEXT};white-space:nowrap;margin-top:8px;${CARVED}}
.ok-r-need{font-size:25px;line-height:1.15;color:${CREAM};margin-top:12px;${CARVED}}
.ok-r-src{position:absolute;display:grid;grid-template-columns:1fr auto;align-items:center;padding:0 20px;border-radius:12px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};font-size:26px;line-height:1}
.ok-r-src>b{font-weight:inherit;color:${GOLD_TEXT};font-size:28px}
.ok-r-rung{position:absolute;display:flex;align-items:center;gap:10px;padding:0 14px 0 8px;border-radius:12px;background:${OAK_BG};box-shadow:${boardShadow(5)}}
.ok-r-rung .n{font-size:27px;line-height:1.05;white-space:nowrap;${CARVED}}
.ok-r-rung .p{margin-left:auto;font-size:25px;line-height:1;color:${GOLD_TEXT};${CARVED}}
.ok-r-rung.far{background:${WALNUT_BG};color:${CREAM_DIM}}
.ok-r-rung.far .p{color:${CREAM_DIM}}
.ok-r-rung.here{background:${CLOTH_BG};box-shadow:${CLOTH_SHADOW};${HEM};outline-offset:-6px}
.ok-r-row{position:absolute;display:grid;align-items:center;padding:0 18px;border-radius:12px;background:${OAK_BG};box-shadow:${boardShadow(5)};font-size:26px;line-height:1;white-space:nowrap;${CARVED}}
.ok-r-row>b{font-weight:inherit;color:${GOLD_TEXT};text-align:right}
.ok-r-row>i{font-style:normal;color:${CREAM_DIM};font-size:22px;text-align:right}
.ok-r-row>.none{color:#a58c6b}
.ok-r-feat{position:absolute;display:flex;align-items:center;gap:12px;padding:0 14px 0 12px;border-radius:12px;background:${WALNUT_BG};box-shadow:${boardShadow(5)};color:${CREAM_DIM}}
.ok-r-feat.on{background:${OAK_BG};color:${CREAM}}
.ok-r-feat .m{width:50px;height:50px;flex:none;border-radius:50%;display:grid;place-items:center;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};color:#6d5438}
.ok-r-feat.on .m{background:${GOLD_BG};color:#7a430a;box-shadow:inset 0 2px 0 rgba(255,252,226,.85),inset 0 -3px 0 rgba(140,72,4,.42),0 3px 0 #8a4f0c}
.ok-r-feat .n{font-size:26px;line-height:1.05;white-space:nowrap;${CARVED}}
.ok-r-feat .d{white-space:nowrap;font-size:21px;line-height:1.12;margin-top:4px;opacity:.94}
.ok-r-feat .c{font-size:21px;line-height:1;margin-top:5px;color:${GOLD_TEXT}}
`;

let styled = false;
function injectStyle(): void {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

/** Where the ten arrows stick (from the target's centre, in its radius) and how they lean. */
const STUCK: readonly (readonly [number, number, number])[] = [
  [-0.62, 0.34, 24],
  [0.5, -0.56, 38],
  [-0.34, -0.6, 30],
  [0.62, 0.3, 44],
  [-0.12, 0.62, 28],
  [-0.44, -0.12, 34],
  [0.34, 0.2, 40],
  [0.1, -0.34, 26],
  [-0.14, 0.2, 36],
  [0.03, -0.02, 32],
];

export function createRanksPane(ui: Ui, pane: HTMLElement, top: number, bot: number, quiet: boolean): RanksPane {
  injectKit();
  injectStyle();
  const t = ui.t;
  const calm = calmMotion();
  const y0 = top + 138;
  const y1 = bot - TAB_BAR_H - 18;
  const seg = segments<Page>(
    pane,
    24,
    y0,
    576,
    76,
    [
      { id: 'ladder', label: t('ranks.tabLadder'), testid: 'ranks-ladder' },
      { id: 'records', label: t('ranks.tabRecords'), testid: 'ranks-records' },
      { id: 'feats', label: t('ranks.tabFeats'), testid: 'ranks-feats' },
    ],
    page,
    ui.unlock,
    (k) => {
      ui.audio.play('tap');
      page = k;
      seg.set(k);
      draw(false);
    },
  );
  const world = el('div', 'ok-r-world ok-face', pane);
  world.style.cssText = `left:616px;top:${y0}px;width:80px;height:70px`;
  world.dataset.testid = 'ranks-online';
  world.setAttribute('aria-label', t('ranks.online'));
  world.innerHTML = svgIcon('globe', 44);
  pressable(world, () => true, ui.unlock, () => {
    ui.audio.play('tap');
    openOnline();
  });

  let body: HTMLElement | null = null;
  let stop: () => void = () => undefined;
  const from = y0 + 92;

  function draw(still: boolean): void {
    stop();
    stop = () => undefined;
    body?.remove();
    body = el('div', 'ok-group', pane);
    if (page === 'ladder') ladder(body, still);
    else if (page === 'records') records(body, still);
    else feats(body, still);
  }

  // ---------------------------------------------------------------- ladder

  function ladder(b: HTMLElement, still: boolean): void {
    const s = progressScore(ui.game.save.data);
    const r = rankOf(s.total);
    const need = toNextRank(s.total);
    const floor = RANKS[r]!.at;
    const k = need === null ? 1 : (s.total - floor) / Math.max(1, RANKS[r + 1]!.at - floor);
    // the head board: the target on the left, the rank on the right
    const HEAD = 236;
    const board = el('div', 'ok-r-top ok-oak', b);
    board.style.cssText = `left:24px;top:${from}px;width:672px;height:${HEAD}px`;
    const R = 101;
    const face = el('div', 'ok-r-face', board);
    face.style.cssText = `left:26px;top:15px;width:${R * 2}px;height:${R * 2}px`;
    face.innerHTML = targetSvg(R * 2);
    const hits = need === null ? 10 : Math.max(0, Math.min(9, Math.floor(k * 10)));
    STUCK.slice(0, hits).forEach(([dx, dy, deg], i) => {
      const a = el('div', 'ok-r-arrow', face);
      a.style.transform = `translate(${R + dx * R * 0.8}px,${R + dy * R * 0.8}px) rotate(${deg}deg)`;
      const shaft = el('div', '', a);
      shaft.style.cssText = 'position:absolute;left:0;top:-13px';
      shaft.innerHTML = arrowSvg(74, i % 2 ? '#f4e6c6' : '#3a58b4');
      if (still || calm) return;
      // the volley: each arrow lands a beat after the one before it; the last one shakes the target
      shaft.animate([{ transform: 'translateX(210px)', opacity: 0 }, { transform: 'translateX(120px)', opacity: 1, offset: 0.35 }, { transform: 'none', opacity: 1, offset: 0.8 }, { transform: 'rotate(4deg)', offset: 0.88 }, { transform: 'none' }], { delay: 240 + i * 55, duration: 240, easing: 'ease-in', fill: 'backwards' });
      if (i === hits - 1) face.animate([{ transform: 'none' }, { transform: 'translate(-5px,-3px) scale(.985)', offset: 0.3 }, { transform: 'translate(2px,1px)', offset: 0.65 }, { transform: 'none' }], { delay: 240 + i * 55 + 190, duration: 240 });
    });
    const words = el('div', '', board);
    words.style.cssText = 'position:absolute;left:262px;top:28px;width:384px';
    const line = el('div', '', words);
    line.style.cssText = 'display:flex;align-items:center;gap:12px';
    iconCanvas(line, 78, 84, (g) => drawBadge(g.phaser, 39, 42, 31, r, 0));
    const two = el('div', '', line);
    fitText(el('div', 'ok-r-name', two), t(`rank.${RANKS[r]!.id}`), 48, 286);
    const pts = el('div', 'ok-r-pts', two);
    const say = (n: number): string => t('ranks.score', { n: num(n) });
    if (still) pts.textContent = say(s.total);
    else stop = countTo(pts, floor, s.total, 700, say);
    el('div', 'ok-r-need', words).textContent = need === null ? t('ranks.top') : t('ranks.next', { n: num(need), r: t(`rank.${RANKS[r + 1]!.id}`) });
    if (need !== null) {
      const track = el('div', 'ok-slot', words);
      track.style.cssText = 'position:absolute;left:0;top:156px;width:384px;height:22px;border-radius:8px;padding:4px';
      const fill = el('div', '', track);
      fill.style.cssText = `height:100%;width:${(Math.max(0.03, k) * 100).toFixed(1)}%;border-radius:5px;background:${GOLD_BG}`;
      if (!still) growBar(fill, 0.03, 240, 700);
    }

    // where the points come from
    const src: [string, number, number][] = [
      ['chapters', s.chapters, SCORE.chapter],
      ['bosses', s.bosses, SCORE.boss],
      ['bow', s.bow, SCORE.bow],
      ['wave', s.wave, SCORE.wave],
      ['feats', s.feats, SCORE.feat],
    ];
    const sy = from + HEAD + 22;
    const rows = src.map(([key, n, per], i) => {
      const e = el('div', 'ok-r-src', b);
      e.style.cssText = `left:24px;top:${sy + i * 44}px;width:672px;height:38px`;
      // the bow's points also count the weapons owned past it: one "Weapons" row, no single multiplier
      el('span', '', e).textContent = key === 'bow' ? t('ranks.part.weapons') : t(`ranks.part.${key}`, { k: per });
      el('b', '', e).textContent = num(n);
      return e;
    });

    // every rank, two columns
    const ly = sy + 5 * 44 + 16;
    const per = Math.ceil(RANKS.length / 2);
    const step = Math.min(100, (y1 - ly) / per);
    const rungs = RANKS.map((rk, i) => {
      const e = el('div', `ok-r-rung${i === r ? ' here' : i > r ? ' far' : ''}`, b);
      e.style.cssText = `left:${24 + Math.floor(i / per) * 342}px;top:${ly + (i % per) * step}px;width:330px;height:${step - 11}px`;
      iconCanvas(e, 54, 52, (g) => drawBadge(g.phaser, 27, 26, 18, i, 0, i > r));
      fitText(el('div', 'n', e), t(`rank.${rk.id}`), 28, 160);
      el('div', 'p', e).textContent = num(rk.at);
      return e;
    });
    if (still) return;
    hang(board, 0, 60);
    rows.forEach((e, i) => rise(e, 90 + i * 28));
    rungs.forEach((e, i) => (i === r ? unfurl(e, 200) : rise(e, 150 + (i % per) * 26)));
  }

  // ---------------------------------------------------------------- records

  function records(b: HTMLElement, still: boolean): void {
    const rec = ui.game.save.data.records;
    const none = t('rec.none');
    const many = CHAPTERS + 4;
    const step = Math.min(80, (y1 - from - 2 * 58) / many);
    const out: HTMLElement[] = [];
    const cell = (row: HTMLElement, text: string, max: number, tag: 'b' | 'span' = 'b'): void => {
      const c = el(tag, text === none ? 'none' : '', row);
      fitText(c, text, 26, max);
    };
    const row = (y: number, cols: string): HTMLElement => {
      const e = el('div', 'ok-r-row', b);
      e.style.cssText = `left:24px;top:${y}px;width:672px;height:${step - 10}px;grid-template-columns:${cols}`;
      out.push(e);
      return e;
    };
    let y = from + 4;
    heading(b, 24, y, 672, t('rec.bestsTitle'), t('rec.bossTitle'));
    y += 54;
    for (let c = 0; c < CHAPTERS; c++) {
      const far = rec.chapter[c]!;
      const boss = rec.bossTime[c]!;
      const e = row(y, '1fr 150px 120px 84px');
      cell(e, t('rec.chapter', { c: t(`chapter.${c}`) }), 260, 'span');
      cell(e, far.n === 0 ? none : far.n > 7 ? t('rec.cleared') : t('rec.stage', { n: far.n }), 142);
      cell(e, boss.n === 0 ? none : t('rec.sec', { n: upTo(boss.n, 1) }), 112);
      const when = boss.date || far.date;
      el('i', '', e).textContent = when ? dayShort(when) : '';
      y += step;
    }
    y += 6;
    heading(b, 24, y, 672, t('rec.moreTitle'));
    y += 52;
    for (const [key, r] of [
      ['rec.chain', rec.headChain],
      ['rec.streak', rec.streak],
      ['rec.kos', rec.runKos],
      ['rec.endless', rec.endless],
    ] as const) {
      const e = row(y, '1fr 120px 84px');
      cell(e, t(key), 420, 'span');
      cell(e, r.n === 0 ? none : num(r.n), 112);
      el('i', '', e).textContent = r.date ? dayShort(r.date) : '';
      y += step;
    }
    if (!still) hangAll(out, 0, 28);
  }

  // ---------------------------------------------------------------- achievements

  function feats(b: HTMLElement, still: boolean): void {
    const d = ui.game.save.data;
    heading(b, 24, from + 4, 672, t('ranks.featHead', { n: d.feats.length, m: FEATS.length }), t('ranks.featEach', { c: SCORE.feat }));
    const list = scroller(b, 14, from + 48, 692, y1 - from - 48);
    const H = 116;
    // the earned ones first: what is left to do reads as one block under them
    const order = [...FEATS].sort((a, c) => Number(d.feats.includes(c.id)) - Number(d.feats.includes(a.id)));
    const out = order.map((f, i) => {
      const on = d.feats.includes(f.id);
      const e = el('div', `ok-r-feat${on ? ' on' : ''}`, list);
      e.style.cssText = `left:${10 + (i % 2) * 342}px;top:${16 + Math.floor(i / 2) * H}px;width:330px;height:${H - 14}px`;
      const m = el('div', 'm', e);
      m.innerHTML = svgIcon(on ? 'star' : 'lock', on ? 30 : 24);
      const tx = el('div', '', e);
      tx.style.minWidth = '0';
      fitText(el('div', 'n', tx), t(`feat.${f.id}.name`), 26, 236);
      const desc = el('div', 'd', tx);
      const words = t(`feat.${f.id}.desc`);
      fitText(desc, words, 21, 226);
      // a long one takes two lines rather than shrink out of reading size
      if (textWidth(words, 21) > 258) desc.style.cssText = 'white-space:normal;font-size:20px;line-height:.98;margin-top:2px';
      el('div', 'c', tx).textContent = t('ranks.featCoins', { n: num(f.coins) });
      return e;
    });
    const end = el('div', '', list);
    end.style.cssText = `position:absolute;left:0;top:${16 + Math.ceil(FEATS.length / 2) * H + 40}px;width:1px;height:1px`;
    if (!still) hangAll(out.slice(0, 14), 0, 24);
  }

  /** a small board pushed up into place */
  function rise(e: HTMLElement, delay: number): void {
    if (calm) return;
    e.animate([{ transform: 'translateY(26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay, duration: 240, easing: EASE.cubicOut, fill: 'backwards' });
  }

  draw(quiet);
  return {
    destroy() {
      stop();
      pane.replaceChildren();
    },
  };
}
