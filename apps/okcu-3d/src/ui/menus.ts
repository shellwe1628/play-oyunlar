/**
 * The two boards that come down over everything: the pause menu and the rank-up ceremony. (The
 * ranks themselves are a tab of the main menu, ranks.ts.)
 *
 * The 3D build plays 'hard', where the forge is retired (weapons level up instead) and the four
 * permanent upgrades live on the Weapons tab's archer card (weapons.ts); so there is no forge
 * screen here. The shop (offers, chests, looks) is the main menu's Shop tab (shop.ts).
 */
import { drawBadge } from '@okcu/scenes/gear';
import { SFX } from '@okcu/sfx';
import { PALETTE } from '@okcu/textures';
import { RANKS } from '@sim/progress';
import { button, calmMotion, EASE, el, fitText, iconCanvas, roundButton, type RoundIcon } from './dom';
import { confetti, hang, sunburst, sway, unfurl } from './juice';
import { injectKit, ropes, targetSvg } from './kit';
import { CARVED, CREAM, GOLD_TEXT, LEAF_TEXT } from './theme';
import type { Ui } from './screens';

const CX = 360;
const CY = 640;

export interface Menus {
  readonly pauseOpen: boolean;
  readonly ceremonyOpen: boolean;
  openPause(): void;
  closePause(): void;
  rankUp(rank: number): void;
  closeAll(): void;
}

export interface MenuHooks {
  /** the pause menu's buttons (the HUD banks first) */
  resume: () => void;
  quit: () => void;
  restart: () => void;
}

export function createMenus(ui: Ui, parent: HTMLElement, hooks: MenuHooks): Menus {
  injectKit();
  const t = ui.t;
  let pause: HTMLElement | null = null;
  let ceremony: { root: HTMLElement; timer: number } | null = null;

  // ---------------------------------------------------------------- pause

  function openPause(): void {
    if (pause) return;
    const root = el('div', 'ok-group', parent);
    pause = root;
    el('div', 'ok-scrim', root).dataset.ui = '1';
    const rig = el('div', 'ok-group', root);
    const x = CX - 270;
    const y = CY - 280;
    ropes(rig, x, 540, y + 8, 1400);
    const board = el('div', 'ok-panel ok-oak', rig);
    board.style.cssText = `left:${x}px;top:${y}px;width:540px;height:560px`;
    const title = el('div', '', rig);
    title.style.cssText = `position:absolute;left:${x}px;top:${y + 40}px;width:540px;text-align:center;line-height:1;color:${GOLD_TEXT};${CARVED}`;
    fitText(title, t('core.paused'), 62, 460);
    button(rig, CX, y + 184, t('core.resume'), ui.unlock, () => {
      ui.audio.play('tap');
      hooks.resume();
    });
    button(rig, CX, y + 316, t('core.quit'), ui.unlock, () => {
      ui.audio.play('tap');
      hooks.quit();
    }, { variant: 'secondary' });
    // sound (as in core), vibration, and a fresh start of the same kind of run
    const round = (at: number, icon: RoundIcon, fn: () => void): { el: HTMLElement; setIcon(icon: RoundIcon): void } => roundButton(rig, CX + at * 124, y + 458, 96, icon, ui.unlock, fn);
    const mute = round(-1, ui.audio.muted ? 'sound-off' : 'sound-on', () => {
      const muted = ui.audio.toggleMute();
      mute.setIcon(muted ? 'sound-off' : 'sound-on');
      if (!muted) ui.audio.play('pop');
    });
    const vib = ui.game.vibration;
    const buzz = round(0, vib.on ? 'vibrate-on' : 'vibrate-off', () => {
      const on = vib.toggle();
      buzz.setIcon(on ? 'vibrate-on' : 'vibrate-off');
      if (on) ui.game.platform.haptic('light');
    });
    buzz.el.dataset.testid = 'pause-vibrate';
    round(1, 'replay', () => {
      ui.audio.play('tap');
      hooks.restart();
    });
    hang(rig, 0, 320);
  }

  function closePause(): void {
    pause?.remove();
    pause = null;
  }

  // ---------------------------------------------------------------- rank-up ceremony

  function closeCeremony(): void {
    const c = ceremony;
    if (!c) return;
    ceremony = null;
    window.clearTimeout(c.timer);
    c.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).onfinish = () => c.root.remove();
  }

  /** The banner comes down, the target swells behind it, the new badge slams into the gold, the name follows. */
  function rankUp(rank: number): void {
    closeCeremony();
    const root = el('div', 'ok-group', parent);
    const scrim = el('div', 'ok-scrim', root);
    scrim.dataset.ui = '1';
    scrim.addEventListener('pointerdown', (e) => e.stopPropagation());
    scrim.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      closeCeremony();
    });
    const calm = calmMotion();
    const cy = CY - 70;
    sunburst(root, CX, cy, 1100, PALETTE.gold, 3200);
    const banner = el('div', 'ok-cloth', root);
    banner.style.cssText = `position:absolute;left:${CX - 240}px;top:${cy - 400}px;width:480px;height:760px;clip-path:polygon(0 0,100% 0,100% 100%,50% 88%,0 100%);pointer-events:none`;
    unfurl(banner, 0, 420);
    sway(banner, 5200, 0.5);
    const title = el('div', '', root);
    title.style.cssText = `position:absolute;left:0;top:${cy - 352}px;width:720px;text-align:center;line-height:1;pointer-events:none;${LEAF_TEXT}`;
    fitText(title, t('rankup.title'), 76, 410);
    const face = el('div', '', root);
    face.style.cssText = `position:absolute;left:${CX - 170}px;top:${cy - 220}px;pointer-events:none`;
    face.innerHTML = targetSvg(340);
    const badge = iconCanvas(root, 280, 290, (g) => drawBadge(g.phaser, 140, 145, 104, rank, 0));
    badge.style.cssText += `;position:absolute;left:${CX - 140}px;top:${cy - 195}px;pointer-events:none`;
    const name = el('div', '', root);
    name.style.cssText = `position:absolute;left:0;top:${cy + 152}px;width:720px;text-align:center;line-height:1.1;color:${CREAM};pointer-events:none;${CARVED}`;
    fitText(name, t(`rank.${RANKS[rank]!.id}`), 60, 400);
    if (!calm) {
      title.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 260, duration: 200, fill: 'backwards' });
      face.animate([{ transform: 'scale(0.3)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { delay: 240, duration: 280, easing: EASE.backOut, fill: 'backwards' });
      badge.animate([{ transform: 'scale(2.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { delay: 560, duration: 220, easing: EASE.cubicIn, fill: 'backwards' }).onfinish = () => {
        if (!root.isConnected) return;
        ui.stage.shake(0.5);
        face.animate([{ transform: 'scale(0.94)' }, { transform: 'scale(1.02)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
        confetti(root, CX, cy - 40, 620, 30);
      };
      name.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { delay: 800, duration: 240, easing: EASE.cubicOut, fill: 'backwards' });
    }
    ui.audio.playPreset(SFX.fanfare);
    ceremony = { root, timer: window.setTimeout(closeCeremony, 3600) };
  }

  return {
    get pauseOpen() {
      return pause !== null;
    },
    get ceremonyOpen() {
      return ceremony !== null;
    },
    openPause,
    closePause,
    rankUp,
    closeAll() {
      closePause();
      closeCeremony();
    },
  };
}
