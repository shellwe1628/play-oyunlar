/**
 * The menu's icons: solid heraldic shapes in `currentColor` (cut out of the board, gilded or inked by
 * CSS). Every icon is a 24 × 24 box; `svgIcon` scales it.
 */
export type IconName = 'home' | 'shop' | 'weapons' | 'ranks' | 'events' | 'chest' | 'globe' | 'bolt' | 'lock' | 'check' | 'star' | 'swords' | 'crown' | 'fire' | 'left' | 'right' | 'cross';

const line = (d: string, w = 2.2): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const PATHS: Record<IconName, string> = {
  // the archers' pavilion with its pennon
  home: '<path d="M11.2 1h1.6l4.7 1.7-4.7 1.7v1.4c1.6 2.7 4.7 4.7 8.7 5.7v1.9a1.6 1.6 0 0 1-3.1.5 1.6 1.6 0 0 1-3.1 0 1.7 1.7 0 0 1-3.3 0 1.7 1.7 0 0 1-3.3 0 1.6 1.6 0 0 1-3.1 0 1.6 1.6 0 0 1-3.1-.5v-1.9c4-1 7.1-3 8.7-5.7z"/><path d="M4.6 16.2c.9.3 1.7.2 2.4-.3.9.6 2.1.6 3 0L7.6 22.5H4.6zM19.4 16.2c-.9.3-1.7.2-2.4-.3-.9.6-2.1.6-3 0l2.4 6.6h3z"/>',
  // a purse tied at the neck, a coin showing on it
  shop: '<path fill-rule="evenodd" d="M7.2 1.8c1.5.9 2.7.2 4.8.2s3.3.7 4.8-.2l.6 1.3-2 3.7H8.6l-2-3.7zM8 8.3h8c3.3 2.3 5.2 5.6 5.2 8.9 0 3.7-3 5.3-9.2 5.3s-9.2-1.6-9.2-5.3c0-3.3 1.9-6.6 5.2-8.9zm4 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 1.7a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z"/>',
  // a drawn bow with the arrow on the string
  weapons: `${line('M8 2.5c7.3.6 12.9 6.2 13.5 13.5', 2.8)}${line('M8 2.5 5.7 18.3 21.5 16', 1.1)}${line('M3.5 20.5 16 8', 2)}<path d="m19.5 4.5-1.2 6-4.8-4.8z"/><path d="M1.5 19.8 5 16.3l2.7 2.7-3.5 3.5-.6-2.1z"/>`,
  // a shield with two chevrons
  ranks: '<path fill-rule="evenodd" d="M12 1.5c2.7 1.3 5.7 1.9 9 1.9v7.3c0 5.5-3.2 9.6-9 12-5.8-2.4-9-6.5-9-12V3.4c3.3 0 6.3-.6 9-1.9zM12 6 6.5 10.2v3L12 9l5.5 4.2v-3zm0 5.7-5.5 4.2c.4.9 1 1.8 1.7 2.6L12 15.6l3.8 2.9c.7-.8 1.3-1.7 1.7-2.6z"/>',
  // a hanging banner with a star
  events: '<path d="M2.5 1.5h19a1.3 1.3 0 0 1 0 2.6h-19a1.3 1.3 0 0 1 0-2.6z"/><path fill-rule="evenodd" d="M4.5 5.3h15v17.2L12 18.3l-7.5 4.2zM12 6.8l-1.3 2.9-3.2.4 2.3 2.1-.6 3.1 2.8-1.5 2.8 1.5-.6-3.1 2.3-2.1-3.2-.4z"/>',
  // a treasure chest with its lock
  chest: '<path d="M7 3.5h10a5 5 0 0 1 5 5v2.3h-6.8V10a1 1 0 0 0-1-1H9.8a1 1 0 0 0-1 1v.8H2V8.5a5 5 0 0 1 5-5z"/><path d="M2 12.5h6.8v1.9a1 1 0 0 0 1 1h4.4a1 1 0 0 0 1-1v-1.9H22v7a1.3 1.3 0 0 1-1.3 1.3H3.3A1.3 1.3 0 0 1 2 19.5z"/><path d="M10.5 10.5h3v3.3h-3z"/>',
  // the globe: the world ranking
  globe: `<path fill-rule="evenodd" d="M12 1.5a10.5 10.5 0 1 1 0 21 10.5 10.5 0 0 1 0-21zm0 2.2c-1.5 1.3-2.5 3.6-2.8 6.3h5.6c-.3-2.7-1.3-5-2.8-6.3zM8.7 4.3A8.4 8.4 0 0 0 4 10h3.1c.2-2.2.8-4.2 1.6-5.7zm6.6 0c.8 1.5 1.4 3.5 1.6 5.7H20a8.4 8.4 0 0 0-4.7-5.7zM3.7 12c0 .7.1 1.3.2 2H7a22 22 0 0 1 0-2zm5.4 0a20 20 0 0 0 .1 2h5.6a20 20 0 0 0 .1-2zm7.9 0a22 22 0 0 1 0 2h3.1c.1-.7.2-1.3.2-2zM4.6 16a8.4 8.4 0 0 0 4.1 3.7c-.7-1-1.2-2.3-1.5-3.7zm4.9 0c.5 2 1.4 3.5 2.5 4.3 1.1-.8 2-2.3 2.5-4.3zm7.3 0c-.3 1.4-.8 2.7-1.5 3.7a8.4 8.4 0 0 0 4.1-3.7z"/>`,
  // the power bolt
  bolt: '<path d="M14.5 1 4.5 13.5h6L8.5 23l11-13.5H13z"/>',
  lock: '<path fill-rule="evenodd" d="M12 1.5a5.7 5.7 0 0 1 5.7 5.7V10H20v12.5H4V10h2.3V7.2A5.7 5.7 0 0 1 12 1.5zm0 2.8a2.9 2.9 0 0 0-2.9 2.9V10h5.8V7.2A2.9 2.9 0 0 0 12 4.3zm0 8.7a2 2 0 0 0-1.1 3.7V19.5h2.2v-2.8A2 2 0 0 0 12 13z"/>',
  check: line('M4 12.8 9.6 18.5 20.5 6', 4),
  star: '<path d="m12 1.5 3.2 7 7.6.9-5.6 5.2 1.5 7.5L12 18.4l-6.7 3.7 1.5-7.5L1.2 9.4l7.6-.9z"/>',
  // crossed swords: the plain fight
  swords: `${line('M4 3.5 17 16.5M20 3.5 7 16.5', 2.7)}${line('M14 19.5l5.5-5.5M10 19.5 4.5 14M17 17l3.5 3.5M7 17l-3.5 3.5', 2.5)}`,
  crown: '<path d="M2 6.5l5 4.3L12 3l5 7.8 5-4.3-2 11H4zM4 19h16v2.8H4z"/>',
  // a camp fire on two logs
  fire: `<path fill-rule="evenodd" d="M12.5 1c.6 3.6 5.7 5.7 5.7 10.7A6.2 6.2 0 0 1 12 17.8a6.2 6.2 0 0 1-6.2-6.1c0-2.4 1.2-4 2.4-5.5.3 1.3.9 2 1.7 2.4C9.6 5.8 10.6 2.9 12.5 1zM12 11c-1.5 1.3-2.3 2.1-2.3 3.3a2.3 2.3 0 0 0 4.6 0c0-1.2-.8-2-2.3-3.3z"/>${line('M3.5 22.3l17-3.3M3.5 19l17 3.3', 2.2)}`,
  left: line('M15.5 4 7.5 12l8 8', 4),
  right: line('M8.5 4l8 8-8 8', 4),
  cross: line('M5.5 5.5l13 13M18.5 5.5l-13 13', 4),
};

/** One icon as an inline SVG string, `size` px wide, in the element's `color`. */
export function svgIcon(name: IconName, size: number): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="display:block;flex:none">${PATHS[name]}</svg>`;
}
