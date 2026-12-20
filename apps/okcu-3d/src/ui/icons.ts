/**
 * The menu's line icons (the "night gold" look, theme.ts): one stroke weight, round caps, drawn in
 * `currentColor` so a tab or a button colours its icon by CSS (muted, white, ink on gold).
 * Every icon is a 24 × 24 box; `svgIcon` scales it.
 */
export type IconName = 'home' | 'shop' | 'weapons' | 'ranks' | 'events' | 'chest' | 'globe' | 'bolt';

const PATHS: Record<IconName, string> = {
  // a house with a door
  home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v10.5h13V9"/><path d="M10 19.5v-5.5h4v5.5"/>',
  // a shopping bag with a coin on it
  shop: '<path d="M5 8h14l-1.2 12.5H6.2z"/><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8"/><circle cx="12" cy="14" r="2.6"/>',
  // a drawn bow with an arrow across it
  weapons: '<path d="M6 3.5c7.5 1.6 12.9 7 14.5 14.5"/><path d="M6 3.5 20.5 18" stroke-width="1.2"/><path d="M3.5 20.5 16 8"/><path d="M16 8h-3.6M16 8v3.6"/><path d="M3.5 20.5l1-3 2 2z"/>',
  // a trophy cup
  ranks: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4.5v1.5A3.5 3.5 0 0 0 8 11"/><path d="M17 6h2.5v1.5A3.5 3.5 0 0 1 16 11"/><path d="M12 14v3.5"/><path d="M8.5 20.5h7l-.8-3h-5.4z"/>',
  // a calendar with a star on today
  events: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.5h17"/><path d="M8 3v4M16 3v4"/><path d="m12 12 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5L11 14z"/>',
  // a treasure chest with its lock
  chest: '<path d="M3.5 11h17v8.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/><path d="M3.5 11V9a5 5 0 0 1 5-5h7a5 5 0 0 1 5 5v2"/><rect x="10" y="9.5" width="4" height="5" rx="1"/><path d="M3.5 14.5h6.5M14 14.5h6.5"/>',
  // the globe: the world ranking
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.8 2.6 2.8 14.4 0 17M12 3.5c-2.8 2.6-2.8 14.4 0 17"/>',
  // the power bolt
  bolt: '<path d="M13.5 2.5 5.5 13.5h6l-1 8 8-11h-6z"/>',
};

/** One icon as an inline SVG string, `size` px wide, stroked in the element's `color`. */
export function svgIcon(name: IconName, size: number, stroke = 2.2): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block">${PATHS[name]}</svg>`;
}
