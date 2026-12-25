import './fonts/fonts.css';
import { createGame } from '@oyun/core';
import meta from '../oyun.config.json';
import { sparkSkin } from './render/material';
import { listenForDares } from './dares';
import { GameScene } from './scenes/GameScene';
import { SCENES } from './scenes/keys';
import { LevelsScene } from './scenes/LevelsScene';
import { QuestsScene } from './scenes/QuestsScene';
import { RanksScene } from './scenes/RanksScene';
import { SkinsScene } from './scenes/SkinsScene';
import { VersusScene } from './scenes/VersusScene';
import { STRINGS } from './strings';
import { HEAT, PALETTE, TEXTURES } from './textures';

listenForDares();

void createGame({
  id: meta.id,
  title: meta.title,
  orientation: meta.orientation === 'landscape' ? 'landscape' : 'portrait',
  strings: STRINGS,
  textures: TEXTURES,
  // The game scene is also the title screen: the logo sits over the live shaft and the first
  // press starts the run in the same frame. Quit from the pause menu lands on that title.
  scenes: [GameScene, LevelsScene, SkinsScene, RanksScene, QuestsScene, VersusScene],
  start: SCENES.game,
  menu: SCENES.game,
  theme: {
    fontFamily: '"Barlow Semi Condensed", system-ui, sans-serif',
    displayFamily: '"Shrikhand", serif',
    fontScale: 1.08,
    skin: sparkSkin,
    radius: 9,
    depth: 9,
    colors: {
      background: HEAT.night,
      surface: HEAT.sheet,
      primary: HEAT.ember,
      primaryText: HEAT.char,
      secondary: HEAT.paper,
      secondaryText: HEAT.text,
      accent: PALETTE.gold,
      danger: PALETTE.danger,
      text: HEAT.text,
      textDim: HEAT.ash,
      shadow: 0x0c0216,
      line: HEAT.brass,
      success: PALETTE.gold,
    },
  },
}).catch((error: unknown) => {
  console.error('[oyun] boot failed', error);
});
