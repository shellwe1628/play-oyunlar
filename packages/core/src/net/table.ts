/**
 * The page before a live race, without its looks: my name, looking for a rival, a private room and
 * its code, the computer, and the race that comes of it. A game draws what `Table` says and calls
 * its methods from its buttons; `VERSUS_STRINGS` are the words. Nothing here is Phaser.
 *
 * Without a server address in the build nothing online is offered (`online` false): the page then has
 * the computer only.
 */
import { defineStrings } from '../i18n';
import { shareLink, type ShareResult } from '../challenge';
import { openRoom, quickMatch, type Place, type Search } from './line';
import { keepCard, myCard, rollCard, rollName } from './names';
import { NET, type Card, type ErrCode } from './protocol';
import { RACES, type RaceGame } from './race';
import { cpuRace, netRace, type Race, type RaceBot, type RaceHooks } from './racer';

export type TablePage = 'home' | 'cpu' | 'hunt' | 'friend' | 'room' | 'code' | 'race';

export interface TableOptions {
  game: RaceGame;
  /** "wss://…" or '' */
  server: string;
  /** where the name is kept (localStorage key) */
  cardKey: string;
  /** the computer at a level, 0 … levels - 1 */
  bot(level: number): RaceBot;
  /** what the race tells the game; `failed` and `change` come to the page first */
  race: Omit<RaceHooks, 'failed' | 'change'>;
  /** something on the page changed: draw it again */
  change(): void;
  /** the race broke off under the player's hands: `text` is a VERSUS_STRINGS key */
  broken(text: string): void;
}

export class Table {
  page: TablePage = 'home';
  card: Card;
  /** a VERSUS_STRINGS key: why the last try came to nothing */
  note = '';
  /** the private room's code, '' until the server gave one */
  code = '';
  typed = '';
  race: Race | null = null;
  kind: 'cpu' | 'quick' | 'friend' = 'cpu';
  level = 0;
  readonly online: boolean;
  private search: Search | null = null;
  private since = 0;
  /** a round has begun: from here on a lost line is told by `broken` */
  private running = false;
  private readonly place: Place;
  /** what comes back late from an older try is not listened to */
  private turn = 0;

  constructor(private readonly o: TableOptions) {
    this.card = myCard(o.cardKey);
    this.online = o.server !== '';
    this.place = { server: o.server, game: o.game, version: RACES[o.game].version };
  }

  /** s this phone has been waiting in line */
  get waited(): number {
    return this.page === 'hunt' ? Math.floor((performance.now() - this.since) / 1000) : 0;
  }

  roll(): void {
    this.card = { ...this.card, name: rollName() };
    keepCard(this.o.cardKey, this.card);
    this.o.change();
  }

  /** Any page; whatever was under way ends. */
  go(page: 'home' | 'cpu' | 'friend' | 'code'): void {
    this.stop();
    this.note = '';
    this.typed = '';
    this.show(page);
  }

  cpu(level: number): void {
    this.stop();
    this.kind = 'cpu';
    this.level = level;
    this.race = cpuRace(RACES[this.o.game], rollCard(), this.o.bot(level), this.hooks());
    this.show('race');
  }

  hunt(): void {
    this.stop();
    this.note = '';
    this.kind = 'quick';
    this.since = performance.now();
    this.show('hunt');
    this.search = quickMatch(this.place, this.card, {
      found: (room, key) => {
        this.search = null;
        this.race = netRace(this.place, room, this.card, this.hooks(), key);
      },
      failed: (code) => {
        this.search = null;
        this.fail(code, 'home');
      },
    });
  }

  /** Opens a private room; its code is on the page once the server gave it. */
  async host(): Promise<void> {
    this.stop();
    this.note = '';
    this.code = '';
    this.kind = 'friend';
    this.show('room');
    const turn = this.turn;
    const code = await openRoom(this.place);
    if (turn !== this.turn) return;
    if (!code) return this.fail('line', 'friend');
    this.code = code;
    this.race = netRace(this.place, code, this.card, this.hooks());
    this.o.change();
  }

  share(text: string): Promise<ShareResult> {
    return shareLink(text, '');
  }

  /** A key of the code pad ('<' takes one back); the sixth letter enters the room. */
  type(key: string): void {
    if (this.race || this.page !== 'code') return;
    if (key === '<') this.typed = this.typed.slice(0, -1);
    else if (this.typed.length < NET.codeLength && NET.alphabet.includes(key)) this.typed += key;
    this.note = '';
    if (this.typed.length === NET.codeLength) {
      this.kind = 'friend';
      this.race = netRace(this.place, this.typed, this.card, this.hooks());
    }
    this.o.change();
  }

  /** Ends whatever is under way: a search, a room, a race (which is then lost). */
  stop(): void {
    this.turn += 1;
    this.running = false;
    this.search?.cancel();
    this.search = null;
    this.race?.leave();
    this.race = null;
  }

  private show(page: TablePage): void {
    this.page = page;
    this.o.change();
  }

  private fail(code: ErrCode | 'line', page: TablePage): void {
    this.note = `versus.err.${code}`;
    this.typed = '';
    this.show(page);
  }

  private hooks(): RaceHooks {
    const turn = this.turn;
    const on = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => {
      if (turn === this.turn) f(...a);
    };
    const { race } = this.o;
    return {
      round: on((r) => {
        this.running = true;
        if (this.page !== 'race') this.show('race');
        race.round(r);
      }),
      foe: on(race.foe),
      scored: on(race.scored),
      over: on(race.over),
      emote: on(race.emote),
      change: on(() => this.o.change()),
      failed: on((code) => {
        this.race = null;
        const was = this.running;
        this.running = false;
        if (was) {
          this.note = `versus.err.${code}`;
          this.o.broken(this.note);
        } else this.fail(code, this.page === 'code' ? 'code' : 'home');
      }),
    };
  }
}

export const VERSUS_STRINGS = defineStrings({
  en: {
    'versus.title': 'Live race',
    'versus.find': 'Find a rival',
    'versus.friend': 'With a friend',
    'versus.cpu': 'Computer',
    'versus.start': 'Start!',
    'versus.level.0': 'Easy',
    'versus.level.1': 'Medium',
    'versus.level.2': 'Hard',
    'versus.level.3': 'Master',
    'versus.name': 'Your name in the race',
    'versus.hunt': 'Looking for a rival…',
    'versus.huntSlow': 'Nobody is waiting right now. You can race the computer meanwhile.',
    'versus.cancel': 'Cancel',
    'versus.create': 'Open a room',
    'versus.join': 'Enter a code',
    'versus.code': 'Room code',
    'versus.codeHint': 'The race starts when your friend enters this code.',
    'versus.codeAsk': 'Type your friend’s code',
    'versus.opening': 'Opening the room…',
    'versus.entering': 'Entering the room…',
    'versus.share': 'Send the code',
    'versus.copied': 'Copied',
    'versus.you': 'You',
    'versus.round': 'Round {n}',
    'versus.go': 'Go!',
    'versus.waitFoe': 'Your rival is still racing…',
    'versus.won': 'You win!',
    'versus.lost': 'Not this time',
    'versus.draw': 'A draw!',
    'versus.roundWon': 'The round is yours!',
    'versus.roundLost': 'The round is theirs',
    'versus.roundDraw': 'Nobody takes the round',
    'versus.foeLeft': 'Your rival left the race',
    'versus.youLeft': 'You left the race',
    'versus.dropped': 'Your connection was gone too long',
    'versus.away': 'Your rival lost the connection',
    'versus.lineLost': 'Connection lost, trying again…',
    'versus.rematch': 'Rematch',
    'versus.rematchAsk': 'Your rival wants a rematch!',
    'versus.rematchWait': 'Waiting for your rival…',
    'versus.gone': 'Your rival has left',
    'versus.newFoe': 'New rival',
    'versus.back': 'Back',
    'versus.giveUp': 'Give up',
    'versus.giveUpAsk': 'Give up this race? Your rival wins.',
    'versus.stay': 'Keep racing',
    'versus.word.0': 'Hello!',
    'versus.word.1': 'Nice one!',
    'versus.word.2': 'Oh no!',
    'versus.word.3': 'So close!',
    'versus.word.4': 'Come on!',
    'versus.word.5': 'Good game!',
    'versus.err.old': 'This needs the newest version of the game.',
    'versus.err.full': 'That room is full.',
    'versus.err.none': 'There is no such room.',
    'versus.err.nobody': 'Your rival did not show up.',
    'versus.err.busy': 'It is very crowded. Try again in a moment.',
    'versus.err.bad': 'Something went wrong. Try again.',
    'versus.err.moved': 'This race is open on another screen.',
    'versus.err.line': 'No connection. Check your internet.',
  },
  tr: {
    'versus.title': 'Canlı yarış',
    'versus.find': 'Rakip bul',
    'versus.friend': 'Arkadaşınla',
    'versus.cpu': 'Bilgisayar',
    'versus.start': 'Başla!',
    'versus.level.0': 'Kolay',
    'versus.level.1': 'Orta',
    'versus.level.2': 'Zor',
    'versus.level.3': 'Usta',
    'versus.name': 'Yarıştaki adın',
    'versus.hunt': 'Rakip aranıyor…',
    'versus.huntSlow': 'Şu an bekleyen kimse yok. Bu arada bilgisayarla yarışabilirsin.',
    'versus.cancel': 'Vazgeç',
    'versus.create': 'Oda kur',
    'versus.join': 'Kod gir',
    'versus.code': 'Oda kodu',
    'versus.codeHint': 'Arkadaşın bu kodu girince yarış başlar.',
    'versus.codeAsk': 'Arkadaşının kodunu yaz',
    'versus.opening': 'Oda açılıyor…',
    'versus.entering': 'Odaya giriliyor…',
    'versus.share': 'Kodu gönder',
    'versus.copied': 'Kopyalandı',
    'versus.you': 'Sen',
    'versus.round': '{n}. raunt',
    'versus.go': 'Başla!',
    'versus.waitFoe': 'Rakibin hâlâ yarışıyor…',
    'versus.won': 'Kazandın!',
    'versus.lost': 'Bu sefer olmadı',
    'versus.draw': 'Berabere!',
    'versus.roundWon': 'Raunt senin!',
    'versus.roundLost': 'Raunt rakibin',
    'versus.roundDraw': 'Raunt berabere',
    'versus.foeLeft': 'Rakibin yarışı bıraktı',
    'versus.youLeft': 'Yarışı bıraktın',
    'versus.dropped': 'Bağlantın uzun süre kesildi',
    'versus.away': 'Rakibin bağlantısı koptu',
    'versus.lineLost': 'Bağlantı koptu, yeniden deneniyor…',
    'versus.rematch': 'Rövanş',
    'versus.rematchAsk': 'Rakibin rövanş istiyor!',
    'versus.rematchWait': 'Rakip bekleniyor…',
    'versus.gone': 'Rakibin ayrıldı',
    'versus.newFoe': 'Yeni rakip',
    'versus.back': 'Geri',
    'versus.giveUp': 'Yarışı bırak',
    'versus.giveUpAsk': 'Yarış bırakılsın mı? Rakibin kazanır.',
    'versus.stay': 'Devam et',
    'versus.word.0': 'Selam!',
    'versus.word.1': 'Güzeldi!',
    'versus.word.2': 'Eyvah!',
    'versus.word.3': 'Kıl payı!',
    'versus.word.4': 'Hadi bakalım!',
    'versus.word.5': 'İyi yarıştı!',
    'versus.err.old': 'Bunun için oyunun yeni sürümü gerekli.',
    'versus.err.full': 'Bu oda dolu.',
    'versus.err.none': 'Böyle bir oda yok.',
    'versus.err.nobody': 'Rakip gelmedi.',
    'versus.err.busy': 'Çok kalabalık. Biraz sonra yeniden dene.',
    'versus.err.bad': 'Bir şeyler ters gitti. Yeniden dene.',
    'versus.err.moved': 'Bu yarış başka bir ekranda açık.',
    'versus.err.line': 'Bağlantı yok. İnternetini kontrol et.',
  },
});
