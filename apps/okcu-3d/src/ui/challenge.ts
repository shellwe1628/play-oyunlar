/**
 * "Beat me" (@oyun/core challenge.ts): a run by the daily run's fair rules (no upgrades, the plain
 * bow) on the link's seed, so both friends meet the same waves. The score is the archers knocked out:
 * a player counts them anyway, everyone knows what it means, and it tells two runs apart that ended
 * in the same wave.
 *
 * Three pieces: the card a link opens (over the title, never over a run), the score and its target
 * in the HUD, and the result with the way to send it on. A code can be typed up by hand, so nothing
 * here is stored or paid: the run has no bank (../main.ts). No names, no text of the player's own.
 */
import { challengeSeed, shareChallenge, type Challenge } from '@oyun/core/pure';
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import type { World } from '@sim/world';
import type { ChallengeRun } from '../contract';
import { button, calmMotion, EASE, el, fitText } from './dom';
import { num } from './fmt';
import { confetti, countTo, growBar, hang, pop, shineLoop, sparkle, sunburst, unfurl } from './juice';
import { arrowSvg, injectKit, ropes, targetSvg } from './kit';
import type { Ui } from './screens';
import { CARVED, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, LEAF_TEXT, RED_CLOTH_BG, SLOT_BG, SLOT_SHADOW, WALNUT_BG } from './theme';

/** The number of this challenge in a code (never reused): a run of chapters by the daily's rules. */
export const DARE_RUN = 0;

const CX = 360;
const STYLE = `
.ok-da-board{position:absolute;left:62px;width:596px;border-radius:20px;pointer-events:auto}
.ok-da-head{position:absolute;left:-22px;right:-22px;top:-34px;height:92px;display:flex;align-items:center;justify-content:center;line-height:1;white-space:nowrap;color:${CREAM};clip-path:polygon(0 0,100% 0,95% 50%,100% 100%,0 100%,5% 50%);${CARVED}}
.ok-da-head.red{background:${RED_CLOTH_BG}}
.ok-da-t{position:absolute;left:24px;right:24px;text-align:center;line-height:1.1;color:${CREAM};${CARVED}}
.ok-da-n{position:absolute;left:0;right:0;text-align:center;line-height:1;white-space:nowrap;${LEAF_TEXT}}
.ok-da-face{position:absolute;left:50%;transform:translateX(-50%)}
.ok-da-face>i{position:absolute;left:50%;top:50%;transform-origin:0 50%;transform:translateY(-50%) rotate(34deg)}
.ok-da-bar{position:absolute;left:44px;right:44px;height:38px;border-radius:12px;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-da-bar>i{position:absolute;left:4px;top:4px;bottom:4px;border-radius:9px;background:${GOLD_BG};box-shadow:inset 0 3px 0 rgba(255,252,226,.7)}
.ok-da-bar>b{position:absolute;top:-10px;bottom:-10px;width:6px;margin-left:-3px;border-radius:3px;background:${CREAM};box-shadow:0 0 0 2px rgba(40,18,4,.7)}
.ok-da-bar>em{position:absolute;top:46px;font-style:normal;font-size:27px;line-height:1;white-space:nowrap;color:${CREAM_DIM};${CARVED}}
.ok-da-hud{position:absolute;right:128px;top:30px;height:66px;display:flex;align-items:center;gap:10px;padding:0 18px 3px 8px;border-radius:33px;background:${WALNUT_BG};box-shadow:inset 0 2px 0 rgba(255,226,178,.3),0 4px 0 #1c0e06,0 9px 14px rgba(8,6,30,.36);line-height:1;color:${CREAM};white-space:nowrap;${CARVED}}
.ok-da-hud>b{font-weight:inherit;font-size:44px}
.ok-da-hud>span{font-size:30px;color:${CREAM_DIM};padding-top:6px}
.ok-da-hud.won>b{color:${GOLD_TEXT}}
`;

let styled = false;
function injectChallengeStyle(): void {
  if (styled) return;
  styled = true;
  injectKit();
  const s = document.createElement('style');
  s.textContent = STYLE;
  document.head.appendChild(s);
}

export interface ChallengeUiHooks {
  start: (run: ChallengeRun) => void;
  replay: () => void;
  home: () => void;
  /** a neutral line at the bottom (copied, no share sheet) */
  notice: (text: string) => void;
}

export interface ChallengeUi {
  readonly cardOpen: boolean;
  readonly resultShown: boolean;
  /** a link was opened: its card waits for the title */
  offer(c: Challenge): void;
  /** every frame: `title` = the main menu is up and nothing lies over it */
  update(w: World, title: boolean): void;
  reset(): void;
  finish(w: World): void;
}

export function createChallengeUi(ui: Ui, layers: { hud: HTMLElement; card: HTMLElement; result: HTMLElement }, hooks: ChallengeUiHooks): ChallengeUi {
  injectChallengeStyle();
  const t = ui.t;
  let waiting: Challenge | null = null;
  let card: HTMLElement | null = null;
  let result: HTMLElement | null = null;
  let hud: { root: HTMLElement; n: HTMLElement; shown: number; won: boolean } | null = null;

  const tap = (fn: () => void) => (): void => {
    ui.audio.play('tap');
    fn();
  };

  /** the straw face with an arrow in its gold, behind a big number's board */
  function face(parent: HTMLElement, top: number, size: number): HTMLElement {
    const f = el('div', 'ok-da-face', parent);
    f.style.top = `${top}px`;
    f.innerHTML = targetSvg(size);
    const a = el('i', '', f);
    a.innerHTML = arrowSvg(Math.round(size * 0.82));
    if (!calmMotion()) a.animate([{ transform: 'translateY(-50%) rotate(34deg) translateX(340px)', opacity: 0 }, { transform: 'translateY(-50%) rotate(34deg)', opacity: 1, offset: 0.35 }, { transform: 'translateY(-50%) rotate(40deg)', offset: 0.5 }, { transform: 'translateY(-50%) rotate(30deg)', offset: 0.66 }, { transform: 'translateY(-50%) rotate(34deg)' }], { delay: 420, duration: 520, easing: 'ease-out', fill: 'backwards' });
    return f;
  }

  function closeCard(): void {
    const c = card;
    card = null;
    if (!c) return;
    c.style.pointerEvents = 'none';
    if (calmMotion()) c.remove();
    else c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).onfinish = () => c.remove();
  }

  function openCard(c: Challenge): void {
    closeCard();
    const root = el('div', 'ok-group', layers.card);
    card = root;
    root.dataset.testid = 'dare-card';
    el('div', 'ok-scrim', root).dataset.ui = '1';
    const rig = el('div', 'ok-group', root);
    const y = 268;
    ropes(rig, 62, 596, y + 10, 1300);
    const board = el('div', 'ok-da-board ok-oak', rig);
    board.style.cssText = `top:${y}px;height:716px`;
    const head = el('div', 'ok-cloth ok-da-head red', board);
    fitText(el('span', '', head), t('dare.title'), 50, 520);
    unfurl(head, 240, 280);
    face(board, 80, 168);
    const cap = el('div', 'ok-da-t', board);
    cap.style.top = '268px';
    cap.style.color = CREAM_DIM;
    fitText(cap, t('dare.score'), 32, 520);
    const n = el('div', 'ok-da-n', board);
    n.style.cssText = 'top:306px;font-size:124px';
    n.textContent = num(c.score);
    const unit = el('div', 'ok-da-t', board);
    unit.style.top = '436px';
    fitText(unit, t('dare.unit'), 34, 520);
    const rule = el('div', 'ok-da-t', board);
    rule.style.top = '486px';
    rule.style.color = CREAM_DIM;
    fitText(rule, t('dare.rule'), 27, 540);
    const yes = button(board, 298, 596, t('dare.play'), ui.unlock, tap(() => {
      closeCard();
      hooks.start({ seed: c.seed, target: c.score });
    }), { width: 520, height: 104, fontSize: 56 });
    yes.el.dataset.testid = 'dare-play';
    shineLoop(yes.el, 3600, 1300);
    const no = button(rig, CX, y + 716 + 74, t('dare.later'), ui.unlock, tap(closeCard), { width: 360, height: 92, fontSize: 38, variant: 'secondary' });
    no.el.dataset.testid = 'dare-later';
    hang(rig, 0, 420);
    if (!calmMotion()) countTo(n, 0, c.score, 600, (v) => num(Math.round(v)));
    ui.audio.playPreset(SFX.fanfare, { volume: 0.7 });
  }

  async function share(score: number): Promise<void> {
    const run = ui.game.challenge;
    if (!run) return;
    const r = await shareChallenge({ game: 'okcu', mode: DARE_RUN, seed: challengeSeed(run.seed), score }, t('dare.text', { n: score }));
    if (r === 'copied') hooks.notice(t('dare.copied'));
    else if (r === 'unavailable') hooks.notice(t('dare.failed'));
    else if (r === 'shared') ui.game.platform.track('challenge_shared', {});
  }

  function dropHud(): void {
    hud?.root.remove();
    hud = null;
  }

  return {
    get cardOpen() {
      return card !== null;
    },
    get resultShown() {
      return result !== null;
    },
    offer(c) {
      if (c.mode === DARE_RUN) waiting = c;
    },
    reset() {
      result?.remove();
      result = null;
      dropHud();
    },
    update(w, title) {
      if (waiting && title && !card) {
        const c = waiting;
        waiting = null;
        openCard(c);
      }
      const run = ui.game.challenge;
      if (!run || w.phase === 'title' || result) {
        if (hud) dropHud();
        return;
      }
      if (!hud) {
        const root = el('div', 'ok-da-hud', layers.hud);
        root.dataset.testid = 'dare-hud';
        const f = el('div', '', root);
        f.innerHTML = targetSvg(52);
        const n = el('b', '', root);
        n.textContent = '0';
        if (run.target !== null) el('span', '', root).textContent = `/ ${num(run.target)}`;
        hud = { root, n, shown: 0, won: false };
      }
      const kos = w.run.kos;
      if (kos !== hud.shown) {
        hud.shown = kos;
        hud.n.textContent = num(kos);
        pop(hud.root, 1.16, 320);
      }
      if (!hud.won && run.target !== null && kos > run.target) {
        hud.won = true;
        hud.root.classList.add('won');
        ui.audio.playPreset(SFX.stinger, { pitch: 6 });
        sparkle(hud.root, 34, 32, { n: 12, reach: 150, ring: 90 });
      }
    },
    finish(w) {
      const run = ui.game.challenge;
      if (!run) return;
      result?.remove();
      dropHud();
      const kos = w.run.kos;
      const target = run.target;
      const won = target !== null && kos > target;
      const calm = calmMotion();
      const root = el('div', 'ok-group', layers.result);
      result = root;
      root.dataset.testid = 'dare-result';
      const scrim = el('div', 'ok-scrim', root);
      scrim.dataset.ui = '1';
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
      const rig = el('div', 'ok-group', root);
      const y = 150;
      const H = target === null ? 560 : 668;
      ropes(rig, 62, 596, y + 10, 1300);
      const board = el('div', 'ok-da-board ok-oak', rig);
      board.style.cssText = `top:${y}px;height:${H}px`;
      const head = el('div', `ok-cloth ok-da-head${won ? ' red' : ''}`, board);
      fitText(el('span', '', head), target === null ? t('dare.done') : won ? t('dare.beaten') : kos === target ? t('dare.tie') : t('dare.short'), 56, 520);
      unfurl(head, 240, 280);
      const fc = face(board, 82, 178);
      const n = el('div', 'ok-da-n', board);
      n.style.cssText = 'top:272px;font-size:140px';
      n.dataset.testid = 'dare-score';
      n.textContent = num(kos);
      const unit = el('div', 'ok-da-t', board);
      unit.style.top = '420px';
      fitText(unit, t('dare.unit'), 36, 520);
      const say = el('div', 'ok-da-t', board);
      say.dataset.testid = 'dare-says';
      if (target === null) {
        say.style.top = '482px';
        fitText(say, t('dare.sendSub'), 28, 536);
        say.style.color = CREAM_DIM;
      } else {
        // the run against the target on one rail: the gold is this run, the mark is the score to beat
        const bar = el('div', 'ok-da-bar', board);
        bar.style.top = '492px';
        const W = 500;
        const full = Math.max(1, kos, target);
        const fill = el('i', '', bar);
        fill.style.width = `${Math.max(12, (W * kos) / full)}px`;
        growBar(fill, 0.02, 420, 800);
        const at = 4 + (W * target) / full;
        el('b', '', bar).style.left = `${at}px`;
        const mark = el('em', '', bar);
        mark.textContent = t('dare.hud', { n: num(target) });
        // (centred on the mark, but never off the rail)
        const mw = mark.offsetWidth;
        mark.style.left = `${Math.max(0, Math.min(W + 8 - mw, at - mw / 2))}px`;
        say.style.top = '592px';
        fitText(say, won ? t('dare.by', { n: num(kos - target) }) : kos === target ? t('dare.tieSub') : t('dare.missing', { n: num(target - kos) }), 36, 540);
        say.style.color = GOLD_TEXT;
      }
      hang(rig, 0, 420);
      countTo(n, 0, kos, Math.min(900, 250 + kos * 40), (v) => num(Math.round(v)));

      // what comes next: send it on (a score of its own, or the target beaten), or try again
      const send = kos > 0;
      const first = send && (target === null || won);
      const sendIt = tap(() => void share(kos));
      const by = y + H + 88;
      const main = first ? button(root, CX, by, t('dare.share'), ui.unlock, sendIt, { width: 596, height: 116, fontSize: 52 }) : button(root, CX, by, t('core.replay'), ui.unlock, tap(hooks.replay), { width: 596, height: 116, fontSize: 52 });
      main.el.dataset.testid = first ? 'dare-share' : 'dare-replay';
      shineLoop(main.el, 3600, 1500);
      const btns = [main];
      const second = first ? button(root, CX - 152, by + 132, t('core.replay'), ui.unlock, tap(hooks.replay), { width: 292, height: 98, fontSize: 40, variant: 'secondary' }) : send ? button(root, CX - 152, by + 132, t('dare.share'), ui.unlock, sendIt, { width: 292, height: 98, fontSize: 40, variant: 'secondary' }) : null;
      if (second) {
        second.el.dataset.testid = first ? 'dare-replay' : 'dare-share';
        btns.push(second);
      }
      const home = button(root, second ? CX + 152 : CX, by + 132, t('duel.menu'), ui.unlock, tap(hooks.home), { width: 292, height: 98, fontSize: 40, variant: 'secondary' });
      home.el.dataset.testid = 'dare-home';
      btns.push(home);
      ui.audio.play(won || target === null ? 'win' : 'lose');
      if (calm) return;
      btns.forEach((b, i) => b.el.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay: 260 + i * 60, duration: 260, easing: EASE.backOut, fill: 'backwards' }));
      if (won) {
        window.setTimeout(() => {
          if (result !== root) return;
          sunburst(board, 298, 170, 480, PALETTE.gold, 2400, fc);
          confetti(root, CX, y + 60, 620, 34);
        }, 700);
      }
    },
  };
}
