/**
 * The main menu's Events tab ("Etkinlik"), a pane inside the tab shell (shell.ts):
 *
 * - the weekly gift calendar (week.ts): a gift a day, a golden chest on the seventh
 * - the daily challenge board: today's date and the time left (local midnight), the goal (a wave and
 *   the day's twist, `dailyChallenge`) with today's best against it, the streak (`liveStreak`) as a
 *   week of pips, the reward (a gold chest, sim/rewards.ts `bankDailyChest`) or "done today", and
 *   the button that turns the daily run on (or back to the chapters)
 * - the two modes, side by side (sim/modes.ts): Blitz and Boss Rush, each with its name, its rule in
 *   a line, the personal best and Play (or what opens it, while it is locked), and under them how
 *   many of the day's mode run chests are left
 *
 * - the day's quests in one line, with a sheet for the three on a tap
 *
 * Only the gift and the quests change the save here: the daily's rules and its reward, and a mode run's coins, chest and best, are banked
 * by the run (ui/progress.ts).
 */
import { PALETTE } from '@okcu/textures';
import type { SaveData } from '@sim/meta';
import { MODE_CHESTS_PER_DAY, modeChestsLeft, modeUnlocked, RUSH_BOSSES, type Mode } from '@sim/modes';
import { dailyChallenge, liveStreak } from '@sim/progress';
import { claimGift, WEEK_GIFTS, weekView, type GiftResult } from '@sim/weekly';
import { localDay } from '@oyun/core/pure';
import { claimableQuests, claimQuest, claimQuestBonus, QUEST_BY_ID, QUEST_RULES, questBonusOpen, questDone, refreshQuests } from '@sim/quests';
import { calmMotion, el, fitText, iconCanvas, mix, pressable, TAB_BAR_H } from './dom';
import { dayName, num, upTo } from './fmt';
import { type Gfx } from './gfx';
import { svgIcon } from './icons';
import { centreIn, countTo, growBar, hang, hangAll, knock, pop, popIn, shineLoop, tag } from './juice';
import { arrowSvg, injectKit, ropes, targetSvg } from './kit';
import { todayKey } from './save';
import type { Ui } from './screens';
import { clock, drawChestIcon, msToMidnight } from './shop';
import { BOARD_BG, boardShadow, CARVED, CLOTH_BG, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, GOOD, HEM, PLANK_BG, SLOT_BG, SLOT_SHADOW } from './theme';
import { createWeek } from './week';

export interface EventsHooks {
  /** the daily run on / off */
  daily: () => void;
  /** start a mode (Blitz, Boss Rush): a new world, ready for the first shot */
  mode: (mode: Mode) => void;
  /** "Challenge": a run that sets a score for a friend (challenge.ts) */
  dare: () => void;
  /** a quest claim changed the save (coins, a chest): the shell's badges and counters again */
  changed?: (from?: HTMLElement) => void;
  /** good news at the top */
  toast?: (head: string, sub: string) => void;
  /** a light buzz on a claim */
  buzz?: () => void;
}

export interface EventsPane {
  destroy(): void;
}

const INK = PALETTE.ink;
const X0 = 24;
const WIDTH = 720 - 2 * X0;
const WEEK = 7;
const STYLE = `
.ok-ev{position:absolute;left:${X0}px;width:${WIDTH}px;display:flex;flex-direction:column;justify-content:space-between}
.ok-ev-card{position:relative;border-radius:14px;background:${PLANK_BG};box-shadow:${boardShadow(8)};flex:none}
.ok-ev-day{display:flex;flex-direction:column;gap:11px;padding:16px 22px 22px;background:${BOARD_BG}}
.ok-ev-head{display:flex;align-items:center;gap:18px;padding:0 12px}
.ok-ev-face{position:relative;width:92px;height:92px;flex:none}
.ok-ev-head .t{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}
.ok-ev-big{font-size:42px;line-height:1;color:${GOLD_TEXT};white-space:nowrap;${CARVED}}
.ok-ev-sub{display:flex;align-items:baseline;gap:18px;font-size:26px;line-height:1;white-space:nowrap;${CARVED}}
.ok-ev-sub>span+span{color:${CREAM_DIM}}
.ok-ev-goal{font-size:27px;line-height:1;white-space:nowrap;${CARVED}}
.ok-ev-bar{position:relative;height:32px;border-radius:8px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};overflow:hidden}
.ok-ev-bar>i{position:absolute;left:3px;top:3px;bottom:3px;border-radius:5px;background:linear-gradient(180deg,#86d47a,#3d8c47)}
.ok-ev-bar>em{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:24px;line-height:1;color:#fff;text-shadow:0 2px 0 #14080a,0 0 4px #14080a}
.ok-ev-streak{display:flex;align-items:center;gap:14px;font-size:26px;line-height:1;white-space:nowrap;${CARVED}}
.ok-ev-pips{flex:1;display:flex;gap:9px}
.ok-ev-pips>i{flex:1;height:26px;border-radius:6px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-ev-pips>i.on{background:${GOLD_BG};box-shadow:0 3px 0 #8a4f0c}
.ok-ev-pips>i.today{box-shadow:${SLOT_SHADOW},0 0 0 3px #b98a4c}
.ok-ev-row{display:flex;align-items:center;gap:16px}
.ok-ev-reward{flex:1;min-width:0;display:flex;align-items:center;gap:10px;font-size:26px;line-height:1.05;color:#f1dfba;${CARVED}}
.ok-ev-reward.done{color:${GOOD}}
.ok-ev-reward>canvas,.ok-ev-reward>svg{flex:none}
.ok-ev-play{position:relative;width:330px;height:78px;flex:none;border-radius:14px;padding-bottom:3px;display:flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-ev-modes{display:flex;gap:16px;flex:none}
.ok-ev-mode{flex:1;min-width:0;display:flex;flex-direction:column;gap:9px;padding:14px 16px 20px}
.ok-ev-mode .hd{display:flex;align-items:center;gap:12px}
.ok-ev-mode .pl{width:78px;height:78px;border-radius:9px;flex:none;position:relative;background:${CLOTH_BG};box-shadow:inset 0 3px 8px rgba(4,6,34,.6),0 1px 0 rgba(255,226,178,.3);${HEM};outline-offset:-6px}
.ok-ev-mode .pl>canvas{position:absolute;left:2px;top:2px}
.ok-ev-mode .nm{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.ok-ev-mode .nm>b{font-weight:inherit;font-size:36px;line-height:1;color:${GOLD_TEXT};white-space:nowrap;${CARVED}}
.ok-ev-mode .nm>span{font-size:25px;line-height:1;white-space:nowrap;${CARVED}}
.ok-ev-mode .nm>span.none{color:${CREAM_DIM}}
.ok-ev-mode .ru{font-size:24px;line-height:1.1;color:#f1dfba;flex:1;${CARVED}}
.ok-ev-mode .go{position:relative;height:70px;border-radius:13px;padding-bottom:3px;display:flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-ev-mode .lk{display:flex;align-items:center;justify-content:center;gap:10px;height:70px;padding:0 12px;border-radius:10px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};font-size:24px;line-height:1.05;text-align:center;color:${CREAM_DIM}}
.ok-ev-mode .lk>svg{flex:none}
.ok-ev-mode.locked .pl{filter:saturate(.4) brightness(.7)}
.ok-ev-foot{display:flex;align-items:stretch;gap:14px;flex:none}
.ok-ev-chests{display:flex;align-items:center;justify-content:center;gap:8px;font-size:24px;line-height:1.05;color:${CREAM};flex:none;margin:-6px 0 -4px;${CARVED}}
.ok-ev-qrow{flex:1;min-width:0;display:flex;align-items:center;gap:14px;height:72px;padding:0 20px 2px 12px;border-radius:14px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-ev-qrow>b{flex:1;min-width:0;font-weight:inherit;font-size:33px;line-height:1;white-space:nowrap}
.ok-ev-qrow>span{font-size:27px;line-height:1;white-space:nowrap}
.ok-ev-dare{flex:none;width:272px;display:flex;align-items:center;justify-content:center;gap:12px;height:72px;padding:0 14px 3px 10px;border-radius:14px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-ev-dare>i{position:relative;flex:none}
.ok-ev-dare .ar{position:absolute;left:27px;top:27px;transform-origin:0 50%;transform:translateY(-50%) rotate(-38deg)}
.ok-ev-dare>b{font-weight:inherit;line-height:1;white-space:nowrap}
.ok-ev-qrow>.ok-seal{margin-right:-34px;margin-top:-36px}
.ok-ev-qm{position:absolute;left:0;top:0;width:720px;height:1280px}
.ok-ev-qb{position:absolute;left:30px;width:660px;border-radius:18px;padding:32px 28px 30px;display:flex;flex-direction:column;gap:15px;pointer-events:auto}
.ok-ev-qb>h2{margin:0;text-align:center;font-size:48px;line-height:1;color:${GOLD_TEXT};font-weight:inherit;${CARVED}}
.ok-ev-qb>.rs{text-align:center;font-size:26px;line-height:1;color:#f1dfba;${CARVED}}
.ok-ev-q{display:flex;align-items:center;gap:14px;padding:13px 14px 15px;border-radius:11px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-ev-q .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.ok-ev-q .tx>b{font-weight:inherit;font-size:29px;line-height:1;white-space:nowrap}
.ok-ev-q .tx>span{font-size:25px;line-height:1;color:${GOLD_TEXT}}
.ok-ev-q .cl{flex:none;width:136px;height:64px;border-radius:12px;padding-bottom:2px;display:flex;align-items:center;justify-content:center;font-size:32px;line-height:1;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-ev-q .cl.off{cursor:default;box-shadow:inset 0 0 0 2px rgba(255,226,178,.16)}
.ok-ev-q.got{opacity:.72}
.ok-ev-q.bn{background:${CLOTH_BG};box-shadow:0 3px 0 #0d163f;${HEM};outline-offset:-7px}
.ok-ev-qx{align-self:center;width:260px;height:78px;border-radius:14px;padding-bottom:3px;display:flex;align-items:center;justify-content:center;font-size:36px;line-height:1;pointer-events:auto;cursor:pointer;touch-action:none}
`;

let styled = false;
function injectStyle(): void {
  if (styled) return;
  styled = true;
  injectKit();
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

export function createEventsPane(ui: Ui, pane: HTMLElement, top: number, bot: number, hooks: EventsHooks, quiet: boolean): EventsPane {
  injectStyle();
  const t = ui.t;
  const calm = calmMotion();

  const scrim = el('div', 'ok-s-scrim', pane);
  scrim.dataset.ui = '1';
  const y0 = top + 132;
  const y1 = bot - TAB_BAR_H - 22;
  const wrap = el('div', 'ok-ev', pane);
  wrap.dataset.ui = '1';
  wrap.style.top = `${y0}px`;
  wrap.style.height = `${y1 - y0}px`;

  /** the day the card shows: a new local day (midnight passed with the pane up) draws it again */
  let key = '';
  let left: HTMLElement | null = null;

  function render(animate: boolean): void {
    wrap.replaceChildren();
    key = todayKey();
    // read fresh: the save may have changed (or been replaced) since the pane was made
    const save: SaveData = ui.game.save.data;
    // ---- the week's gifts
    const week = createWeek(ui, wrap, { gifts: WEEK_GIFTS, view: () => weekView(ui.game.save.data, localDay()), claim: takeGift });

    // ---- the daily challenge
    const ch = dailyChallenge(key);
    const done = save.dailyDone === key;
    const best = save.dailyDate === key ? save.dailyBest : 0;
    const streak = liveStreak(save, key);
    const card = el('div', 'ok-ev-card ok-ev-day', wrap);
    card.dataset.testid = 'events-daily-card';
    const head = el('div', 'ok-ev-head', card);
    el('div', 'ok-ev-face', head).innerHTML = targetSvg(92);
    const tt = el('div', 't', head);
    fitText(el('div', 'ok-ev-big', tt), t('events.daily'), 42, 490);
    const sub = el('div', 'ok-ev-sub', tt);
    el('span', '', sub).textContent = dayName(key);
    el('span', '', sub).textContent = t('events.endsIn', { t: clock(msToMidnight()) });

    fitText(el('div', 'ok-ev-goal', card), t('title.dailyGoal', { n: ch.goal, m: t(`mod.${ch.mod}`) }), 28, 620);
    const bar = el('div', 'ok-ev-bar', card);
    const fill = el('i', '', bar);
    const k = done ? 1 : Math.min(1, best / ch.goal);
    fill.style.width = `calc(${Math.max(k > 0 ? 8 : 0, k * 100)}% - 6px)`;
    el('em', '', bar).textContent = `${Math.min(done ? Math.max(best, ch.goal) : best, ch.goal)} / ${ch.goal}`;

    const st = el('div', 'ok-ev-streak', card);
    el('span', '', st).textContent = t('events.streak');
    const pips = el('div', 'ok-ev-pips', st);
    // the week so far: a full week starts a new row of pips; today's slot is outlined until it is done
    const filled = streak === 0 ? 0 : ((streak - 1) % WEEK) + 1;
    for (let i = 0; i < WEEK; i++) {
      const p = el('i', i < filled ? 'on' : '', pips);
      if (!done && i === filled && filled < WEEK) p.classList.add('today');
    }
    el('span', '', st).textContent = t('events.days', { n: streak });

    const act = el('div', 'ok-ev-row', card);
    const rw = el('div', `ok-ev-reward${done ? ' done' : ''}`, act);
    if (done) rw.insertAdjacentHTML('beforeend', svgIcon('check', 40));
    // the prize still to win knocks now and then
    else knock(iconCanvas(rw, 80, 64, (g) => drawChestIcon(g, 'gold', 40, 34, 0.85)), 3000, 1100);
    el('span', '', rw).textContent = t(done ? 'events.done' : 'events.reward');

    const play = el('div', `ok-face ok-ev-play${ui.game.daily || weekView(save, localDay()).open ? '' : ' gold'}`, act);
    play.dataset.testid = 'events-daily-play';
    fitText(el('span', '', play), ui.game.daily ? t('events.exit') : t('events.play'), 38, 290);
    pressable(play, () => true, ui.unlock, () => {
      ui.audio.play('tap');
      hooks.daily();
    });

    // ---- the modes: Blitz and Boss Rush, side by side
    const row = el('div', 'ok-ev-modes', wrap);
    const bests: { e: HTMLElement; n: number; text: (n: number) => string }[] = [];
    const cards: HTMLElement[] = [week.el, card];
    const m = save.arsenal.modes;
    for (const id of ['blitz', 'bossrush'] as const) {
      const open = modeUnlocked(save, id);
      const mc = el('div', `ok-ev-card ok-ev-mode${open ? '' : ' locked'}`, row);
      mc.dataset.testid = `events-mode-${id}`;
      cards.push(mc);
      const hd = el('div', 'hd', mc);
      const pl = el('div', 'pl', hd);
      iconCanvas(pl, 74, 74, (g) => (id === 'blitz' ? drawStopwatch(g, 37, 39) : drawCrown(g, 37, 38)));
      const nm = el('div', 'nm', hd);
      fitText(el('b', '', nm), t(`mode.${id}`), 36, 200);
      const best = id === 'blitz' ? m.blitz : m.rush;
      const bs = el('span', best > 0 ? '' : 'none', nm);
      bs.dataset.testid = `events-mode-${id}-best`;
      const text = (n: number): string => (id === 'blitz' ? t('mode.best.blitz', { n: num(n) }) : t('mode.best.bossrush', { n: Math.round(n), m: RUSH_BOSSES, t: upTo(m.rushTime, 1) }));
      fitText(bs, best > 0 ? text(best) : t('mode.bestNone'), 25, 200);
      if (best > 0) bests.push({ e: bs, n: best, text });
      el('div', 'ru', mc).textContent = t(`mode.rule.${id}`);
      if (open) {
        const go = el('div', 'ok-face go', mc);
        go.dataset.testid = `events-mode-${id}-play`;
        fitText(el('span', '', go), t('core.play'), 38, 220);
        pressable(go, () => true, ui.unlock, () => {
          ui.audio.play('tap');
          hooks.mode(id);
        });
      } else {
        const lk = el('div', 'lk', mc);
        lk.dataset.testid = `events-mode-${id}-lock`;
        lk.innerHTML = svgIcon('lock', 30);
        el('span', '', lk).textContent = t(`mode.lock.${id}`);
      }
    }
    // a mode run is short: only the first few of a day earn a run chest (sim/modes.ts)
    const chestsLeft = modeChestsLeft(save, key);
    const chests = el('div', 'ok-ev-chests', wrap);
    chests.dataset.testid = 'events-mode-chests';
    iconCanvas(chests, 46, 38, (g) => drawChestIcon(g, 'wood', 23, 20, 0.45));
    el('span', '', chests).textContent = t('mode.chests', { n: chestsLeft, m: MODE_CHESTS_PER_DAY });
    if (chestsLeft === 0) chests.style.opacity = '0.6';

    // ---- the day's quests: one line, a sheet with the three on a tap (sim/quests.ts)
    ui.game.save.update((s) => {
      refreshQuests(s, key);
    });
    const qs = ui.game.save.data.quests;
    const foot = el('div', 'ok-ev-foot', wrap);
    const qrow = el('div', 'ok-face ok-ev-qrow', foot);
    qrow.dataset.testid = 'events-quests';
    iconCanvas(qrow, 60, 52, (g) => drawChestIcon(g, QUEST_RULES.bonusChest, 30, 28, 0.55));
    fitText(el('b', '', qrow), t('quests.title'), 32, 212);
    el('span', '', qrow).textContent = `${qs.slots.filter((x) => x.claimed).length} / ${qs.slots.length}`;
    const ready = claimableQuests(qs);
    if (ready > 0) {
      const badge = el('em', 'ok-seal', qrow);
      badge.style.fontStyle = 'normal';
      badge.textContent = String(ready);
      if (!calm) pop(badge, 1.2, 360);
    }
    pressable(qrow, () => true, ui.unlock, () => {
      ui.audio.play('tap');
      openQuests();
    });

    // ---- a friend's challenge: set a score, send the link (challenge.ts)
    const dare = el('div', 'ok-face red ok-ev-dare', foot);
    dare.dataset.testid = 'events-dare';
    const stuck = el('i', '', dare);
    stuck.innerHTML = targetSvg(54);
    el('i', 'ar', stuck).innerHTML = arrowSvg(46, '#3f74e8');
    fitText(el('b', '', dare), t('dare.name'), 33, 176);
    pressable(dare, () => true, ui.unlock, () => {
      ui.audio.play('tap');
      hooks.dare();
    });

    if (animate && !calm) {
      hangAll([...cards, qrow, dare], 20, 45);
      // a personal best counts up as its card lands, then pops
      for (const b of bests) {
        b.e.textContent = b.text(0);
        window.setTimeout(() => {
          if (!b.e.isConnected) return;
          countTo(b.e, 0, b.n, Math.min(700, 260 + b.n * 14), b.text);
          window.setTimeout(() => {
            if (b.e.isConnected) pop(b.e, 1.12, 360);
          }, Math.min(700, 260 + b.n * 14));
        }, 320);
      }
      // the day's progress fills up and the streak's days pop in one by one, once the card has landed
      if (k > 0) growBar(fill, 0.04, 300, 700);
      popIn(Array.from(pips.querySelectorAll<HTMLElement>('i.on')), 420, 80);
    }
    // the way into the daily run catches the light now and then
    if (play.classList.contains('gold')) shineLoop(play, 3400, 1400);
    left = sub.lastElementChild as HTMLElement;
  }

  /** Today's gift into the save, and what it really gave at the top (shards at the top level come as coins). */
  function takeGift(cell: HTMLElement): boolean {
    let got: GiftResult | null = null;
    ui.game.save.update((d) => {
      got = claimGift(d, localDay());
    });
    const g = got as GiftResult | null;
    if (!g) return false;
    ui.audio.play('coin');
    hooks.buzz?.();
    const what = g.chest ? t(`chest.${g.chest}`) : g.shards ? t('week.shards', { n: g.shards.n, w: t(`weapon.${g.shards.weapon}`) }) : t('shop.coins', { n: num(g.coins) });
    // the news pops off the day itself: a toast would lie over the calendar
    const p = centreIn(cell, pane);
    if (calmMotion()) hooks.toast?.(t('week.got', { n: g.index + 1 }), what);
    else tag(pane, Math.max(130, Math.min(590, p.x)), p.y + 98, what, { color: PALETTE.gold, size: 36, hold: 1500 });
    hooks.changed?.(cell);
    return true;
  }

  let sheet: HTMLElement | null = null;
  function closeQuests(): void {
    sheet?.remove();
    sheet = null;
  }
  function openQuests(): void {
    closeQuests();
    const m = el('div', 'ok-ev-qm', pane);
    sheet = m;
    const sc = el('div', 'ok-s-scrim', m);
    sc.dataset.ui = '1';
    sc.addEventListener('pointerdown', (e) => e.stopPropagation());
    sc.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      closeQuests();
    });
    const rig = el('div', 'ok-group', m);
    const y = (y0 + y1) / 2 - 370;
    ropes(rig, 30, 660, y + 8, 1500);
    const board = el('div', 'ok-oak ok-ev-qb', rig);
    board.dataset.testid = 'quests-sheet';
    board.dataset.ui = '1';
    board.addEventListener('pointerdown', (e) => e.stopPropagation());
    board.addEventListener('pointerup', (e) => e.stopPropagation());
    board.style.top = `${y}px`;
    fillQuests(board);
    hang(rig, 0, 300);
  }
  function fillQuests(board: HTMLElement): void {
    board.replaceChildren();
    const q = ui.game.save.data.quests;
    fitText(el('h2', '', board), t('quests.title'), 48, 560);
    el('div', 'rs', board).textContent = t('events.endsIn', { t: clock(msToMidnight()) });
    for (const s of q.slots) {
      const def = QUEST_BY_ID.get(s.id);
      if (!def) continue;
      const row = el('div', `ok-ev-q${s.claimed ? ' got' : ''}`, board);
      row.dataset.testid = `quest-${s.id}`;
      const tx = el('div', 'tx', row);
      fitText(el('b', '', tx), t(`quests.q.${s.id}`, { n: def.target }), 29, 400);
      const bar = el('div', 'ok-ev-bar', tx);
      const k = Math.min(1, s.progress / def.target);
      el('i', '', bar).style.width = `calc(${Math.max(k > 0 ? 8 : 0, k * 100)}% - 6px)`;
      el('em', '', bar).textContent = `${s.progress} / ${def.target}`;
      el('span', '', tx).textContent = t('shop.coins', { n: num(def.coins) });
      const done = questDone(s);
      const cl = el('div', `ok-face cl${s.claimed ? ' done' : done ? ' gold' : ' off'}`, row);
      cl.dataset.testid = `quest-${s.id}-claim`;
      if (s.claimed) cl.innerHTML = svgIcon('check', 38);
      else cl.textContent = t('quests.claim');
      pressable(cl, () => !s.claimed && questDone(s), ui.unlock, () => {
        let paid = 0;
        ui.game.save.update((d) => {
          paid = claimQuest(d, s.id);
        });
        if (paid <= 0) return;
        ui.audio.play('coin');
        hooks.buzz?.();
        hooks.toast?.(t('quests.done'), t('shop.coins', { n: num(paid) }));
        hooks.changed?.(cl);
        fillQuests(board);
        render(false);
      });
    }
    const open = questBonusOpen(q);
    const bn = el('div', `ok-ev-q bn${q.bonus ? ' got' : ''}`, board);
    bn.dataset.testid = 'quest-bonus';
    iconCanvas(bn, 70, 58, (g) => drawChestIcon(g, QUEST_RULES.bonusChest, 35, 30, 0.62));
    const btx = el('div', 'tx', bn);
    fitText(el('b', '', btx), t('quests.bonus'), 28, 330);
    const bc = el('div', `ok-face cl${q.bonus ? ' done' : open ? ' gold' : ' off'}`, bn);
    bc.dataset.testid = 'quest-bonus-claim';
    if (q.bonus) bc.innerHTML = svgIcon('check', 38);
    else bc.textContent = t('quests.claim');
    pressable(bc, () => questBonusOpen(ui.game.save.data.quests), ui.unlock, () => {
      let ok = false;
      ui.game.save.update((d) => {
        ok = claimQuestBonus(d);
      });
      if (!ok) return;
      ui.audio.play('coin');
      hooks.buzz?.();
      hooks.toast?.(t('quests.bonusGot'), t(`chest.${QUEST_RULES.bonusChest}`));
      hooks.changed?.();
      fillQuests(board);
      render(false);
    });
    const x = el('div', 'ok-face ok-ev-qx', board);
    x.dataset.testid = 'quests-close';
    x.textContent = t('odds.close');
    pressable(x, () => true, ui.unlock, () => {
      ui.audio.play('tap');
      closeQuests();
    });
  }

  render(!quiet);
  const timer = window.setInterval(() => {
    if (todayKey() !== key) render(false);
    else if (left) left.textContent = t('events.endsIn', { t: clock(msToMidnight()) });
  }, 1000);
  return {
    destroy() {
      window.clearInterval(timer);
      closeQuests();
      pane.replaceChildren();
    },
  };
}

/** Blitz: a stopwatch with a lightning bolt across its face. */
function drawStopwatch(g: Gfx, x: number, y: number): void {
  g.fillStyle(INK, 1).fillRoundedRect(x - 8, y - 33, 16, 12, 4);
  g.fillStyle(PALETTE.cream, 1).fillRoundedRect(x - 4, y - 30, 8, 8, 2);
  g.lineStyle(7, INK, 1).lineBetween(x + 17, y - 20, x + 23, y - 26);
  g.fillStyle(INK, 1).fillCircle(x, y, 25);
  g.fillStyle(PALETTE.cream, 1).fillCircle(x, y, 20);
  const bolt = (k: number, c: number): void => {
    g.fillStyle(c, 1).fillPoints([
      { x: x + 4 * k, y: y - 17 * k },
      { x: x - 10 * k, y: y + 3 * k },
      { x: x - 1 * k, y: y + 3 * k },
      { x: x - 5 * k, y: y + 17 * k },
      { x: x + 10 * k, y: y - 4 * k },
      { x: x + 1 * k, y: y - 4 * k },
    ]);
  };
  bolt(1.2, INK);
  bolt(0.92, 0xffb02e);
}

/** Boss Rush: a crown with three points, a red gem and a dark band. */
function drawCrown(g: Gfx, x: number, y: number): void {
  const crown = (k: number, c: number): void => {
    g.fillStyle(c, 1).fillPoints([
      { x: x - 24 * k, y: y + 16 * k },
      { x: x - 27 * k, y: y - 12 * k },
      { x: x - 12 * k, y: y + 1 * k },
      { x, y: y - 22 * k },
      { x: x + 12 * k, y: y + 1 * k },
      { x: x + 27 * k, y: y - 12 * k },
      { x: x + 24 * k, y: y + 16 * k },
    ]);
  };
  crown(1.16, INK);
  crown(1, PALETTE.gold);
  g.fillStyle(mix(PALETTE.gold, 0x8a4a00, 0.45), 1).fillRect(x - 23, y + 8, 46, 8);
  g.fillStyle(INK, 1).fillCircle(x, y + 1, 8);
  g.fillStyle(PALETTE.danger, 1).fillCircle(x, y + 1, 5.5);
  for (const dx of [-27, 0, 27]) {
    g.fillStyle(INK, 1).fillCircle(x + dx, y - (dx === 0 ? 24 : 14), 6);
    g.fillStyle(PALETTE.cream, 1).fillCircle(x + dx, y - (dx === 0 ? 24 : 14), 3.5);
  }
}
