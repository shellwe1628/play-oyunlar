import { button, label, muteButton, panel, vibrateButton, type Button } from '../ui/widgets';
import { STORE_BUILD } from '../store';
import { OyunScene, PAUSE_SCENE } from './OyunScene';

/** Core pause menu, launched over a paused scene by `openPauseMenu()`. Actions: resume, quit. */
export class PauseScene extends OyunScene {
  private from = '';
  private resumeButton!: Button;
  private quitButton!: Button;

  constructor() {
    super(PAUSE_SCENE);
  }

  init(data: { from?: string }): void {
    this.from = data.from ?? '';
  }

  create(): void {
    const { cx, cy, width, height } = this.layout;
    const th = this.oyun.theme.colors;
    this.add.rectangle(0, 0, width, height, th.shadow, 0.72).setOrigin(0).setInteractive();
    // 640 px tall stack fits the 720 px landscape height too: resume, the two switches, then quit.
    const card = panel(this, cx, cy, 580, 640);
    card.add(label(this, 0, -248, this.t('core.paused'), { size: 58, color: th.onSurface, display: true }));
    this.juice.pop(card, 1.06);
    this.resumeButton = button(this, cx, cy - 122, this.t('core.resume'), () => this.resumeGame(), { hotkey: 'ESC', width: 460, height: 124, fontSize: 50 });
    // each switch with its name under it
    const names: [number, string][] = [
      [-110, this.t('core.sound')],
      [110, this.t('core.vibration')],
    ];
    for (const [dx, name] of names) label(this, cx + dx, cy + 98, name, { size: 26, color: th.onSurfaceDim });
    muteButton(this, cx - 110, cy + 22);
    vibrateButton(this, cx + 110, cy + 22);
    this.quitButton = button(this, cx, cy + 218, this.t('core.quit'), () => this.quit(), { variant: 'secondary', width: 460, height: 100, fontSize: 38 });
    this.oyun.platform.gameplayStop();
  }

  protected override testActions(): Record<string, (payload: unknown) => void> {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return { resume: () => this.resumeButton.fire(), quit: () => this.quitButton.fire() };
  }

  protected override testState() {

    if (STORE_BUILD) throw new Error('unreachable'); // store builds: no test hook
    return { from: this.from };
  }

  private resumeGame(): void {
    this.oyun.platform.gameplayStart();
    this.scene.resume(this.from);
    this.scene.stop();
  }

  private quit(): void {
    const menu = this.oyun.info.menu;
    this.scene.stop(this.from);
    this.scene.start(menu);
  }
}

