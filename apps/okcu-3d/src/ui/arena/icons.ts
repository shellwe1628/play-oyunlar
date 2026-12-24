/** The arena's power-ups as painted shields: one silhouette each on its kind's enamel (24 × 24 paths). */
import type { PowerId } from '@sim/arena';

const line = (d: string, w = 2): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shaft = (x0: number, y0: number, x1: number, y1: number): string => line(`M${x0} ${y0} ${x1} ${y1}`, 1.8);

const PATHS: Record<PowerId, string> = {
  // a broad head on a thick shaft
  power: `${line('M3 21 13 11', 3.4)}<path d="M22 2 19.6 13.400 10.600 4.400z"/>${line('M3 15.500 8.500 21', 2.2)}`,
  triple: `${shaft(3, 12, 19, 12)}${shaft(4, 17.5, 18, 21)}${shaft(4, 6.5, 18, 3)}<path d="M23 12l-6-3v6zM22.500 22.200l-5.100-4.100-1.400 5.300zM22.500 1.800l-6.500-1.200 1.400 5.300z"/>`,
  // an arrow and its echo
  again: `${line('M2.500 16 12 6.500', 2.4)}<path d="M15.500 3 14 11 7.500 4.500z"/>${line('M9.500 21.500 18 13', 2.4)}<path d="M21.500 9.500 20 17.500 13.500 11z"/>`,
  bomb: `<circle cx="10.500" cy="14.500" r="7.800"/>${line('M15.500 8.500 17.500 6.500c1-1 2.500-1 3 .5', 2)}<path d="m21 2 .8 1.900 2 .3-1.500 1.300.4 2L21 6.500l-1.700 1 .4-2-1.500-1.300 2-.3z"/><path d="M5.500 14a5 5 0 0 1 4-4.500" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.600" stroke-linecap="round"/>`,
  shield: '<path fill-rule="evenodd" d="M12 1.500c2.700 1.300 5.700 1.900 9 1.900v7.300c0 5.500-3.200 9.600-9 12-5.800-2.400-9-6.500-9-12V3.400c3.300 0 6.300-.6 9-1.900zM12 5v14.600c3.900-1.900 6-4.900 6-8.900V6.200c-2.200-.1-4.100-.5-6-1.200z"/>',
  // wind that dies away
  calm: `${line('M2 8h11a3 3 0 1 0-3-3', 2.3)}${line('M2 13h17.500', 2.3)}${line('M2 18h9', 2.3)}<circle cx="15.500" cy="18" r="1.300"/><circle cx="19.700" cy="18" r="1.300"/>`,
  heal: '<path fill-rule="evenodd" d="M12 21.500C5 16.500 1.800 12.700 1.800 8.400 1.800 5 4.300 2.500 7.400 2.500c1.900 0 3.500.9 4.600 2.500 1.100-1.600 2.700-2.500 4.600-2.500 3.100 0 5.600 2.500 5.600 5.900 0 4.300-3.200 8.100-10.200 13.100zM10.600 7v2.900H7.700v2.800h2.900v2.900h2.800v-2.900h2.900V9.900h-2.900V7z"/>',
  ice: `${line('M12 1.500v21M2.900 6.700l18.200 10.600M2.900 17.300 21.100 6.700', 2)}${line('M9 3.500l3 2.700 3-2.700M9 20.500l3-2.700 3 2.700M3 10.500l3.800-1.300-.8-3.900M21 13.500l-3.800 1.300.8 3.900M3 13.500l3.800 1.300-.8 3.900M21 10.500l-3.800-1.300.8-3.900', 1.500)}`,
  comet: `<path d="m16.500 1.200 1.900 4 4.400.6-3.200 3 .8 4.400-3.900-2.100-3.900 2.100.8-4.400-3.200-3 4.400-.6z"/>${line('M10.500 11 2 19.500M13.500 14 6 21.500M9.500 7.500 3 13', 2)}`,
};

/** What each does to the eye: attack red, help blue and green, ice, and the gold comet. */
export const TINT: Record<PowerId, readonly [string, string]> = {
  power: ['#f0685c', '#a11f31'],
  triple: ['#f0685c', '#a11f31'],
  again: ['#f0685c', '#a11f31'],
  bomb: ['#6d5a86', '#33244c'],
  shield: ['#6d92f0', '#2a4599'],
  calm: ['#6d92f0', '#2a4599'],
  heal: ['#6cc271', '#25682f'],
  ice: ['#8fdcf5', '#2f7fae'],
  comet: ['#ffe07a', '#d58716'],
};

export const powerSvg = (id: PowerId, size: number): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="display:block;flex:none;overflow:visible">${PATHS[id]}</svg>`;

/** The white flag, a speech bubble, a die and a phone on its side. */
export const smallSvg = (name: 'flag' | 'talk' | 'dice' | 'turn', size: number): string => {
  const d = {
    flag: `${line('M5 22V2.500', 2.6)}<path d="M6.500 3.500c5-2.500 7.500 2.500 14 0-1.500 3.500-1.500 6 0 9.500-6.500 2.500-9-2.500-14 0z"/>`,
    talk: '<path fill-rule="evenodd" d="M12 2.500c5.800 0 10.300 3.700 10.300 8.300s-4.500 8.300-10.300 8.300c-1 0-2-.1-2.900-.3L3.800 22l.8-5C2.700 15.500 1.700 13.300 1.700 10.800c0-4.600 4.500-8.300 10.300-8.300zM7.500 9.300a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 0 0 0-3.200zm4.500 0a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 0 0 0-3.200zm4.500 0a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 0 0 0-3.200z"/>',
    dice: '<path fill-rule="evenodd" d="M6 2.500h12A3.500 3.500 0 0 1 21.500 6v12a3.500 3.500 0 0 1-3.500 3.500H6A3.500 3.500 0 0 1 2.500 18V6A3.500 3.500 0 0 1 6 2.500zm1.800 3.300a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm8.400 8.400a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
    turn: `<path fill-rule="evenodd" d="M3 9.500h18a1.500 1.500 0 0 1 1.500 1.500v9a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 20v-9A1.500 1.500 0 0 1 3 9.500zm1.800 2v8h13.400v-8z"/>${line('M6.500 6.500c1.500-3.500 6.500-5 10.500-2', 2)}<path d="m18.800 1 .7 6-5.600-1.700z"/>`,
  }[name];
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="display:block;flex:none">${d}</svg>`;
};
