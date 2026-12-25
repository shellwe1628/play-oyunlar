/*
 * Challenge pages (docs/meydan/<game>/?k=CODE): shows the score in the link and opens the app with it.
 * The code is made by packages/core/src/challenge.ts; packages/core/tests/challenge.test.ts checks
 * that `decode` here reads every code the same way. Nothing is stored or sent.
 */
(function (scope) {
  'use strict';
  // Set to true for a game once its Google Play page is public.
  const PLAY_LIVE = { fosil: false, kivilcim: false, okcu: false };
  const APPS = {
    fosil: { id: 'com.playoyunlar.fossilodds', apple: '6837638258' },
    kivilcim: { id: 'com.playoyunlar.sparkrise', apple: '6837637999' },
    okcu: { id: 'com.playoyunlar.noodlearchers', apple: '6837637843' },
  };
  const GAMES = ['fosil', 'kivilcim', 'okcu'];
  const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

  function decode(code) {
    const clean = String(code).toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (clean.length !== 12) return null;
    const v = Array.from(clean, (c) => ALPHABET.indexOf(c));
    if (v.some((n) => n < 0)) return null;
    const num = (from, count) => v.slice(from, from + count).reduce((a, n) => a * 32 + n, 0);
    let h = 7;
    for (const n of v.slice(0, 10)) h = (h * 33 + n + 1) % 1021;
    const head = num(0, 2);
    const game = GAMES[Math.floor(head / 32) % 8];
    if (num(10, 2) !== h || Math.floor(head / 256) !== 1 || !game) return null;
    return { game: game, mode: head % 32, seed: num(2, 4), score: num(6, 4) };
  }
  scope.OyunMeydan = { decode: decode };
  if (typeof document === 'undefined') return;

  const tr = /^tr\b/i.test(navigator.language || '');
  document.documentElement.lang = tr ? 'tr' : 'en';
  const T = tr
    ? {
        name: { fosil: 'Fosil Şansı', kivilcim: 'Kıvılcım', okcu: 'Sallanan Okçular' },
        unit: { fosil: ['puan'], kivilcim: ['metre', 'metre'], okcu: ['okçu'] },
        what: { fosil: ['60 saniyelik kazı'], kivilcim: ['Sonsuz', 'Dalış'], okcu: ['Aynı rakipler, aynı yay'] },
        dare: 'Bunu geçebilir misin?', plain: 'Arkadaşın sana meydan okudu', open: 'Meydan okumayı aç', ios: 'App Store’dan indir', play: 'Google Play’den indir', soon: 'Google Play’de yakında',
        help: 'Oyunu yeni indirdiysen bu sayfaya dön ve “Meydan okumayı aç” düğmesine bas.', bad: 'Bu bağlantı eksik ya da bozuk. Arkadaşından yeniden göndermesini iste.', privacy: 'Gizlilik',
      }
    : {
        name: { fosil: 'Fossil Odds', kivilcim: 'Sparkrise', okcu: 'Noodle Archers' },
        unit: { fosil: ['points'], kivilcim: ['metres', 'metres'], okcu: ['archers'] },
        what: { fosil: ['60 second dig'], kivilcim: ['Endless', 'Dive'], okcu: ['Same rivals, same bow'] },
        dare: 'Can you beat it?', plain: 'Your friend challenged you', open: 'Open the challenge', ios: 'Get it on the App Store', play: 'Get it on Google Play', soon: 'Coming soon to Google Play',
        help: 'Just installed the game? Come back to this page and press “Open the challenge”.', bad: 'This link is incomplete or broken. Ask your friend to send it again.', privacy: 'Privacy',
      };

  const page = document.body.dataset.game;
  const $ = (id) => document.getElementById(id);
  const code = new URLSearchParams(location.search).get('k') || '';
  const found = decode(code);
  const c = found && found.game === page ? found : null;
  const app = APPS[page];
  const android = /android/i.test(navigator.userAgent);
  const apple = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);

  document.title = T.name[page];
  $('ad').textContent = T.name[page];
  $('gizlilik').textContent = T.privacy;
  if (c) {
    $('tur').textContent = T.what[page][c.mode] || T.plain;
    $('puan').textContent = c.score.toLocaleString(tr ? 'tr-TR' : 'en-US');
    $('puan').style.setProperty('--n', String(Math.max(4, $('puan').textContent.length)));
    $('birim').textContent = T.unit[page][c.mode] || '';
    $('soru').textContent = T.dare;
    $('ac').textContent = T.open;
    $('ac').href = app.id + '://meydan/' + code.toUpperCase().replace(/[^0-9A-Z]/g, '');
    $('ac').hidden = false;
    $('yardim').textContent = T.help;
  } else {
    $('skor').hidden = true;
    $('soru').textContent = code ? T.bad : T.plain;
  }
  const store = $('magaza');
  if (android && !PLAY_LIVE[page]) {
    store.replaceWith(Object.assign(document.createElement('p'), { className: 'yakinda', textContent: T.soon }));
  } else {
    store.href = android || (!apple && PLAY_LIVE[page]) ? 'https://play.google.com/store/apps/details?id=' + app.id : 'https://apps.apple.com/app/id' + app.apple;
    store.textContent = android || (!apple && PLAY_LIVE[page]) ? T.play : T.ios;
  }
})(typeof globalThis === 'undefined' ? this : globalThis);
