/**
 * The arena (rules: games/okcu/src/sim/arena.ts, the match: ../../match/match.ts): its page on the
 * duel's board and the match in between. The page has the player's name and costume, and the ways in:
 * a rival from the server's line, a friend's room, or the computer. A build without a match server
 * offers the computer alone and says so. The match itself is played sideways (field.ts).
 */
import { CHALLENGE_BASE, shareLink } from '@oyun/core/pure';
import { openRoom, quickMatch, type Search } from '@oyun/core/line';
import { keepCard, myCard, playerName, rollCard, rollName } from '@oyun/core/names';
import { NET, readCode, type Card, type ErrCode, type Seat } from '@oyun/core/net';
import { SFX } from '@okcu/sfx';
import { BOTS, newArena, type ArenaState } from '@sim/arena';
import { arenaPush } from '@sim/arenaplay';
import { arenaPaid, finishArena, type DuelOptions } from '@sim/duel';
import type { GameEvent, World } from '@sim/world';
import { DEV_ARENA, DEV_TEST_RUN } from '../../dev';
import { cpuMatch, netMatch, type Match, type MatchHooks } from '../../match/match';
import { CARD_KEY, PLACE } from '../../match/place';
import { WARDROBE } from '../../view/archers/rivals';
import { button, calmMotion, EASE, el, fitText, pressable, type ButtonHandle } from '../dom';
import { svgIcon } from '../icons';
import { pop, popIn, shineLoop } from '../juice';
import { todayKey } from '../save';
import type { Ui } from '../screens';
import { CARVED, CREAM, CREAM_DIM, GOLD_BG, GOLD_TEXT, ON_GOLD, SLOT_BG, SLOT_SHADOW } from '../theme';
import { createField } from './field';
import { smallSvg } from './icons';

const STYLE = `
.ok-a-body{position:absolute;left:32px;top:116px;width:600px;height:414px}
.ok-a-me{position:absolute;left:0;top:0;width:600px;height:96px;border-radius:14px;display:flex;align-items:center;background:${SLOT_BG};box-shadow:${SLOT_SHADOW}}
.ok-a-me>b{flex:1;text-align:center;line-height:1;white-space:nowrap;font-weight:inherit;color:${GOLD_TEXT};${CARVED}}
.ok-a-me>div{width:74px;height:74px;margin:0 11px;border-radius:14px;display:grid;place-items:center;padding-bottom:3px;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-a-lv{position:absolute;top:0;height:78px;border-radius:14px;display:flex;align-items:center;justify-content:center;padding-bottom:3px;line-height:1;white-space:nowrap;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-a-lv.on{background:${GOLD_BG};color:${ON_GOLD};text-shadow:none}
.ok-a-text{position:absolute;left:0;width:600px;text-align:center;line-height:1.18;color:${CREAM};${CARVED}}
.ok-a-code{position:absolute;left:0;width:600px;display:flex;justify-content:center;gap:12px}
.ok-a-code>i{width:84px;height:96px;border-radius:12px;display:flex;align-items:center;justify-content:center;padding-bottom:4px;font-style:normal;font-size:62px;line-height:1;color:${GOLD_TEXT};background:${SLOT_BG};box-shadow:${SLOT_SHADOW};${CARVED}}
.ok-a-code>i.next{box-shadow:${SLOT_SHADOW},0 0 0 4px ${GOLD_TEXT}}
.ok-a-keys{position:absolute;left:0;width:600px;display:grid;grid-template-columns:repeat(8,1fr);gap:7px}
.ok-a-keys>div{height:64px;border-radius:10px;display:flex;align-items:center;justify-content:center;padding-bottom:3px;font-size:36px;line-height:1;pointer-events:auto;cursor:pointer;touch-action:none}
.ok-a-hunt{position:absolute;left:225px;top:112px;width:150px;height:150px;border-radius:50%;background:${SLOT_BG};box-shadow:${SLOT_SHADOW};display:grid;place-items:center;font-size:58px;line-height:1;${CARVED}}
.ok-a-hunt>i{position:absolute;inset:-9px;border-radius:50%;background:conic-gradient(${GOLD_TEXT} 0 70deg,transparent 70deg);-webkit-mask:radial-gradient(circle,transparent 74px,#000 75px);mask:radial-gradient(circle,transparent 74px,#000 75px);animation:okaHunt 1.3s linear infinite}
@keyframes okaHunt{to{transform:rotate(1turn)}}
`;

/** what beating the computer (by its skill) or somebody online pays, for the day's paid wins */
const PRIZE = [10, 20, 35, 50] as const;
const PRIZE_NET = 60;
/** s without a rival before the computer is offered */
const PATIENCE = 12;

type Panel = 'home' | 'cpu' | 'hunt' | 'room' | 'code' | 'join';

export interface ArenaUi {
  /** the duel page's third tab: what stands on the board under the tabs */
  lobby(board: HTMLElement): void;
  /** that page was left */
  leaveLobby(): void;
  /** the options that open the page */
  page(): DuelOptions;
  /** a new world is on stage (any world) */
  reset(w: World): void;
  event(w: World, e: GameEvent): void;
  update(w: World, real: number): void;
  finish(w: World): void;
  /** the match on stage, for the dev hook */
  readonly match: Match | null;
}

export function createArenaUi(ui: Ui, hooks: { open(o: DuelOptions): void; home(): void }): ArenaUi {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const { t, audio, game } = ui;
  const tr = document.documentElement.lang === 'tr';
  const tap = (fn: () => void) => (): void => {
    audio.play('tap');
    fn();
  };

  let card: Card = myCard(CARD_KEY);
  let match: Match | null = null;
  let kind: 'cpu' | 'quick' | 'friend' = 'cpu';
  let level = 0;
  let resultUp = false;
  let search: Search | null = null;
  let huntAt = 0;
  let roomCode = '';
  let typed = '';
  let panel: Panel = 'home';
  /** a line of news on the page: why the last try came to nothing */
  let news = '';
  let body: HTMLElement | null = null;
  let live: { secs: HTMLElement; slow: HTMLElement; cpu: ButtonHandle } | null = null;
  let looks: [number, number] = [card.look, 1];
  const ground = newArena(20_26);

  const field = createField(ui, {
    shoot: (a) => match?.send(a),
    giveUp: () => match?.leave(),
    word: (i) => match?.emote(i),
  });

  const page = (): DuelOptions => ({ kind: 'arena', lobby: true, arena: { s: ground, me: 0, lobby: true, looks: [card.look, (card.look + 1) % WARDROBE] } });

  // ---------------------------------------------------------------- the match

  const names = (): [string, string] => {
    const mine = playerName(card, tr);
    const theirs = match?.foe ? playerName(match.foe, tr) : '';
    return match?.me === 1 ? [theirs, mine] : [mine, theirs];
  };
  const onMatch: MatchHooks = {
    reset(s: ArenaState, me: Seat, quick: boolean) {
      const foe = match?.foe?.look ?? 1;
      looks = me === 0 ? [card.look, foe] : [foe, card.look];
      resultUp = false;
      hooks.open({ kind: 'arena', arena: { s, me, quick, looks } });
    },
    turn(a) {
      arenaPush(game.w, a);
    },
    left(seat) {
      const p = game.w.duel?.arena;
      if (!p || p.lobby || p.s.winner >= 0) return;
      // (turns still to be shown do not matter any more)
      p.queue.length = 0;
      p.s.winner = seat === 0 ? 1 : 0;
      p.s.cause = 'left';
    },
    change: () => syncResult(),
    emote(seat, e) {
      if (match && seat !== match.me && game.w.duel?.arena && !game.w.duel.arena.lobby) field.bubble(game.w, seat, e);
    },
    failed(code) {
      const was = match;
      match = null;
      const text = t(`arena.err.${code}`);
      if (onField()) {
        // (a finished match keeps its result: only the rematch is gone)
        if (resultUp) return field.rematch(text, false);
        field.broken(text, t('arena.back'), toPage);
        return;
      }
      news = text;
      show(panel === 'join' && was ? 'code' : 'home');
    },
  };
  const onField = (): boolean => game.w.duel?.arena != null && !game.w.duel.arena.lobby;

  function toPage(): void {
    quit();
    panel = 'home';
    news = '';
    hooks.open(page());
  }
  /** everything that is under way ends here */
  function quit(): void {
    search?.cancel();
    search = null;
    match?.leave();
    match = null;
  }
  function vsComputer(lv: number): void {
    quit();
    kind = 'cpu';
    level = lv;
    match = cpuMatch(lv, rollCard(), onMatch);
  }
  function hunt(): void {
    quit();
    news = '';
    kind = 'quick';
    huntAt = performance.now();
    search = quickMatch(PLACE, card, {
      found(room, key) {
        search = null;
        audio.playPreset(SFX.ready);
        match = netMatch(room, card, onMatch, key);
      },
      failed(code: ErrCode | 'line') {
        search = null;
        news = t(`arena.err.${code}`);
        if (onField()) toPageWith(news);
        else show('home');
      },
    });
  }
  function toPageWith(text: string): void {
    toPage();
    news = text;
    if (body) show('home');
  }
  function enter(code: string): void {
    quit();
    news = '';
    kind = 'friend';
    match = netMatch(code, card, onMatch);
  }
  async function makeRoom(): Promise<void> {
    quit();
    news = '';
    roomCode = '';
    show('room');
    const code = await openRoom(PLACE);
    if (panel !== 'room' || match || !body) return;
    if (!code) {
      news = t('arena.err.line');
      return show('home');
    }
    roomCode = code;
    enter(code);
    show('room');
  }

  // ---------------------------------------------------------------- the page

  function show(p: Panel): void {
    panel = p;
    live = null;
    if (!body) return;
    const host = body;
    host.textContent = '';
    const g = el('div', '', host);
    g.style.cssText = 'position:absolute;inset:0';
    g.dataset.testid = `arena-${p}`;
    PANELS[p](g);
    if (!calmMotion()) g.animate([{ transform: 'translateX(28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: EASE.cubicOut });
  }
  const text = (g: HTMLElement, y: number, s: string, size = 29, color = CREAM): HTMLElement => {
    const e = el('div', 'ok-a-text', g);
    e.style.top = `${y}px`;
    e.style.color = color;
    fitText(e, s, size, 590);
    return e;
  };
  const btn = (g: HTMLElement, x: number, y: number, label: string, fn: () => void, id: string, o: { width?: number; height?: number; gold?: boolean; size?: number } = {}): ButtonHandle => {
    const b = button(g, x, y, label, ui.unlock, tap(fn), { width: o.width ?? 600, height: o.height ?? 100, fontSize: o.size ?? 44, variant: o.gold ? 'primary' : 'secondary' });
    b.el.dataset.testid = id;
    return b;
  };

  function me(g: HTMLElement): void {
    const r = el('div', 'ok-a-me', g);
    const cell = (html: string, id: string, fn: () => void): void => {
      const e = el('div', 'ok-face', r);
      e.innerHTML = html;
      e.dataset.testid = id;
      pressable(e, () => true, ui.unlock, tap(fn));
    };
    const dress = (d: number) => (): void => {
      card = { ...card, look: (card.look + d + WARDROBE) % WARDROBE };
      keepCard(CARD_KEY, card);
      hooks.open(page());
    };
    cell(svgIcon('left', 38), 'arena-look-prev', dress(-1));
    const n = el('b', '', r);
    fitText(n, playerName(card, tr), 40, 270);
    n.title = t('arena.name');
    n.dataset.testid = 'arena-name';
    cell(smallSvg('dice', 40), 'arena-dice', () => {
      card = { ...card, name: rollName() };
      keepCard(CARD_KEY, card);
      fitText(n, playerName(card, tr), 40, 270);
      pop(n, 1.15, 300);
    });
    cell(svgIcon('right', 38), 'arena-look-next', dress(1));
  }

  function levels(g: HTMLElement, y: number): void {
    const w = (600 - 3 * 12) / BOTS.length;
    const cells = BOTS.map((_, i) => {
      const e = el('div', `ok-face ok-a-lv${i === level ? ' on' : ''}`, g);
      e.style.cssText = `left:${i * (w + 12)}px;top:${y}px;width:${w}px`;
      fitText(el('span', '', e), t(`arena.level.${i}`), 32, w - 26);
      e.dataset.testid = `arena-level-${i}`;
      pressable(e, () => i !== level, ui.unlock, tap(() => {
        level = i;
        cells.forEach((c, j) => c.classList.toggle('on', j === i));
      }));
      return e;
    });
    popIn(cells, 60, 40);
  }

  const PANELS: Record<Panel, (g: HTMLElement) => void> = {
    home(g) {
      me(g);
      const wins = game.save.data.arsenal.duel.arena;
      text(g, 112, news || (wins > 0 ? t('arena.wins', { n: wins }) : t('arena.how')), 28, news ? GOLD_TEXT : CREAM_DIM).dataset.testid = 'arena-news';
      if (!PLACE.server) {
        levels(g, 172);
        const b = btn(g, 300, 340, t('arena.start'), () => vsComputer(level), 'arena-start', { gold: true, height: 112, size: 58 });
        shineLoop(b.el, 3800, 1200);
        return;
      }
      const b = btn(g, 300, 222, t('arena.find'), () => {
        show('hunt');
        hunt();
      }, 'arena-find', { gold: true, height: 112, size: 54 });
      shineLoop(b.el, 3800, 1200);
      btn(g, 147, 354, t('arena.friend'), () => show('join'), 'arena-friend', { width: 294, size: 38 });
      btn(g, 453, 354, t('arena.cpu'), () => show('cpu'), 'arena-cpu', { width: 294, size: 38 });
    },
    cpu(g) {
      me(g);
      levels(g, 112);
      btn(g, 300, 250, t('arena.start'), () => vsComputer(level), 'arena-start', { gold: true, height: 104, size: 54 });
      btn(g, 300, 362, t('arena.cancel'), () => show('home'), 'arena-back', { width: 330, height: 88, size: 36 });
    },
    hunt(g) {
      text(g, 34, t('arena.searching'), 42);
      const ring = el('div', 'ok-a-hunt', g);
      el('i', '', ring);
      const secs = el('span', '', ring);
      const slow = text(g, 284, t('arena.slow'), 28, CREAM_DIM);
      slow.style.visibility = 'hidden';
      btn(g, 147, 362, t('arena.cancel'), () => {
        quit();
        show('home');
      }, 'arena-cancel', { width: 294, size: 38 });
      const cpu = btn(g, 453, 362, t('arena.cpu'), () => vsComputer(1), 'arena-hunt-cpu', { width: 294, size: 38, gold: true });
      live = { secs, slow, cpu };
    },
    join(g) {
      text(g, 20, news || t('arena.friend'), 38, news ? GOLD_TEXT : CREAM);
      btn(g, 300, 136, t('arena.create'), () => void makeRoom(), 'arena-create', { gold: true, height: 108, size: 50 });
      btn(g, 300, 254, t('arena.join'), () => {
        typed = '';
        news = '';
        show('code');
      }, 'arena-join', { size: 44 });
      btn(g, 300, 362, t('arena.cancel'), () => {
        news = '';
        show('home');
      }, 'arena-back', { width: 330, height: 88, size: 36 });
    },
    room(g) {
      text(g, 22, roomCode ? t('arena.code') : t('arena.connecting'), 36);
      const c = el('div', 'ok-a-code', g);
      c.style.top = '78px';
      c.dataset.testid = 'arena-code';
      c.dataset.code = roomCode;
      for (let i = 0; i < NET.codeLength; i++) el('i', '', c).textContent = roomCode[i] ?? '';
      const hint = text(g, 196, t('arena.codeHint'), 27, CREAM_DIM);
      const send = btn(g, 300, 276, t('arena.share'), () => {
        void shareLink(t('arena.shareText', { c: roomCode }), `${CHALLENGE_BASE}okcu/`).then((r) => {
          if (r === 'copied') fitText(hint, t('arena.copied'), 27, 590);
        });
      }, 'arena-share', { gold: true, height: 100, size: 44 });
      send.setEnabled(roomCode !== '');
      btn(g, 300, 382, t('arena.cancel'), () => {
        quit();
        show('home');
      }, 'arena-cancel', { width: 330, height: 88, size: 36 });
    },
    code(g) {
      const head = text(g, 0, news || t('arena.typeCode'), 28, news ? GOLD_TEXT : CREAM);
      const c = el('div', 'ok-a-code', g);
      c.style.top = '38px';
      c.style.transform = 'scale(.82)';
      c.style.transformOrigin = '0 0';
      const slots = Array.from({ length: NET.codeLength }, () => el('i', '', c));
      const keys = el('div', 'ok-a-keys', g);
      keys.style.top = '126px';
      const sync = (): void => slots.forEach((s, i) => {
        s.textContent = typed[i] ?? '';
        s.classList.toggle('next', i === typed.length);
      });
      const key = (label: string, id: string, fn: () => void): HTMLElement => {
        const k = el('div', 'ok-face', keys);
        k.innerHTML = label;
        k.dataset.testid = `arena-key-${id}`;
        pressable(k, () => match === null, ui.unlock, tap(fn));
        return k;
      };
      for (const ch of NET.alphabet) {
        key(ch, ch, () => {
          if (typed.length >= NET.codeLength) return;
          typed += ch;
          sync();
          const code = readCode(typed);
          if (!code) return;
          fitText(head, t('arena.connecting'), 28, 590);
          panel = 'join';
          enter(code);
        });
      }
      key(svgIcon('left', 34), 'back', () => {
        typed = typed.slice(0, -1);
        sync();
      });
      if (typed.length >= NET.codeLength) typed = '';
      sync();
      const back = el('div', 'ok-face', g);
      back.style.cssText = 'position:absolute;left:200px;top:414px;width:200px;height:0;display:none';
      const x = el('div', 'ok-face', g);
      x.style.cssText = 'position:absolute;right:0;top:34px;width:70px;height:70px;border-radius:14px;display:grid;place-items:center;pointer-events:auto;cursor:pointer;touch-action:none';
      x.innerHTML = svgIcon('cross', 34);
      x.dataset.testid = 'arena-back';
      back.remove();
      pressable(x, () => true, ui.unlock, tap(() => {
        quit();
        news = '';
        show('join');
      }));
    },
  };

  // ---------------------------------------------------------------- the result's rematch line

  function syncResult(): void {
    if (!resultUp) return;
    const m = match;
    if (!m || m.kind === 'cpu') return;
    const mine = m.again[m.me];
    const theirs = m.again[m.me === 0 ? 1 : 0];
    if (m.gone) return field.rematch(t('arena.gone'), false);
    field.rematch(mine ? t('arena.rematchWait') : theirs ? t('arena.rematchAsk') : null, !mine);
  }

  let started = false;
  return {
    get match() {
      return match;
    },
    page,
    lobby(board) {
      body = el('div', 'ok-a-body', board);
      show(panel === 'hunt' && !search ? 'home' : panel === 'cpu' || panel === 'room' ? 'home' : panel);
    },
    leaveLobby() {
      if (!body) return;
      body = null;
      live = null;
      if (!onField()) {
        // another tab, or home: nothing may start behind it
        quit();
        panel = 'home';
        news = '';
      }
    },
    reset(w) {
      const p = w.duel?.arena;
      if (p && !p.lobby) {
        body = null;
        live = null;
        panel = 'home';
        field.open(w, { names: names(), me: p.me === 1 ? 1 : 0, net: match?.kind === 'net' });
        return;
      }
      field.close();
      if (!p && match) quit();
    },
    event(w, e) {
      field.event(w, e);
    },
    update(w, real) {
      // (tools: ?arena=cpu or ?arena=0 … 3 begins at once)
      if (!started) {
        started = true;
        if (DEV_ARENA !== null) return vsComputer(Number(DEV_ARENA) || 0);
      }
      if (live) {
        const s = (performance.now() - huntAt) / 1000;
        const label = String(Math.floor(s));
        if (live.secs.textContent !== label) live.secs.textContent = label;
        if (s > PATIENCE) live.slow.style.visibility = '';
      }
      const p = w.duel?.arena;
      if (!p || p.lobby) return;
      const m = match;
      if (m && !resultUp) {
        if (m.turnUntil !== null) p.clock = Math.max(0, Math.min(p.clock, (m.turnUntil - performance.now()) / 1000));
        const stageWaits = w.phase === 'play' && w.duel!.stage === 'aim' && p.queue.length === 0 && p.s.winner < 0;
        if (stageWaits) m.waiting(real, p.clock);
        const left = Math.max(0, Math.ceil((m.awayUntil - performance.now()) / 1000));
        field.status(!m.up ? t('arena.meAway') : m.awayUntil > 0 && p.s.winner < 0 ? t('arena.away', { n: left }) : null);
      }
      field.update(w, real);
    },
    finish(w) {
      const p = w.duel!.arena!;
      const won = p.s.winner === p.me;
      resultUp = true;
      let coins = 0;
      const prize = kind === 'cpu' ? PRIZE[level]! : PRIZE_NET;
      if (won) {
        if (DEV_TEST_RUN) coins = arenaPaid(game.save.data, todayKey(), prize);
        else {
          game.save.update((d) => {
            coins = finishArena(d, todayKey(), prize);
          });
        }
      }
      // a match somebody walked out of has no rematch
      const can = match !== null && (match.kind === 'cpu' || p.s.cause !== 'left');
      field.result(w, {
        won,
        coins,
        again: can ? () => match?.rematch() : null,
        newFoe: kind === 'quick' ? () => {
          toPage();
          show('hunt');
          hunt();
        } : null,
        page: toPage,
        home: () => {
          quit();
          hooks.home();
        },
      });
      syncResult();
    },
  };
}
