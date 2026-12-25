import type Phaser from 'phaser';
/** Visual theme shared by core widgets. Colours are 0xRRGGBB numbers. */
/** Which piece of a widget a skin is asked for. */
export type SkinPart = 'face' | 'side' | 'panel' | 'track';

/**
 * A game's own material. Widgets ask it to paint their plates (once per size and colour; the result
 * is kept as a texture), so buttons can be amber or cardboard instead of flat colour.
 */
export interface Skin {
  /** Paint a w × h piece with its top left at (0, 0). It may paint up to `pad` px outside (shadows). */
  paint(ctx: CanvasRenderingContext2D, w: number, h: number, fill: number, part: SkinPart): void;
  pad: number;
  /** A button went down: throw chips, ring, whatever the material does. (x, y) in screen px. */
  press?(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill: number): void;
  /** Own page change instead of the fade: cover the screen, then call `covered` (keep it under 300 ms). */
  leave?(scene: Phaser.Scene, covered: () => void): void;
  /** The other half, on the new scene: start covered, then open. Input works from the first frame. */
  arrive?(scene: Phaser.Scene): void;
}

export interface Theme {
  /** Own material for plates; null = plain shapes. */
  skin: Skin | null;
  fontFamily: string;
  /** Face for titles, buttons and big numbers (`label(…, { display: true })`); default: fontFamily. */
  displayFamily: string;
  /** Multiplies every text size: a condensed face needs a little more to read the same. */
  fontScale: number;
  /** Shape of buttons, panels and tabs: rounded, or cut like a hewn slab (flat, no outline). */
  corner: 'round' | 'cut';
  colors: {
    /** canvas background */
    background: number;
    /** panels, cards */
    surface: number;
    /** main call-to-action */
    primary: number;
    primaryText: number;
    /** secondary buttons */
    secondary: number;
    secondaryText: number;
    /** highlights, new-best, score pops */
    accent: number;
    danger: number;
    /** text on background */
    text: number;
    textDim: number;
    /** button/panel drop shadow */
    shadow: number;
    /** text on panels, cards and toasts (a light surface on a dark game needs its own) */
    onSurface: number;
    onSurfaceDim: number;
    /** outline of panels, cards and tabs */
    line: number;
    /** done, claimable */
    success: number;
  };
  /** Corner radius for buttons and panels, logical px. */
  radius: number;
  /** Height of the darker lip under buttons and panels, logical px (0 = flat). */
  depth: number;
}

export const DEFAULT_THEME: Theme = {
  fontFamily: '"Nunito", system-ui, sans-serif',
  displayFamily: '"Nunito", system-ui, sans-serif',
  fontScale: 1,
  corner: 'round',
  skin: null,
  colors: {
    background: 0x1b1f3b,
    surface: 0x2b3160,
    primary: 0xffc93c,
    primaryText: 0x2b2118,
    secondary: 0x4b5394,
    secondaryText: 0xffffff,
    accent: 0x3ee0c4,
    danger: 0xff5d73,
    text: 0xffffff,
    textDim: 0xaab0e0,
    shadow: 0x0d1026,
    onSurface: 0xffffff,
    onSurfaceDim: 0xaab0e0,
    line: 0x434b86,
    success: 0x4fd07a,
  },
  radius: 28,
  depth: 10,
};

export type ThemeOverrides = { fontFamily?: string; displayFamily?: string; fontScale?: number; corner?: Theme['corner']; skin?: Skin; radius?: number; depth?: number; colors?: Partial<Theme['colors']> };

export function resolveTheme(o: ThemeOverrides = {}): Theme {
  const c = o.colors ?? {};
  return {
    fontFamily: o.fontFamily ?? DEFAULT_THEME.fontFamily,
    displayFamily: o.displayFamily ?? o.fontFamily ?? DEFAULT_THEME.displayFamily,
    fontScale: o.fontScale ?? DEFAULT_THEME.fontScale,
    corner: o.corner ?? DEFAULT_THEME.corner,
    skin: o.skin ?? null,
    radius: o.radius ?? DEFAULT_THEME.radius,
    depth: o.depth ?? DEFAULT_THEME.depth,
    colors: {
      ...DEFAULT_THEME.colors,
      // a theme that names no text for its panels uses the text it has
      ...(c.text !== undefined ? { onSurface: c.text } : {}),
      ...(c.textDim !== undefined ? { onSurfaceDim: c.textDim } : {}),
      ...(c.surface !== undefined ? { line: shade(c.surface, 0.18) } : {}),
      ...c,
    },
  };
}

/** Mix a colour toward white (amount > 0) or black (amount < 0), -1 … 1. */
export function shade(color: number, amount: number): number {
  const to = amount < 0 ? 0 : 255;
  const k = Math.min(1, Math.abs(amount));
  const ch = (sh: number): number => {
    const v = (color >> sh) & 0xff;
    return Math.round(v + (to - v) * k);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** 0xRRGGBB → '#rrggbb' for Phaser text styles. */
export function cssColor(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}
