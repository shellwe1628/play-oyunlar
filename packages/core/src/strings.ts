import { defineStrings } from './i18n';

/** Strings used by core shells (menu, pause, result). Games may override any key in their own table. */
export const CORE_STRINGS = defineStrings({
  en: {
    'core.play': 'Play',
    'core.paused': 'Paused',
    'core.resume': 'Resume',
    'core.quit': 'Quit',
    'core.menu': 'Menu',
    'core.replay': 'Play again',
    'core.score': 'Score',
    'core.best': 'Best: {n}',
    'core.newBest': 'New best!',
    'core.sound': 'Sound',
    'core.vibration': 'Vibration',
    'core.soundOn': 'Sound on',
    'core.soundOff': 'Sound off',
    /** tag on rewarded-ad buttons */
    'core.ad': 'AD',
    'core.noAd': 'No ad available right now, try again later',
    /** the privacy policy link on the main menu (openExternal) */
    'core.privacy': 'Privacy',
    /** the App Store "write a review" link on the main menu (iOS store builds, review.ts) */
    'core.rate': 'Rate ★',
  },
  tr: {
    'core.play': 'Oyna',
    'core.paused': 'Duraklatıldı',
    'core.resume': 'Devam',
    'core.quit': 'Çık',
    'core.menu': 'Menü',
    'core.replay': 'Tekrar oyna',
    'core.score': 'Puan',
    'core.best': 'En iyi: {n}',
    'core.newBest': 'Yeni rekor!',
    'core.sound': 'Ses',
    'core.vibration': 'Titreşim',
    'core.soundOn': 'Ses açık',
    'core.soundOff': 'Ses kapalı',
    'core.ad': 'REKLAM',
    'core.noAd': 'Şu an reklam yok, sonra tekrar dene',
    'core.privacy': 'Gizlilik',
    'core.rate': 'Değerlendir ★',
  },
});
export type CoreStringKey = keyof typeof CORE_STRINGS.en;
