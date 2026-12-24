import './fonts/fonts.css';
import { createGame } from '@oyun/core';
import meta from '../oyun.config.json';
import { DigScene } from './scenes/DigScene';
import { digSkin } from './art/skin';
import { SCENES } from './scenes/keys';
import { DuelScene } from './scenes/DuelScene';
import { HallScene } from './scenes/HallScene';
import { MapScene } from './scenes/MapScene';
import { MenuScene } from './scenes/MenuScene';
import { MuseumScene } from './scenes/MuseumScene';
import { QuestsScene } from './scenes/QuestsScene';
import { RaceScene } from './scenes/RaceScene';
import { RanksScene } from './scenes/RanksScene';
import { SkillsScene } from './scenes/SkillsScene';
import { VersusScene } from './scenes/VersusScene';
import { STRINGS } from './strings';
import { PALETTE, TEXTURES } from './textures';

void createGame({
  id: meta.id,
  title: meta.title,
  orientation: meta.orientation === 'landscape' ? 'landscape' : 'portrait',
  strings: STRINGS,
  textures: TEXTURES,
  scenes: [MenuScene, DigScene, MuseumScene, RanksScene, MapScene, QuestsScene, SkillsScene, HallScene, DuelScene, VersusScene, RaceScene],
  start: SCENES.menu,
  menu: SCENES.menu,
  theme: {
    fontFamily: '"Sofia Sans Condensed", system-ui, sans-serif',
    displayFamily: '"Alfa Slab One", serif',
    fontScale: 1.12,
    corner: 'cut',
    skin: digSkin(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    radius: 26,
    depth: 9,
    colors: {
      background: PALETTE.night,
      surface: PALETTE.paper,
      primary: PALETTE.yellow,
      primaryText: PALETTE.ink,
      secondary: PALETTE.deep,
      secondaryText: 0xffffff,
      accent: PALETTE.gold,
      text: 0xffffff,
      textDim: PALETTE.mist,
      danger: PALETTE.coral,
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
