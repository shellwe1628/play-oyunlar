import { createGame } from '@oyun/core';
import meta from '../oyun.config.json';
import { DigScene } from './scenes/DigScene';
import { SCENES } from './scenes/keys';
import { MapScene } from './scenes/MapScene';
import { MenuScene } from './scenes/MenuScene';
import { MuseumScene } from './scenes/MuseumScene';
import { QuestsScene } from './scenes/QuestsScene';
import { RanksScene } from './scenes/RanksScene';
import { SkillsScene } from './scenes/SkillsScene';
import { STRINGS } from './strings';
import { PALETTE, TEXTURES } from './textures';

void createGame({
  id: meta.id,
  title: meta.title,
  orientation: meta.orientation === 'landscape' ? 'landscape' : 'portrait',
  strings: STRINGS,
  textures: TEXTURES,
  scenes: [MenuScene, DigScene, MuseumScene, RanksScene, MapScene, QuestsScene, SkillsScene],
  start: SCENES.menu,
  menu: SCENES.menu,
  theme: {
    colors: {
      background: PALETTE.night,
      surface: PALETTE.paper,
      primary: PALETTE.coral,
      primaryText: 0xffffff,
      secondary: PALETTE.teal,
      secondaryText: 0xffffff,
      accent: PALETTE.gold,
      text: 0xffffff,
      textDim: PALETTE.mist,
      shadow: PALETTE.shadow,
      onSurface: PALETTE.ink,
      onSurfaceDim: PALETTE.inkSoft,
      line: PALETTE.teal,
      success: PALETTE.mint,
    },
  },
}).catch((error: unknown) => {
  console.error('[oyun] boot failed', error);
});
