import type { OyunScene } from '@oyun/core';
import { enter, wipeTo } from '../render/menuFx';
import { HEAT } from '../textures';
import { fitText, IconTile, inkText, Purse } from '../ui';
import type { GameStart } from './GameScene';
import { SCENES } from './keys';

export interface MenuHead {
  back: IconTile;
  purse: Purse | null;
}

const toTitle = (scene: OyunScene) => (): void => wipeTo(scene, SCENES.game, { phase: 'title' } satisfies GameStart);

/** The top row every menu shares: back, the screen's name, and the gem purse where gems matter. */
export function menuHead(scene: OyunScene, title: string, gems: number | null, onBack: () => void = toTitle(scene)): MenuHead {
  const L = scene.layout;
  const y = L.top + 64;
  const back = new IconTile(scene, L.left + 62, y, 'ic-back', onBack);
  const purse = gems === null ? null : new Purse(scene, L.right - 26, y, gems);
  const x0 = L.left + 126;
  const x1 = purse ? L.right - 190 : L.right - 126;
  const t = fitText(inkText(scene, x0, y, title, 62, HEAT.text, true).setOrigin(0, 0.5), x1 - x0);
  enter(scene, t, { dx: -40, duration: 260 });
  return { back, purse };
}

/** "2026-12-22" as the player writes it: 22.12.2026 in Turkish, Dec 22, 2026 in English. */
export function localDate(iso: string, lang: string, year = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  if (lang === 'tr') return `${m[3]}.${m[2]}${year ? `.${m[1]}` : ''}`;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1] ?? '';
  return `${month} ${Number(m[3])}${year ? `, ${m[1]}` : ''}`;
}

/** 9.5 → "9,5" in Turkish. */
export const localNumber = (n: number, lang: string): string => (lang === 'tr' ? String(n).replace('.', ',') : String(n));
