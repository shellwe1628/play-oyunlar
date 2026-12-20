/**
 * "A new version is out": the iOS store builds ask the App Store which version is live
 * (the public iTunes lookup, no key, no user data: only the bundle id) and, when it is newer
 * than the running build, show a card with "Update" (opens the game's App Store page) and
 * "Later". The build's own version and bundle id come from tools/ipa.mjs
 * (VITE_OYUN_VERSION, VITE_OYUN_BUNDLE). "Later" keeps the card away for a day per version.
 * Web, Android and test builds never ask.
 */
import { isNativeApp, openExternal } from './link';

const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
const OWN_VERSION = env.VITE_OYUN_VERSION ?? '';
const BUNDLE = env.VITE_OYUN_BUNDLE ?? '';
const SNOOZE_MS = 24 * 3600 * 1000;

/** -1, 0 or 1 as version `a` is older than, the same as or newer than `b` ("1.0.10" > "1.0.9"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

const TEXT = {
  tr: { title: 'Yeni sürüm var!', body: (v: string) => `Sürüm ${v} yayında: yeni içerik ve düzeltmeler seni bekliyor.`, update: 'Güncelle', later: 'Daha sonra' },
  en: { title: 'New version available!', body: (v: string) => `Version ${v} is out with new content and fixes.`, update: 'Update', later: 'Later' },
} as const;

function isIos(): boolean {
  const cap = (globalThis as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  return cap?.getPlatform?.() === 'ios';
}

/** Ask the App Store once, a few seconds after start; show the card when a newer version is live. */
export function checkForUpdate(opts: { storage?: Storage; delayMs?: number } = {}): void {
  if (!OWN_VERSION || !BUNDLE || !isNativeApp() || !isIos() || typeof fetch !== 'function') return;
  const storage = opts.storage ?? globalThis.localStorage;
  window.setTimeout(() => {
    void (async () => {
      try {
        // the bundle URL check (tools/ipa.mjs ALLOWED_URLS) allows exactly this address
        const url = new URL('https://itunes.apple.com/lookup');
        url.searchParams.set('bundleId', BUNDLE);
        url.searchParams.set('t', String(Date.now()));
        const res = await fetch(url.href, { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { results?: { version?: string; trackId?: number }[] };
        const live = json.results?.[0];
        if (!live?.version || !live.trackId || compareVersions(live.version, OWN_VERSION) <= 0) return;
        const key = `oyun:update:${live.version}`;
        const snoozed = Number(storage?.getItem(key) ?? 0);
        if (Date.now() - snoozed < SNOOZE_MS) return;
        showUpdateCard(live.version, `itms-apps://apps.apple.com/app/id${live.trackId}`, () => storage?.setItem(key, String(Date.now())));
      } catch {
        /* offline or the lookup is down: ask again next start */
      }
    })();
  }, opts.delayMs ?? 2500);
}

/** The card itself (night-gold glass, over everything; exported for the e2e/visual check). */
export function showUpdateCard(version: string, url: string, onLater: () => void = () => undefined): HTMLElement {
  const lang = (document.documentElement.lang || 'en').startsWith('tr') ? 'tr' : 'en';
  const tx = TEXT[lang];
  const root = document.createElement('div');
  root.dataset.testid = 'update-card';
  root.style.cssText =
    'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:rgba(4,5,16,.62);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);font-family:Nunito,system-ui,sans-serif;opacity:0;transition:opacity .25s';
  const card = document.createElement('div');
  card.style.cssText =
    'width:min(84vw,360px);padding:28px 24px 22px;border-radius:28px;text-align:center;color:#fff;background:linear-gradient(180deg,rgba(30,35,74,.96),rgba(14,17,42,.97));box-shadow:inset 0 0 0 1.5px rgba(255,214,120,.42),inset 0 1px 0 rgba(255,255,255,.14),0 24px 60px rgba(0,0,0,.5);transform:translateY(18px) scale(.96);transition:transform .35s cubic-bezier(.34,1.56,.64,1)';
  card.innerHTML =
    '<svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="#ffd96a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 auto 12px"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>';
  const h = document.createElement('div');
  h.textContent = tx.title;
  h.style.cssText = 'font-weight:900;font-size:24px;margin-bottom:8px;color:#ffd96a';
  const p = document.createElement('div');
  p.textContent = tx.body(version);
  p.style.cssText = 'font-weight:700;font-size:15px;line-height:1.4;opacity:.86;margin-bottom:20px';
  const go = document.createElement('button');
  go.textContent = tx.update;
  go.style.cssText =
    'display:block;width:100%;height:54px;border:0;border-radius:18px;font:900 20px Nunito,system-ui,sans-serif;color:#3a2200;background:linear-gradient(180deg,#fff3c2,#ffd45e 40%,#eba424 80%,#c97c12);box-shadow:0 5px 0 #8a5208,0 10px 20px rgba(0,0,0,.35);margin-bottom:10px';
  const later = document.createElement('button');
  later.textContent = tx.later;
  later.style.cssText = 'display:block;width:100%;height:46px;border:0;border-radius:16px;font:800 16px Nunito,system-ui,sans-serif;color:#cfd4f5;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,214,120,.25)';
  card.append(h, p, go, later);
  root.append(card);
  // a tap on the card never reaches the game under it
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click'] as const) root.addEventListener(type, (e) => e.stopPropagation());
  const close = (): void => {
    root.style.opacity = '0';
    window.setTimeout(() => root.remove(), 260);
  };
  go.addEventListener('click', () => openExternal(url));
  later.addEventListener('click', () => {
    onLater();
    close();
  });
  document.body.append(root);
  requestAnimationFrame(() => {
    root.style.opacity = '1';
    card.style.transform = 'none';
  });
  return root;
}
