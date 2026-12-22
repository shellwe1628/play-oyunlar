/**
 * Numbers and dates the way the player's language writes them: 1.972 and 1,06 in Turkish, 1,972 and
 * 1.06 in English; days as "22 Aralık" / "22 December". The language is the page's (main.ts sets it).
 */
const tag = (): string => (document.documentElement.lang === 'en' ? 'en-GB' : 'tr-TR');

/** A whole number with its thousands marked. */
export function num(n: number): string {
  return Math.round(n).toLocaleString(tag());
}

/** `n` with `digits` decimals, always all of them. */
export function dec(n: number, digits: number): string {
  return n.toLocaleString(tag(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** `n` with at most `digits` decimals (whole numbers stay whole). */
export function upTo(n: number, digits: number): string {
  return n.toLocaleString(tag(), { maximumFractionDigits: digits });
}

/** A calendar key ("2026-12-22") at noon, so no time zone moves it to another day. */
const day = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1, 12);
};

/** "22 Aralık", "22 December". */
export function dayName(key: string): string {
  return day(key).toLocaleDateString(tag(), { day: 'numeric', month: 'long' });
}

/** "22.12" in Turkish, "22 Dec" in English: for narrow columns. */
export function dayShort(key: string): string {
  return tag() === 'tr-TR' ? `${key.slice(8, 10)}.${key.slice(5, 7)}` : day(key).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
