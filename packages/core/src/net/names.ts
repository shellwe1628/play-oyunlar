/**
 * Who a player is in an online match: two numbers that pick a name from these lists, and a costume.
 * The other phone gets only the numbers and reads them in its own language, so there is no free text
 * and nothing personal in a match (protocol.ts).
 */
import { NET, readCard, type Card } from './protocol';

const TR: readonly [readonly string[], readonly string[]] = [
  ['Uçan', 'Kıvrak', 'Neşeli', 'Gümüş', 'Çılgın', 'Sessiz', 'Rüzgârlı', 'Dalgın', 'Yaman', 'Keskin', 'Minik', 'Koca', 'Şanslı', 'Uykucu', 'Bulutlu', 'Çevik', 'Altın', 'Tatlı', 'Hızlı', 'Kurnaz', 'Cesur', 'Haylaz', 'Afacan', 'Yıldızlı'],
  ['Şahin', 'Sincap', 'Tilki', 'Serçe', 'Kirpi', 'Baykuş', 'Kaplan', 'Leylek', 'Keçi', 'Ördek', 'Kartal', 'Panda', 'Tavşan', 'Yunus', 'Bıldırcın', 'Porsuk', 'Aslan', 'Kaplumbağa', 'Geyik', 'Pelikan', 'Karga', 'Kunduz', 'Atmaca', 'Kurbağa'],
];
const EN: readonly [readonly string[], readonly string[]] = [
  ['Flying', 'Nimble', 'Jolly', 'Silver', 'Crazy', 'Silent', 'Windy', 'Dreamy', 'Mighty', 'Keen', 'Tiny', 'Big', 'Lucky', 'Sleepy', 'Cloudy', 'Agile', 'Golden', 'Sweet', 'Swift', 'Sly', 'Brave', 'Cheeky', 'Playful', 'Starry'],
  ['Falcon', 'Squirrel', 'Fox', 'Sparrow', 'Hedgehog', 'Owl', 'Tiger', 'Stork', 'Goat', 'Duck', 'Eagle', 'Panda', 'Rabbit', 'Dolphin', 'Quail', 'Badger', 'Lion', 'Turtle', 'Deer', 'Pelican', 'Crow', 'Beaver', 'Hawk', 'Frog'],
];

export const playerName = (c: Card, tr: boolean): string => {
  const [a, b] = tr ? TR : EN;
  return `${a[c.name[0]] ?? a[0]} ${b[c.name[1]] ?? b[0]}`;
};

const dice = (n: number): number => Math.floor(Math.random() * n);
export const rollName = (): [number, number] => [dice(NET.names[0]), dice(NET.names[1])];
export const rollCard = (): Card => ({ name: rollName(), look: dice(NET.looks) });

/** This phone's card in one game (`key`): made once, changed on the online page, kept on the phone only. */
export function myCard(key: string): Card {
  try {
    const c = readCard(JSON.parse(localStorage.getItem(key) ?? 'null'));
    if (c) return c;
  } catch {
    /* no storage, or not ours */
  }
  const c: Card = { name: rollName(), look: 0 };
  keepCard(key, c);
  return c;
}
export function keepCard(key: string, c: Card): void {
  try {
    localStorage.setItem(key, JSON.stringify(c));
  } catch {
    /* it lasts for the session */
  }
}
