import { VERSUS_STRINGS } from '@oyun/core/table';

/** Texts of the live race: the words every game's race has (@oyun/core/table), and this dig's own. */
const en = {
  ...VERSUS_STRINGS.en,
  'race.menu': '60 seconds, two diggers, same ground',
  'race.find.sub': 'Meet another player over the internet',
  'race.friend.sub': 'A room with a code',
  'race.cpu.sub': 'Four levels',
  'race.host.sub': 'You get a code to send to your friend.',
  'race.join.sub': 'For the code your friend sent you.',
  'race.shareText': 'Dig against me live in Fossil Odds! In the live race, tap “With a friend” and enter my room code: {code}',
  'race.people': 'Against players',
  'race.computer': 'Against the computer',
  'race.record': '{w} won of {n}',
  'race.none': 'No races yet',
  'race.par': 'About {n} points',
  'race.foe': 'Your rival',
  'race.waited': '{n} s',
  'race.where': 'Same blocks for both: {l}',
  'race.behind': 'Your rival is ahead!',
  'race.level': 'All square!',
  'race.by': '{n} points apart',
  'race.finds': 'Your best finds',
  'race.say': 'Say',
  'race.levels': 'Pick a level',
};

const tr: Record<keyof typeof en, string> = {
  ...VERSUS_STRINGS.tr,
  'race.menu': '60 saniye, iki kazıcı, aynı toprak',
  'race.find.sub': 'İnternetten başka bir oyuncuyla eşleş',
  'race.friend.sub': 'Kodla girilen oda',
  'race.cpu.sub': 'Dört zorluk',
  'race.host.sub': 'Arkadaşına göndereceğin bir kod alırsın.',
  'race.join.sub': 'Arkadaşın sana kod gönderdiyse buradan.',
  'race.shareText': 'Fosil Şansı oyununda benimle canlı kazı yarışına gel! Canlı yarışta “Arkadaşınla” düğmesine bas ve oda kodumu gir: {code}',
  'race.people': 'Oyunculara karşı',
  'race.computer': 'Bilgisayara karşı',
  'race.record': '{n} yarış, {w} galibiyet',
  'race.none': 'Henüz yarış yok',
  'race.par': 'Yaklaşık {n} puan',
  'race.foe': 'Rakibin',
  'race.waited': '{n} sn',
  'race.where': 'İkinize de aynı bloklar: {l}',
  'race.behind': 'Rakibin öne geçti!',
  'race.level': 'Puanlar eşit!',
  'race.by': 'Aranızda {n} puan var',
  'race.finds': 'En iyi bulguların',
  'race.say': 'Seslen',
  'race.levels': 'Seviye seç',
};

export const VERSUS_TEXT = { en, tr };
